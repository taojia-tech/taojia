import { describe, expect, it } from "vitest";
import { buildCandles, isRange } from "../src/lib/candles";

describe("buildCandles", () => {
  it("opens each candle at the previous close and tracks high and low", () => {
    const candles = buildCandles(
      [
        { t: 130, p: 12n },
        { t: 50, p: 10n }, // before the window: seeds the first open
        { t: 110, p: 9n },
        { t: 350, p: 15n },
      ],
      100,
      100,
    );
    expect(candles).toEqual([
      { t: 100, o: 10n, h: 12n, l: 9n, c: 12n },
      { t: 300, o: 12n, h: 15n, l: 12n, c: 15n },
    ]);
  });

  it("returns nothing without points inside the window", () => {
    expect(buildCandles([{ t: 1, p: 5n }], 100, 100)).toEqual([]);
  });

  it("accepts only the known ranges", () => {
    expect(isRange("7d")).toBe(true);
    expect(isRange("toString")).toBe(false);
  });
});
