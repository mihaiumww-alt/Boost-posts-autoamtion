/** Errors raised by the Meta Gateway. Messages never contain tokens or secrets. */

export type MetaErrorBody = {
  message?: string;
  type?: string;
  code?: number;
  error_subcode?: number;
  fbtrace_id?: string;
  is_transient?: boolean;
  error_user_title?: string;
  error_user_msg?: string;
};

// Throttling codes as documented by Meta; to be confirmed against real responses (Step 23).
const RATE_LIMIT_CODES = new Set([4, 17, 32, 613]);
const isBusinessThrottle = (code: number) => code >= 80000 && code <= 80099;

/** An error response from Meta's API, with Meta's own code, subcode and trace ID. */
export class MetaApiError extends Error {
  constructor(
    message: string,
    readonly httpStatus: number,
    readonly code: number | undefined,
    readonly subcode: number | undefined,
    readonly type: string | undefined,
    readonly fbtraceId: string | undefined,
    readonly transient: boolean,
    readonly userTitle: string | undefined,
    readonly userMessage: string | undefined,
  ) {
    super(message);
    this.name = "MetaApiError";
  }

  get isRateLimit(): boolean {
    return this.code !== undefined && (RATE_LIMIT_CODES.has(this.code) || isBusinessThrottle(this.code));
  }

  /** The login is expired, revoked or invalid: the user must reconnect. */
  get isAuthError(): boolean {
    return this.code === 190 || this.code === 102;
  }

  get isTransient(): boolean {
    return this.transient || this.httpStatus >= 500;
  }
}

/** The request never got a response (network failure, timeout). Its outcome is unknown. */
export class MetaNetworkError extends Error {
  readonly isTransient = true;
  constructor(message: string) {
    super(message);
    this.name = "MetaNetworkError";
  }
}

/** The write guard refused a request before anything was sent to Meta. */
export class WriteBlockedError extends Error {
  constructor(
    readonly rule: string,
    reason: string,
  ) {
    super(`Write blocked (${rule}): ${reason}`);
    this.name = "WriteBlockedError";
  }
}

export function toMetaApiError(
  httpStatus: number,
  body: unknown,
  clean: (text: string) => string,
): MetaApiError {
  const raw =
    typeof body === "object" && body !== null && "error" in body
      ? ((body as { error: unknown }).error as MetaErrorBody)
      : {};
  const e: MetaErrorBody = typeof raw === "object" && raw !== null ? raw : {};
  const parts = [e.message ?? `HTTP ${httpStatus} from Meta`];
  if (e.code !== undefined) parts.push(`code ${e.code}${e.error_subcode ? `/${e.error_subcode}` : ""}`);
  if (e.fbtrace_id) parts.push(`trace ${e.fbtrace_id}`);
  return new MetaApiError(
    clean(parts.join(" · ")),
    httpStatus,
    e.code,
    e.error_subcode,
    e.type,
    e.fbtrace_id,
    e.is_transient === true,
    e.error_user_title ? clean(e.error_user_title) : undefined,
    e.error_user_msg ? clean(e.error_user_msg) : undefined,
  );
}
