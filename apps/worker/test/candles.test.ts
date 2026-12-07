import { describe, expect, it } from "vitest";
import { buildCandles, isRange, sampledBucket } from "../src/lib/candles";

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

  it("uses finer buckets while our own samples are short", () => {
    const hours = (n: number) => [{ t: 0, p: 1n }, { t: n * 3600, p: 2n }];
    expect(sampledBucket(hours(4), 14_400)).toBe(300);
    expect(sampledBucket(hours(48), 14_400)).toBe(3_000);
    expect(sampledBucket(hours(700), 14_400)).toBe(14_400);
  });

  it("accepts only the known ranges", () => {
    expect(isRange("7d")).toBe(true);
    expect(isRange("toString")).toBe(false);
  });
});
