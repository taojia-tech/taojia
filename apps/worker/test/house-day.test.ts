import { test, expect } from "vitest";
import { readFileSync } from "node:fs";
import { houseDecision } from "../src/lib/house";
import { POLICY } from "../src/config";

interface Step {
  houseSide: "buyer" | "seller";
  notionalUsd: number;
  pnlUsd: number;
}

interface HouseState {
  inventory: Record<string, number>;
  dailyPnlUsd: number;
  stopped: boolean;
  stoppedReason: string | null;
}

interface DayRow {
  i: number;
  refused?: string;
  quote?: bigint;
  inventory?: number;
  pnl?: number;
  stopped?: boolean;
}

const policy = POLICY;
const ref = 351_460_000n; // AAPL mock, micro USDG
const ticker = "AAPL";

/** Replays the House DO state machine (do/house.ts handleFill) for one trading day. */
function runDay(steps: Step[]): { state: HouseState; log: DayRow[] } {
  const state: HouseState = { inventory: { [ticker]: policy.house.maxInventoryUsdPerTicker }, dailyPnlUsd: 0, stopped: false, stoppedReason: null };
  const log: DayRow[] = [];
  for (const [i, step] of steps.entries()) {
    if (state.stopped) {
      log.push({ i, refused: state.stoppedReason ?? "Stopped" });
      continue;
    }
    const decision = houseDecision(
      {
        ticker,
        houseSide: step.houseSide,
        refMicro: ref,
        refAgeSec: 60,
        marketOpen: true,
        inventoryUsd: state.inventory[ticker] ?? 0,
        dailyPnlUsd: state.dailyPnlUsd,
        dealNotionalUsd: step.notionalUsd,
      },
      policy,
    );
    if (!decision.ok) {
      log.push({ i, refused: decision.code });
      continue;
    }
    const delta = step.notionalUsd * (step.houseSide === "buyer" ? 1 : -1);
    state.inventory[ticker] = (state.inventory[ticker] ?? 0) + delta;
    state.dailyPnlUsd += step.pnlUsd;
    if (state.dailyPnlUsd <= -Math.abs(policy.house.dailyStopLossUsd)) {
      state.stopped = true;
      state.stoppedReason = "DailyStopLoss";
    }
    log.push({ i, quote: decision.quoteMicro, inventory: state.inventory[ticker], pnl: state.dailyPnlUsd, stopped: state.stopped });
  }
  return { state, log };
}

test("house quotes are on the correct side of the reserve", () => {
  const seller = houseDecision({ ticker, houseSide: "seller", refMicro: ref, refAgeSec: 60, marketOpen: true, inventoryUsd: 100, dealNotionalUsd: 70 }, policy);
  expect(seller.ok).toBe(true);
  if (seller.ok) {
    expect(seller.quoteMicro).toBeGreaterThan(seller.reserveMicro);
    expect(seller.quoteMicro).toBeGreaterThan(ref); // sells above reference
  }
  const buyer = houseDecision({ ticker, houseSide: "buyer", refMicro: ref, refAgeSec: 60, marketOpen: true, dealNotionalUsd: 70 }, policy);
  expect(buyer.ok).toBe(true);
  if (buyer.ok) expect(buyer.quoteMicro).toBeLessThan(ref);
});

test("house refuses oversized deals, stale prices, closed market and unlisted tickers", () => {
  expect(houseDecision({ ticker, houseSide: "seller", refMicro: ref, refAgeSec: 60, inventoryUsd: 100, marketOpen: true, dealNotionalUsd: 500 }, policy)).toMatchObject({ ok: false, code: "DealTooLarge" });
  expect(houseDecision({ ticker, houseSide: "seller", refMicro: ref, refAgeSec: 90_000, inventoryUsd: 100, marketOpen: true, dealNotionalUsd: 70 }, policy)).toMatchObject({ ok: false, code: "StalePrice" });
  expect(houseDecision({ ticker, houseSide: "seller", refMicro: ref, refAgeSec: 60, inventoryUsd: 100, marketOpen: false, dealNotionalUsd: 70 }, policy)).toMatchObject({ ok: false, code: "MarketClosed" });
  expect(houseDecision({ ticker: "UNKNOWN", houseSide: "seller", refMicro: ref, refAgeSec: 60, marketOpen: true, dealNotionalUsd: 70 }, policy)).toMatchObject({ ok: false, code: "HouseDoesNotQuoteTicker" });
  expect(houseDecision({ ticker, houseSide: "seller", refMicro: ref, refAgeSec: 60, inventoryUsd: 100, marketOpen: true, dealNotionalUsd: 70, tokenPaused: true }, policy)).toMatchObject({ ok: false, code: "TokenPaused" });
});

test("one trading day: inventory tracked, limits respected, stop-loss trips and blocks further quotes", () => {
  const { state, log } = runDay([
    { houseSide: "seller", notionalUsd: 70, pnlUsd: 0.12 },
    { houseSide: "seller", notionalUsd: 70, pnlUsd: -0.4 },
    { houseSide: "buyer", notionalUsd: 70, pnlUsd: -0.35 },
    { houseSide: "seller", notionalUsd: 70, pnlUsd: -19.5 },
    { houseSide: "seller", notionalUsd: 70, pnlUsd: 1 },
  ]);
  expect(state.inventory[ticker]).toBeDefined();
  expect(Math.abs(state.inventory[ticker] ?? 0)).toBeLessThanOrEqual(policy.house.maxInventoryUsdPerTicker);
  expect(state.stopped).toBe(true);
  expect(state.stoppedReason).toBe("DailyStopLoss");
  expect(log.some((r) => r.refused === "DailyStopLoss")).toBe(true);
});

test("inventory cap blocks a buyer-side fill that would exceed the per-ticker limit", () => {
  const decision = houseDecision(
    { ticker, houseSide: "buyer", refMicro: ref, refAgeSec: 60, marketOpen: true, inventoryUsd: 280, dealNotionalUsd: 70 },
    policy,
  );
  expect(decision).toMatchObject({ ok: false, code: "InventoryLimit" });
});
