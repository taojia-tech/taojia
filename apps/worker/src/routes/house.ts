// GET /house: house-agent transparency (Plan section 10 page 7, Brief page 7).
// Inventory/PnL are read from the House Durable Object when configured; this route
// exposes the published parameters and a safe default when the house is disabled.
import { HOUSE_TICKERS, POLICY } from "../config";
import { database } from "../db";
import { json, route } from "../lib/http";
import { houseAddress } from "../lib/house-wallet";
import { valueHouseInventoryUsd } from "../lib/house";
import { createPublicClient, formatUnits, http, parseAbi } from "viem";
import { tokenByTicker } from "../config";

const balanceOfUiAbi = parseAbi(["function balanceOfUI(address account) view returns (uint256)"]);

export const houseRoutes = [
  route("GET", "/house", async ({ env }) => {
    const stub = env.HOUSE.get(env.HOUSE.idFromName("singleton"));
    const response = await stub.fetch("https://house/state");
    const payload = (await response.json()) as {
      state?: { inventory?: Record<string, number>; dailyPnlUsd?: number; totalPnlUsd?: number; stopped?: boolean; stoppedReason?: string | null };
    };
    const state = payload.state ?? {};
    const db = database(env.DB);
    const owner = houseAddress(env);
    const client = owner ? createPublicClient({ transport: http(env.RPC_URL) }) : null;
    const inventory = client && owner
      ? (await Promise.all(HOUSE_TICKERS.map(async (ticker) => {
          const token = tokenByTicker(ticker);
          if (!token) return null;
          const price = await db.getPrice(ticker);
          const sharesWad = (await client.readContract({
            address: token.address,
            abi: balanceOfUiAbi,
            functionName: "balanceOfUI",
            args: [owner],
          })) as bigint;
          if (sharesWad <= 0n) return null;
          const referencePriceMicro = price?.ref_price ? BigInt(price.ref_price) : 0n;
          const shares = formatUnits(sharesWad, 18).replace(/\.0+$/, "").replace(/(\.\d*?)0+$/, "$1");
          return { ticker, inventoryUsd: valueHouseInventoryUsd(sharesWad, referencePriceMicro), shares };
        }))).filter((row): row is NonNullable<typeof row> => row !== null)
      : [];
    return json({
      ok: true,
      enabled: Boolean(houseAddress(env)),
      inventory,
      inventorySource: "onchain",
      pnlUsd: state.totalPnlUsd ?? 0,
      pnlTodayUsd: state.dailyPnlUsd ?? 0,
      parameters: {
        tickers: [...HOUSE_TICKERS],
        quoteSpreadPct: POLICY.house.quoteSpreadPct,
        reserveSpreadPct: POLICY.house.reserveSpreadPct,
        maxInventoryUsdPerTicker: POLICY.house.maxInventoryUsdPerTicker,
        maxDealUsd: POLICY.house.maxDealUsd,
        dailyStopLossUsd: POLICY.house.dailyStopLossUsd,
        usesLlm: POLICY.house.usesLlm ?? false,
      },
      halted: state.stopped ?? false,
      haltReason: state.stoppedReason ?? null,
      updatedAt: new Date().toISOString(),
    });
  }),
];
