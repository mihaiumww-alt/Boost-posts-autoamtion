import { describe, expect, it } from "vitest";
import { formatMinor, minorUnitFactor } from "./money";

describe("money", () => {
  it("formats cents for 2-decimal currencies", () => {
    expect(formatMinor(5000, "EUR")).toBe("€50.00");
    expect(formatMinor(1234, "RON")).toContain("12.34");
  });
  it("handles zero-decimal currencies", () => {
    expect(minorUnitFactor("HUF")).toBe(1);
    expect(formatMinor(5000, "HUF")).toContain("5,000");
  });
});
