import { describe, expect, test } from "vitest";
import { formatPrice, formatShares, formatUsdg } from "../src/lib/format";

describe("format helpers", () => {
  test("formatPrice accepts base units and already-decimal strings", () => {
    expect(formatPrice(351_460_000n)).toBe("351.46");
    expect(formatPrice("351.46")).toBe("351.46");
    expect(formatPrice("350")).toBe("350");
    expect(formatPrice("")).toBe("-");
  });

  test("formatPrice does not throw on decimals (regression: BigInt('351.46'))", () => {
    expect(() => formatPrice("351.46")).not.toThrow();
  });

  test("formatUsdg and formatShares keep base-unit behaviour", () => {
    expect(formatUsdg(100_000_000n, 2)).toBe("100");
    expect(formatShares(10n ** 18n)).toBe("1");
  });
});
