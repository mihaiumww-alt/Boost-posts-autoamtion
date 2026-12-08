import { createHmac } from "node:crypto";
import { MetaApiError, MetaNetworkError, toMetaApiError } from "./errors";
import { assertWriteAllowed, type WriteContext, type WritePolicy } from "./guard";
import { backoffMs, createPacer, realSleep, type Sleep } from "./rate-limit";
import { makeRedactor } from "./redact";

/** The only place in the app that knows Meta's API address. */
const GRAPH_BASE = "https://graph.facebook.com";

export type MetaClientOptions = {
  apiVersion: string;
  accessToken: string;
  appSecret: string;
  writePolicy: WritePolicy;
  /** For tests. Defaults to the global fetch. */
  fetch?: typeof fetch;
  sleep?: Sleep;
  now?: () => number;
  /** How often to retry after Meta reports throttling. Default 3. */
  maxRetries?: number;
  /** Minimum gap between requests, in ms. Default 250. */
  minIntervalMs?: number;
};

export type MetaClient = {
  /** Read from Meta. Retried automatically on throttling and transient errors. */
  get<T = unknown>(path: string, params?: Record<string, unknown>): Promise<T>;
  /**
   * Write to Meta. Checked by the write guard first; a refused write throws WriteBlockedError
   * and sends nothing. Retried only on throttling (Meta didn't process it), never on other errors,
   * because their outcome is unknown.
   */
  post<T = unknown>(path: string, params: Record<string, unknown>, context: WriteContext): Promise<T>;
};

function encode(params: Record<string, unknown>): [string, string][] {
  return Object.entries(params)
    .filter(([, v]) => v !== undefined)
    .map(([k, v]) => [k, typeof v === "object" && v !== null ? JSON.stringify(v) : String(v)]);
}

export function createMetaClient(options: MetaClientOptions): MetaClient {
  const doFetch = options.fetch ?? globalThis.fetch;
  const sleep = options.sleep ?? realSleep;
  const now = options.now ?? Date.now;
  const maxRetries = options.maxRetries ?? 3;
  const pacer = createPacer({ minIntervalMs: options.minIntervalMs ?? 250, sleep, now });

  const proof = createHmac("sha256", options.appSecret).update(options.accessToken).digest("hex");
  const clean = makeRedactor([options.accessToken, options.appSecret, proof]);
  const auth: [string, string][] = [
    ["access_token", options.accessToken],
    ["appsecret_proof", proof],
  ];

  async function send<T>(method: "GET" | "POST", path: string, params: Record<string, unknown>): Promise<T> {
    if (!/^\/[A-Za-z0-9_]+(\/[A-Za-z0-9_]+)*$/.test(path)) {
      throw new Error("Invalid Meta API path: must look like /<id>/<edge>, without a query string.");
    }
    const url = new URL(`${GRAPH_BASE}/${options.apiVersion}${path}`);
    const fields = [...encode(params), ...auth];

    for (let attempt = 0; ; attempt++) {
      await pacer.wait();
      let response: Response;
      try {
        if (method === "GET") {
          const getUrl = new URL(url);
          for (const [k, v] of fields) getUrl.searchParams.set(k, v);
          response = await doFetch(getUrl, { method: "GET" });
        } else {
          response = await doFetch(url, { method: "POST", body: new URLSearchParams(fields) });
        }
      } catch (e) {
        const error = new MetaNetworkError(clean(`Could not reach Meta: ${(e as Error)?.message ?? e}`));
        if (method === "GET" && attempt < maxRetries) {
          await sleep(backoffMs(attempt));
          continue;
        }
        throw error;
      }

      let body: unknown = null;
      try {
        body = await response.json();
      } catch {
        body = null;
      }
      const hasError = typeof body === "object" && body !== null && "error" in body;
      if (response.ok && !hasError) return body as T;

      const error: MetaApiError = toMetaApiError(response.status, body, clean);
      const retry = error.isRateLimit || (method === "GET" && error.isTransient);
      if (retry && attempt < maxRetries) {
        await sleep(backoffMs(attempt));
        continue;
      }
      throw error;
    }
  }

  return {
    async get<T>(path: string, params: Record<string, unknown> = {}): Promise<T> {
      return send<T>("GET", path, params);
    },
    // async, so a refusal always arrives as a rejected promise, like every other failure.
    async post<T>(path: string, params: Record<string, unknown>, context: WriteContext): Promise<T> {
      assertWriteAllowed({ method: "POST", path, params }, context, options.writePolicy);
      return send<T>("POST", path, params);
    },
  };
}
