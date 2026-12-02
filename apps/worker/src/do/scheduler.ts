// Scheduler Durable Object.
//
// Cloudflare's free plan allows only 5 Cron Triggers per account; this account is
// already at the limit, so we do not use [triggers]. Instead a single self-rescheduling
// Durable Object alarm runs the price feed every minute and the chain indexer every
// five minutes. This stays inside the free tier (DO alarms are not cron triggers).
import { runIndexerCron } from "../cron/indexer";
import { runPriceCron } from "../cron/price";
import type { Env } from "../env";

const INTERVAL_MS = 60_000;
const INDEXER_EVERY_MINUTES = 5;

export class Scheduler {
  constructor(
    private readonly state: DurableObjectState,
    private readonly env: Env,
  ) {}

  async fetch(_request: Request): Promise<Response> {
    // Inert unless explicitly enabled: native Cron Trigger is the primary scheduler.
    if (this.env.SCHEDULER_FALLBACK !== "true") {
      await this.state.storage.deleteAlarm();
      return new Response(JSON.stringify({ ok: true, scheduled: false }), {
        headers: { "content-type": "application/json" },
      });
    }
    // Idempotent: only arm the loop if it is not already armed.
    const current = await this.state.storage.getAlarm();
    if (current === null) await this.state.storage.setAlarm(Date.now() + 1_000);
    return new Response(JSON.stringify({ ok: true, scheduled: true }), {
      headers: { "content-type": "application/json" },
    });
  }

  async alarm(): Promise<void> {
    if (this.env.SCHEDULER_FALLBACK !== "true") {
      // Native cron is handling scheduling; stop the fallback loop for good.
      await this.state.storage.deleteAlarm();
      return;
    }
    try {
      await runPriceCron(this.env);
    } catch {
      // Keep the loop alive; the next tick retries.
    }
    if (new Date().getUTCMinutes() % INDEXER_EVERY_MINUTES === 0) {
      try {
        await runIndexerCron(this.env);
      } catch {
        // Keep the loop alive.
      }
    }
    await this.state.storage.setAlarm(Date.now() + INTERVAL_MS);
  }
}