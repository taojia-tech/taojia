// GET /house: house-agent transparency (Plan section 10 page 7, Brief page 7).
// Inventory/PnL are read from the House Durable Object when configured; this route
// exposes the published parameters and a safe default when the house is disabled.
import { HOUSE_TICKERS, POLICY } from "../config";
import { json, route } from "../lib/http";

export const houseRoutes = [
  route("GET", "/house", async () => {
    return json({
      ok: true,
      enabled: false,
      inventory: [],
      pnlUsd: 0,
      pnlTodayUsd: 0,
      parameters: {
        tickers: [...HOUSE_TICKERS],
        quoteSpreadPct: POLICY.house.quoteSpreadPct,
        reserveSpreadPct: POLICY.house.reserveSpreadPct,
        maxInventoryUsdPerTicker: POLICY.house.maxInventoryUsdPerTicker,
        maxDealUsd: POLICY.house.maxDealUsd,
        dailyStopLossUsd: POLICY.house.dailyStopLossUsd,
        usesLlm: POLICY.house.usesLlm ?? false,
      },
      halted: false,
      haltReason: null,
      updatedAt: new Date().toISOString(),
    });
  }),
];