import { describe, expect, it } from "vitest";
import { formatDate, fromEasternInput, toEasternInput } from "../src/lib/format";

describe("US Eastern time", () => {
  it("shows a moment on New York's clock, winter and summer", () => {
    expect(formatDate("2026-12-09T09:17:00Z")).toContain("4:17");
    expect(formatDate("2026-12-09T09:17:00Z").endsWith(" ET")).toBe(true);
    expect(toEasternInput(Date.parse("2026-07-01T12:00:00Z"))).toBe("2026-07-01T08:00");
  });

  it("reads the expiry field back as Eastern time", () => {
    for (const iso of ["2026-12-09T09:17:00.000Z", "2026-07-01T12:00:00.000Z", "2026-03-08T07:30:00.000Z"]) {
      expect(new Date(fromEasternInput(toEasternInput(Date.parse(iso)))).toISOString()).toBe(iso);
    }
    expect(Number.isNaN(fromEasternInput(""))).toBe(true);
  });
});
