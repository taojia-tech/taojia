// Mock-price refresher for chains without Chainlink feeds (testnet 46630 / Elysium 99801).
// Keeps the seeded D1 rows fresh so `age_sec` never trips the 24h staleness guard.
// Reads the current rows and rewrites them with `updated_at = now`.
import { database } from "../db";
import type { Env } from "../env";

export async function refreshSeededPrices(env: Env): Promise<number> {
  const db = database(env.DB);
  const now = Math.floor(Date.now() / 1000);
  const rows = await db.listPrices();
  let updated = 0;
  for (const row of rows) {
    if (!row.ref_price) continue;
    await db.upsertPrice({
      ...row,
      source: row.source ?? "mock",
      updated_at: now,
      age_sec: 0,
      halted: 0,
      halt_reason: null,
    });
    updated += 1;
  }
  await db.setState("seed_refresh_at", String(now));
  return updated;
}