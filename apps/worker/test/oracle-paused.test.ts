import { test, expect } from "vitest";
import { evaluateAvailability } from "../src/lib/prices";

test("oraclePaused halts the ticker (Plan item 18)", () => {
  const a = evaluateAvailability({ hasPrice: true, now: 0, oraclePaused: true });
  expect(a.halted).toBe(true);
  expect(a.reasons).toContain("OraclePaused");
});

test("oraclePaused false does not halt", () => {
  const a = evaluateAvailability({ hasPrice: true, now: 0, oraclePaused: false });
  expect(a.halted).toBe(false);
});