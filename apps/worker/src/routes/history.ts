// GET /history: settled deals from the indexer (Plan section 8). Public.
import { TOKEN_BY_ADDRESS } from "../config";
import { database } from "../db";
import { json, route } from "../lib/http";
import { paginationQuery, parseQuery } from "../lib/validation";

export const historyRoutes = [
  route("GET", "/history", async ({ env, url }) => {
    const { limit, offset } = parseQuery(url, paginationQuery);
    const db = database(env.DB);
    const rows = await db.listSettledDeals(limit, offset);
    const deals = rows.map((row) => ({
      dealId: row.deal_id,
      txHash: row.tx_hash,
      block: row.block,
      buyer: row.buyer,
      seller: row.seller,
      token: row.token,
      // Rows indexed straight from a Settled event carry no ticker: derive it from the token address.
      ticker: row.ticker ?? TOKEN_BY_ADDRESS.get(row.token.toLowerCase())?.ticker ?? "",
      rawAmount: row.raw_amount,
      priceUsdg: row.price_usdg,
      usdgAmount: row.usdg_amount,
      feeTotal: row.fee_total,
      settledAt: row.settled_at,
    }));
    return json({ ok: true, limit, offset, deals });
  }),
];
