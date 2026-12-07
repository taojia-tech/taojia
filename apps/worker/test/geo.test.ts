import { describe, expect, it } from "vitest";
import policy from "../../../config/policy.json";
import { attestationRequired } from "../src/lib/geo";

describe("regional policy and attestation", () => {
  it("blocks zero countries in policy config", () => {
    expect(policy.geo.blocked).toEqual([]);
  });

  it("requires non-US attestation unless explicitly turned off", () => {
    expect(attestationRequired({})).toBe(true);
    expect(attestationRequired({ ATTESTATION_REQUIRED: "true" })).toBe(true);
    expect(attestationRequired({ ATTESTATION_REQUIRED: "false" })).toBe(false);
  });
});
