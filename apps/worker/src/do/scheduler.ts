// Scheduler Durable Object.
//
// Cloudflare's free plan allows only 5 Cron Triggers per account; this account is at the
// limit, so the testnet worker uses a self-rescheduling DO alarm instead of [triggers].
//
// SCHEDULER_MODE:
//   "off"     (default) : inert, native cron handles mainnet
//   "price"             : run the price cron every minute (real Chainlink feeds)
//   "seed"              : keep the seeded mock prices fresh (testnet, no feeds)
//   "indexer"           : run the chain indexer every minute (Settled/Cancelled -> D1)
//   "both"              : keep mock prices fresh AND run the indexer (testnet default)
//   "live"              : real price feeds AND the indexer every minute (mainnet)
import { runIndexerCron } from "../cron/indexer";
import { runPriceCron } from "../cron/price";
import { refreshSeededPrices } from "../cron/seed";
import type { Env } from "../env";

const INTERVAL_MS = 60_000;
const INDEXER_EVERY_MINUTES = 5;

export class Scheduler {
  constructor(
    private readonly state: DurableObjectState,
    private readonly env: Env,
  ) {}

  private mode(): string {
    return (this.env.SCHEDULER_MODE ?? "off").toLowerCase();
  }

  async fetch(_request: Request): Promise<Response> {
    if (this.mode() === "off") {
      await this.state.storage.deleteAlarm();
      return new Response(JSON.stringify({ ok: true, mode: "off" }), { headers: { "content-type": "application/json" } });
    }
    const current = await this.state.storage.getAlarm();
    if (current === null) await this.state.storage.setAlarm(Date.now() + 1_000);
    return new Response(JSON.stringify({ ok: true, mode: this.mode(), armed: true }), {
      headers: { "content-type": "application/json" },
    });
  }

  async alarm(): Promise<void> {
    const mode = this.mode();
    if (mode === "off") {
      await this.state.storage.deleteAlarm();
      return;
    }
    try {
      if (mode === "price") {
        await runPriceCron(this.env);
      } else if (mode === "seed") {
        await refreshSeededPrices(this.env);
      } else if (mode === "indexer") {
        await runIndexerCron(this.env);
      } else if (mode === "live") {
        // A price failure must not stop settlements from being recorded.
        await runPriceCron(this.env).catch((error) => console.error("price cron failed", error instanceof Error ? error.message : error));
        await runIndexerCron(this.env);
      } else if (mode === "both") {
        await refreshSeededPrices(this.env);
        await runIndexerCron(this.env);
      }
    } catch (error) {
      // Keep the loop alive; the next tick retries.
      console.error("scheduler tick failed", error instanceof Error ? error.message : error);
    }
    if (mode === "price" && new Date().getUTCMinutes() % INDEXER_EVERY_MINUTES === 0) {
      try {
        await runIndexerCron(this.env);
      } catch {
        // ignore
      }
    }
    await this.state.storage.setAlarm(Date.now() + INTERVAL_MS);
  }
}