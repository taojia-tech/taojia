// GET /tokens: ticker list, halt status, reference price and age (Plan section 8/9).
// Response shape is aligned with apps/web/src/lib/types.ts (TokenStatus).
import { CHAIN_ID, TOKENS, isHouseTicker } from "../config";
import { houseAddress } from "../lib/house-wallet";
import { database } from "../db";
import { json, route } from "../lib/http";
import { fromMicro } from "../lib/prices";
import { RANGES, buildCandles, isRange, sampledBucket, type PricePoint } from "../lib/candles";
import { badRequest, notFound } from "../lib/errors";
import { readFeedHistory } from "../lib/feed-history";

const HISTORY_CACHE_SECONDS = 300;

export const tokenRoutes = [
  // Reference-price candles: past oracle rounds, or our own samples without a feed.
  route("GET", "/tokens/:ticker/history", async ({ env, ctx, url, params }) => {
    const token = TOKENS.find((item) => item.ticker === params.ticker);
    if (!token) throw notFound("UnknownTicker", "unknown ticker");
    const range = url.searchParams.get("range") ?? "7d";
    if (!isRange(range)) throw badRequest("BadRange", "range must be 24h, 7d or 30d");

    const cache = typeof caches === "undefined" ? undefined : (caches as unknown as { default?: Cache }).default;
    const cacheKey = new Request(`${url.origin}/tokens/${token.ticker}/history?range=${range}`);
    const hit = await cache?.match(cacheKey);
    if (hit) return new Response(hit.body, hit);

    const { seconds, bucket } = RANGES[range];
    const from = Math.floor(Date.now() / 1000) - seconds;
    const db = database(env.DB);
    let points: PricePoint[] = [];
    if (token.feed) {
      const row = (await db.listPrices()).find((item) => item.ticker === token.ticker);
      if (row?.multiplier) {
        points = await readFeedHistory({ rpcUrl: env.RPC_URL, feed: token.feed, uiMultiplier: BigInt(row.multiplier), from });
      }
    } else {
      const stored = await db.listPricePoints(token.ticker, from);
      points = stored.map((item) => ({ t: item.at, p: BigInt(item.price) }));
    }

    const size = token.feed ? bucket : sampledBucket(points, bucket);
    const response = json(
      {
        ok: true,
        ticker: token.ticker,
        range,
        source: token.feed ? "chainlink" : (token.priceSource ?? "unavailable"),
        bucketSeconds: size,
        candles: buildCandles(points, from, size).map((candle) => ({
          t: candle.t,
          o: fromMicro(candle.o),
          h: fromMicro(candle.h),
          l: fromMicro(candle.l),
          c: fromMicro(candle.c),
        })),
      },
      { headers: { "cache-control": `public, max-age=${HISTORY_CACHE_SECONDS}` } },
    );
    if (cache && points.length > 0) ctx.waitUntil(cache.put(cacheKey, response.clone()));
    return response;
  }),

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
        houseAgent: houseAddress(env) !== null && isHouseTicker(token.ticker),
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