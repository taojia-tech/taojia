import { describe, expect, it } from "vitest";
import { applyMarketQuote,
  computeRefPriceMicro,
  evaluateAvailability,
  isMarketOpen,
  isStale,
  midPriceMicro,
  priceAgeSeconds,
} from "../src/lib/prices";
import { PRICE_MAX_AGE_SECONDS, WAD } from "../src/config";

const NOW = 1_800_000_000;

describe("applyMarketQuote", () => {
  const now = 1_000_000;
  const at = new Date((now - 10) * 1000).toISOString();
  const row = { ref_price: "100000000", source: "chainlink", updated_at: now - 3600, age_sec: 3600, halted: 0, halt_reason: null };

  it("prices from a fresh quote", () => {
    expect(applyMarketQuote(row, { bid: "100.4", ask: "100.6", generatedAt: at }, now)).toMatchObject({
      ref_price: "100500000", source: "robinhoodApi", age_sec: 10, halted: 0,
    });
  });

  it("keeps the oracle row for a stale or very wide quote", () => {
    const old = new Date((now - 3600) * 1000).toISOString();
    expect(applyMarketQuote(row, { bid: "100", ask: "100.1", generatedAt: old }, now)).toBe(row);
    expect(applyMarketQuote(row, { bid: "95", ask: "105", generatedAt: at }, now)).toBe(row);
    expect(applyMarketQuote(row, {}, now)).toBe(row);
  });

  it("halts on a large gap or a trading halt, and never lifts an oracle halt", () => {
    expect(applyMarketQuote(row, { bid: "104", ask: "104.1", generatedAt: at }, now)).toMatchObject({
      ref_price: "100000000", halted: 1, halt_reason: "PriceDivergence",
    });
    expect(applyMarketQuote(row, { isTradingHalt: true }, now)).toMatchObject({ halted: 1, halt_reason: "TradingHalt" });
    const stale = { ...row, halted: 1, halt_reason: "StalePrice" };
    expect(applyMarketQuote(stale, { bid: "100", ask: "100.1", generatedAt: at }, now)).toMatchObject({ halted: 1 });
  });
});

describe("reference price from Chainlink", () => {
  it("converts an 8dp answer with a 1e18 multiplier to 6dp USDG", () => {
    const micro = computeRefPriceMicro({ answer: 30_000_000_000n, feedDecimals: 8, uiMultiplier: WAD });
    expect(micro).toBe(300_000_000n); // 300.000000
  });

  it("divides by the share multiplier", () => {
    const flat = computeRefPriceMicro({ answer: 30_000_000_000n, feedDecimals: 8, uiMultiplier: WAD });
    const raised = computeRefPriceMicro({ answer: 30_000_000_000n, feedDecimals: 8, uiMultiplier: WAD + WAD / 100n });
    expect(flat).not.toBeNull();
    expect(raised).not.toBeNull();
    expect(raised!).toBeLessThan(flat!);
  });

  it("rejects a zero answer or zero multiplier", () => {
    expect(computeRefPriceMicro({ answer: 0n, feedDecimals: 8, uiMultiplier: WAD })).toBeNull();
    expect(computeRefPriceMicro({ answer: 1n, feedDecimals: 8, uiMultiplier: 0n })).toBeNull();
  });
});

describe("staleness", () => {
  it("treats a feed exactly 24h old as fresh, and one second more as stale", () => {
    expect(isStale(NOW - PRICE_MAX_AGE_SECONDS, NOW)).toBe(false);
    expect(isStale(NOW - PRICE_MAX_AGE_SECONDS - 1, NOW)).toBe(true);
  });

  it("never returns a negative age for a future timestamp", () => {
    expect(priceAgeSeconds(NOW + 10, NOW)).toBe(0);
  });
});

describe("halt conditions", () => {
  it("is available when price is fresh and nothing is paused", () => {
    const result = evaluateAvailability({
      hasPrice: true,
      updatedAt: NOW - 60,
      now: NOW,
    });
    expect(result.halted).toBe(false);
    expect(result.reasons).toEqual([]);
  });

  it("halts on token pause, pending multiplier, stale price, missing price, and beacon change", () => {
    expect(evaluateAvailability({ hasPrice: true, updatedAt: NOW - 60, now: NOW, tokenPaused: true }).reasons).toContain(
      "TokenPaused",
    );
    expect(
      evaluateAvailability({ hasPrice: true, updatedAt: NOW - 60, now: NOW, multiplierPending: true }).reasons,
    ).toContain("MultiplierPending");
    expect(evaluateAvailability({ hasPrice: true, updatedAt: NOW - 90_000, now: NOW }).reasons).toContain("StalePrice");
    expect(evaluateAvailability({ hasPrice: false, now: NOW }).reasons).toContain("PriceUnavailable");
    expect(evaluateAvailability({ hasPrice: true, updatedAt: NOW - 60, now: NOW, beaconChanged: true }).reasons).toContain(
      "BeaconImplementationChanged",
    );
  });
});

describe("ANT-style mid price", () => {
  it("averages bid and ask", () => {
    expect(midPriceMicro("100.5", "101.5")).toBe(101_000_000n);
    expect(midPriceMicro(100, 101)).toBe(100_500_000n);
  });

  it("rejects non-numeric or non-positive quotes", () => {
    expect(midPriceMicro("abc", "1")).toBeNull();
    expect(midPriceMicro("0", "1")).toBeNull();
  });
});

describe("24/5 market window", () => {
  it("is open on a Wednesday", () => {
    const wednesday = Math.floor(Date.UTC(2026, 11, 2, 15, 0, 0) / 1000);
    expect(isMarketOpen(wednesday)).toBe(true);
  });

  it("is closed on Saturday", () => {
    const saturday = Math.floor(Date.UTC(2026, 11, 5, 15, 0, 0) / 1000);
    expect(isMarketOpen(saturday)).toBe(false);
  });

  it("closes Friday evening and reopens Sunday night", () => {
    const fridayLate = Math.floor(Date.UTC(2026, 11, 4, 22, 0, 0) / 1000);
    const sundayEarly = Math.floor(Date.UTC(2026, 11, 6, 12, 0, 0) / 1000);
    const sundayLate = Math.floor(Date.UTC(2026, 11, 6, 23, 0, 0) / 1000);
    expect(isMarketOpen(fridayLate)).toBe(false);
    expect(isMarketOpen(sundayEarly)).toBe(false);
    expect(isMarketOpen(sundayLate)).toBe(true);
  });
});
