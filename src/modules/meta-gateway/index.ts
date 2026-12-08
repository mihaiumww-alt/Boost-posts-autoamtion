/**
 * Meta Gateway: the ONLY module allowed to call Meta's APIs. Pins the API version, paces requests, maps errors,
 * and enforces the write guard (never ACTIVE, writes off by default, test-account allowlist).
 *
 * Public entry point of this module. Other modules and pages import only from
 * "@/modules/meta-gateway", never from files inside this folder.
 */
export { createMetaClient, type MetaClient, type MetaClientOptions } from "./client";
export { MetaApiError, MetaNetworkError, WriteBlockedError } from "./errors";
export { assertWriteAllowed, type WriteContext, type WritePolicy, type WriteRequest } from "./guard";
export {
  buildLoginDialogUrl,
  exchangeCodeForToken,
  exchangeForLongLivedToken,
  inspectToken,
  type OAuthApp,
  type TokenInfo,
  type TokenResult,
} from "./oauth";
