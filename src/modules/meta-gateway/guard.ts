import { WriteBlockedError } from "./errors";

/**
 * The write guard. Every write passes through assertWriteAllowed() BEFORE anything is sent.
 * It refuses:
 *  - every write while writes are disabled (META_WRITES_ENABLED=false, the default);
 *  - writes for an ad account that isn't on the allowlist (META_WRITE_AD_ACCOUNT_IDS);
 *  - any status value other than PAUSED, anywhere in the request, including inside JSON strings,
 *    and INHERITED_FROM_SOURCE anywhere at all;
 *  - creating a campaign, ad set or ad, or copying anything, without an explicit PAUSED;
 *  - any write to a source (protected) object, except copying it;
 *  - every delete.
 *
 * Limit: for paths like /<object id>/copies the guard trusts the caller's declared ad account.
 * The read-back after each creation (Phase D) verifies the real result.
 */

export type WritePolicy = { writesEnabled: boolean; allowedAdAccountIds: string[] };

export type WriteContext = {
  /** The ad account this write belongs to (act_<id> or <id>). */
  adAccountId: string;
  /** Source campaign and ad set IDs: they may be copied, never changed. */
  protectedIds?: string[];
};

export type WriteRequest = {
  method: "POST" | "DELETE";
  path: string;
  params: Record<string, unknown>;
};

const PATH = /^\/[A-Za-z0-9_]+(\/[A-Za-z0-9_]+)*$/;
const CREATE_EDGE = /^\/act_\d+\/(campaigns|adsets|ads)$/;
const COPY_EDGE = /^\/[A-Za-z0-9_]+\/copies$/;
/** Delivery-status fields. Others (e.g. enroll_status: OPT_OUT for Advantage+ opt-outs) are not delivery states. */
const DELIVERY_STATUS_KEYS = new Set(["status", "status_option", "configured_status", "effective_status"]);
const isStatusKey = (key: string) => DELIVERY_STATUS_KEYS.has(key.toLowerCase());
const MAX_DEPTH = 20;

const normaliseAccount = (id: string) => (id.startsWith("act_") ? id : `act_${id}`);

/** Finds the first status-like key whose value isn't PAUSED. Looks inside JSON strings too. */
function findNonPausedStatus(value: unknown, key: string, depth: number): string | null {
  if (depth > MAX_DEPTH) return `${key || "request"} (nested too deeply to check)`;
  if (typeof value === "string") {
    const trimmed = value.trim();
    if ((trimmed.startsWith("{") || trimmed.startsWith("[")) && trimmed.length > 1) {
      try {
        return findNonPausedStatus(JSON.parse(trimmed), key, depth + 1);
      } catch {
        // Not JSON: treat as a plain string below.
      }
    }
    if (isStatusKey(key) && trimmed.toUpperCase() !== "PAUSED") return `${key}=${trimmed}`;
    return null;
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const hit = findNonPausedStatus(item, key, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  if (typeof value === "object" && value !== null) {
    for (const [k, v] of Object.entries(value)) {
      const hit = findNonPausedStatus(v, k, depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  if (isStatusKey(key) && value !== undefined) return `${key}=${String(value)}`;
  return null;
}

export function assertWriteAllowed(request: WriteRequest, context: WriteContext, policy: WritePolicy): void {
  const { method, path, params } = request;
  const block = (rule: string, reason: string): never => {
    throw new WriteBlockedError(rule, reason);
  };

  if (!policy.writesEnabled) block("writes-disabled", "META_WRITES_ENABLED is not true");
  if (method === "DELETE") block("no-deletes", "the app never deletes anything in Meta");
  if (!PATH.test(path)) block("invalid-path", "path must look like /<id>/<edge>, without a query string");

  const account = normaliseAccount(context.adAccountId);
  const allowed = policy.allowedAdAccountIds.map(normaliseAccount);
  if (!allowed.includes(account)) block("account-not-allowed", `${account} is not in META_WRITE_AD_ACCOUNT_IDS`);

  const [, firstSegment] = path.split("/");
  if (firstSegment.startsWith("act_") && firstSegment !== account) {
    block("account-mismatch", `path targets ${firstSegment} but the write was declared for ${account}`);
  }

  const isCopy = COPY_EDGE.test(path);
  if ((context.protectedIds ?? []).includes(firstSegment) && !isCopy) {
    block("protected-object", `${firstSegment} is a source object and may only be copied`);
  }

  if (JSON.stringify(params).toUpperCase().includes("INHERITED_FROM_SOURCE")) {
    block("forbidden-status", "INHERITED_FROM_SOURCE is never allowed");
  }
  const bad = findNonPausedStatus(params, "", 0);
  if (bad) block("forbidden-status", `only PAUSED is allowed, found ${bad}`);

  if (CREATE_EDGE.test(path) && params.status !== "PAUSED") {
    block("must-create-paused", "new campaigns, ad sets and ads must set status=PAUSED explicitly");
  }
  if (isCopy && params.status_option !== "PAUSED") {
    block("must-copy-paused", "copies must set status_option=PAUSED explicitly");
  }
}
