import { describe, expect, it } from "vitest";
import { POLICY } from "../src/config";
import { houseDecision, openReservations, reservationRefusal, type HouseQuoteInput, valueHouseInventoryUsd } from "../src/lib/house";

const REF_MICRO = 300_000_000n; // 300.00 USDG per raw share

function input(overrides: Partial<HouseQuoteInput> = {}): HouseQuoteInput {
  return {
    ticker: "AAPL",
    houseSide: "seller",
    refMicro: REF_MICRO,
    refAgeSec: 60,
    halted: false,
    tokenPaused: false,
    multiplierPending: false,
    marketOpen: true,
    inventoryUsd: 100,
    dailyPnlUsd: 0,
    dealNotionalUsd: 50,
    ...overrides,
  };
}

describe("house agent quote bounds", () => {
  it("values the visible house inventory from exact on-chain units", () => {
    expect(valueHouseInventoryUsd(2_000_000_000_000_000_000n, 351_460_000n)).toBe(702.92);
    expect(valueHouseInventoryUsd(0n, 351_460_000n)).toBe(0);
  });

  it("quotes above the reserve when selling and below when buying", () => {
    const sell = houseDecision(input({ houseSide: "seller" }), POLICY);
    const buy = houseDecision(input({ houseSide: "buyer" }), POLICY);
    expect(sell.ok).toBe(true);
    expect(buy.ok).toBe(true);
    if (sell.ok) {
      expect(sell.quoteMicro).toBeGreaterThan(sell.reserveMicro);
      expect(sell.quoteMicro).toBe(300_750_000n); // +0.25%
      expect(sell.reserveMicro).toBe(299_700_000n); // -0.10%
    }
    if (buy.ok) {
      expect(buy.quoteMicro).toBeLessThan(buy.reserveMicro);
      expect(buy.quoteMicro).toBe(299_250_000n); // -0.25%
      expect(buy.reserveMicro).toBe(300_300_000n); // +0.10%
    }
  });

  it("keeps the quote inside the +/-15% anchor band", () => {
    for (const side of ["buyer", "seller"] as const) {
      const decision = houseDecision(input({ houseSide: side }), POLICY);
      expect(decision.ok).toBe(true);
      if (!decision.ok) continue;
      expect(decision.quoteMicro).toBeGreaterThanOrEqual((REF_MICRO * 85n) / 100n);
      expect(decision.quoteMicro).toBeLessThanOrEqual((REF_MICRO * 115n) / 100n);
    }
  });

  it("uses the quote/reserve spreads from policy.json", () => {
    const decision = houseDecision(input(), POLICY);
    expect(decision.ok).toBe(true);
    if (decision.ok) {
      expect(decision.spreadBps).toBe(25);
      expect(decision.reserveBps).toBe(10);
    }
  });
});

describe("house agent refusal rules", () => {
  it("never quotes any ticker outside the policy list, and accepts ANT", () => {
    expect(houseDecision(input({ ticker: "UNKNOWN" }), POLICY)).toEqual({ ok: false, code: "HouseDoesNotQuoteTicker" });
    expect(houseDecision(input({ ticker: "ANT" }), POLICY).ok).toBe(true);
  });

  it("stands down when the ticker is halted, paused, or the multiplier is pending", () => {
    expect(houseDecision(input({ halted: true }), POLICY)).toEqual({ ok: false, code: "TickerHalted" });
    expect(houseDecision(input({ tokenPaused: true }), POLICY)).toEqual({ ok: false, code: "TokenPaused" });
    expect(houseDecision(input({ multiplierPending: true }), POLICY)).toEqual({ ok: false, code: "MultiplierPending" });
  });

  it("stands down on a stale reference or a closed market", () => {
    expect(houseDecision(input({ refAgeSec: 86_401 }), POLICY)).toEqual({ ok: false, code: "StalePrice" });
    expect(houseDecision(input({ marketOpen: false }), POLICY)).toEqual({ ok: false, code: "MarketClosed" });
  });

  it("enforces the per-deal cap and the per-ticker inventory cap", () => {
    expect(houseDecision(input({ dealNotionalUsd: POLICY.house.maxDealUsd + 1 }), POLICY)).toEqual({
      ok: false,
      code: "DealTooLarge",
    });
    expect(
      houseDecision(input({ houseSide: "buyer", inventoryUsd: POLICY.house.maxInventoryUsdPerTicker, dealNotionalUsd: 10 }), POLICY),
    ).toEqual({ ok: false, code: "InventoryLimit" });
    // A seller reduces inventory, so the cap does not apply.
    expect(houseDecision(input({ houseSide: "seller", inventoryUsd: 10_000 }), POLICY).ok).toBe(true);
    expect(houseDecision(input({ houseSide: "seller", inventoryUsd: 49, dealNotionalUsd: 50 }), POLICY)).toEqual({
      ok: false,
      code: "InsufficientInventory",
    });
  });

  it("honours the daily stop-loss", () => {
    expect(houseDecision(input({ dailyPnlUsd: -POLICY.house.dailyStopLossUsd }), POLICY)).toEqual({
      ok: false,
      code: "DailyStopLoss",
    });
    expect(houseDecision(input({ dailyPnlUsd: -POLICY.house.dailyStopLossUsd + 0.01 }), POLICY).ok).toBe(true);
  });
});

describe("house wallet limits", () => {
  const sale = { dealId: "a", ticker: "AAPL", side: "seller" as const, usdgTotal: "0", notionalUsd: 50, deadline: 100 };
  const buy = { dealId: "b", ticker: "AAPL", side: "buyer" as const, usdgTotal: "60000000", notionalUsd: 60, deadline: 100 };
  const wallet = { rawAmount: 10n, stockRaw: 10n, stockUsd: 0, usdgBalance: 100_000_000n, maxInventoryUsd: 300 };

  it("allows one open sale per ticker and only stock it holds", () => {
    expect(reservationRefusal({ ...wallet, next: sale, open: [] })).toBeNull();
    expect(reservationRefusal({ ...wallet, next: sale, open: [sale] })).toBe("HouseBusy");
    expect(reservationRefusal({ ...wallet, next: sale, open: [], stockRaw: 9n })).toBe("InsufficientInventory");
  });

  it("never promises the same USDG twice or goes past the inventory cap", () => {
    expect(reservationRefusal({ ...wallet, next: buy, open: [] })).toBeNull();
    expect(reservationRefusal({ ...wallet, next: buy, open: [buy] })).toBe("InsufficientUsdg");
    expect(reservationRefusal({ ...wallet, next: buy, open: [], stockUsd: 250 })).toBe("InventoryLimit");
  });

  it("forgets deals past their deadline", () => {
    expect(openReservations([sale], 99)).toHaveLength(1);
    expect(openReservations([sale], 100)).toHaveLength(0);
  });
});
