import { describe, expect, it } from "vitest";
import { newOAuthState, openSession, sealSession, SESSION_MAX_AGE_SECONDS, statesMatch } from "./session";

const secret = "session-secret-for-tests-0123456789";

describe("session cookie", () => {
  it("round-trips the user ID", () => {
    expect(openSession(sealSession("user-1", secret), secret)).toBe("user-1");
  });
  it("rejects a tampered cookie", () => {
    const value = sealSession("user-1", secret);
    const tampered = value.slice(0, -2) + (value.endsWith("A") ? "BB" : "AA");
    expect(openSession(tampered, secret)).toBeNull();
  });
  it("rejects a cookie sealed with another secret", () => {
    expect(openSession(sealSession("user-1", secret), "another-secret-0123456789abcdef")).toBeNull();
  });
  it("rejects an expired session", () => {
    const now = Date.now();
    const value = sealSession("user-1", secret, now);
    expect(openSession(value, secret, now + SESSION_MAX_AGE_SECONDS * 1000 + 1)).toBeNull();
  });
  it("treats a missing cookie as signed out", () => {
    expect(openSession(undefined, secret)).toBeNull();
  });
});

describe("login state", () => {
  it("creates a new random value each time", () => {
    expect(newOAuthState()).not.toBe(newOAuthState());
  });
  it("matches only identical values", () => {
    const s = newOAuthState();
    expect(statesMatch(s, s)).toBe(true);
    expect(statesMatch(s, newOAuthState())).toBe(false);
    expect(statesMatch(s, undefined)).toBe(false);
    expect(statesMatch(undefined, undefined)).toBe(false);
  });
});
