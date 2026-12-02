import { describe, expect, it } from "vitest";
import { geoDecision, isCountryBlocked } from "../src/lib/geo";
import { GEO_BLOCKED } from "../src/config";

describe("geo blocking", () => {
  it("blocks every country on the policy list", () => {
    for (const country of GEO_BLOCKED) {
      expect(isCountryBlocked(country, GEO_BLOCKED)).toBe(true);
    }
  });

  it("blocks the specific countries named in the brief", () => {
    for (const country of ["US", "CA", "GB", "CH", "CU", "BY", "IR", "KP", "RU", "SY", "UA", "SS", "SD", "MM", "VE"]) {
      expect(geoDecision(country, GEO_BLOCKED).blocked).toBe(true);
    }
  });

  it("allows a non-blocked country", () => {
    const decision = geoDecision("ID", GEO_BLOCKED);
    expect(decision.blocked).toBe(false);
    expect(decision.reason).toBe("allowed");
    expect(decision.country).toBe("ID");
  });

  it("is case and whitespace insensitive", () => {
    expect(geoDecision(" us ", GEO_BLOCKED).blocked).toBe(true);
    expect(geoDecision("de", GEO_BLOCKED).blocked).toBe(false);
  });

  it("treats a missing country as blocked unless explicitly allowed", () => {
    expect(geoDecision(null, GEO_BLOCKED).blocked).toBe(true);
    expect(geoDecision(undefined, GEO_BLOCKED).blocked).toBe(true);
    expect(geoDecision("XX", GEO_BLOCKED).blocked).toBe(true);
    expect(geoDecision("T1", GEO_BLOCKED).blocked).toBe(true);
    expect(geoDecision(null, GEO_BLOCKED, true).blocked).toBe(false);
    expect(geoDecision(null, GEO_BLOCKED, true).reason).toBe("unknown_allowed");
  });
});
