/**
 * Identity: app users, team allowlist, Facebook Login, encrypted token storage, reconnect.
 *
 * Public entry point of this module. Other modules and pages import only from
 * "@/modules/identity", never from files inside this folder.
 */
export { finishLogin, getSessionUser, startLogin, type SessionUser } from "./service";
export {
  OAUTH_STATE_COOKIE,
  SESSION_COOKIE,
  SESSION_MAX_AGE_SECONDS,
  STATE_MAX_AGE_SECONDS,
} from "./session";
export type { LoginOutcome } from "./login";
export { getMetaClientForUser, ReconnectRequiredError } from "./meta-client";
