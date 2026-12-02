// GET /tokens: ticker list, halt status, reference price and age (Plan section 8/9).
// Response shape is aligned with apps/web/src/lib/types.ts (TokenStatus).
import { CHAIN_ID, TOKENS, isHouseTicker } from "../config";
import { database } from "../db";
import { json, route } from "../lib/http";
import { fromMicro } from "../lib/prices";

export const tokenRoutes = [
  route("GET", "/tokens", async ({ env }) => {
    const db = database(env.DB);
    const prices = await db.listPrices();
    const byTicker = new Map(prices.map((row) => [row.ticker, row]));

    const tokens = TOKENS.map((token) => {
      const price = byTicker.get(token.ticker);
      const refMicro = price?.ref_price ? BigInt(price.ref_price) : null;
      const priceUsdg = refMicro !== null ? fromMicro(refMicro) : null;
      const source = price?.source ?? (token.priceSource ?? (token.feed ? "chainlink" : null));
      const haltReason = price?.halt_reason ?? (price ? null : "PriceUnavailable");
      return {
        // web TokenStatus fields
        ticker: token.ticker,
        address: token.address,
        feed: token.feed,
        priceUsdg,
        priceAgeSeconds: price?.age_sec ?? null,
        priceSource: source ?? "unavailable",
        tokenPaused: price?.token_paused === 1,
        multiplierChanged: Boolean(haltReason && /multiplier/i.test(haltReason)),
        halted: price?.halted === 1,
        multiplier: price?.multiplier ?? null,
        updatedAt: price?.updated_at ? new Date(price.updated_at * 1000).toISOString() : null,
        // extras for other clients / debugging
        refPrice: priceUsdg,
        ageSec: price?.age_sec ?? null,
        haltReason,
        houseAgent: isHouseTicker(token.ticker),
      };
    });

    return json({
      ok: true,
      chainId: CHAIN_ID,
      tokens,
      asOf: new Date().toISOString(),
      chainUnavailable: false,
    });
  }),
];