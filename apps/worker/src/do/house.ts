// House Durable Object: the house agent's quoting + risk state (Plan section 9).
//
// No LLM: the house uses the same code concession curve as the fallback path, so it
// never consumes Gemini quota. It never quotes ANT. It only signs; it never pays gas.
import { POLICY } from "../config";
import type { Env } from "../env";
import { json } from "../lib/http";
import { houseDecision, type HouseSide } from "../lib/house";
import { isMarketOpen } from "../lib/prices";

interface HouseState {
  inventory: Record<string, number>;
  dailyPnlUsd: number;
  day: string;
  stopped: boolean;
  stoppedReason: string | null;
}

const STATE_KEY = "house_state";

function utcDay(now: number): string {
  return new Date(now * 1000).toISOString().slice(0, 10);
}

export class House implements DurableObject {
  private readonly ctx: DurableObjectState;
  private readonly env: Env;

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }

  private async load(now: number): Promise<HouseState> {
    const stored = await this.ctx.storage.get<HouseState>(STATE_KEY);
    const day = utcDay(now);
    if (!stored) return { inventory: {}, dailyPnlUsd: 0, day, stopped: false, stoppedReason: null };
    if (stored.day !== day) return { ...stored, dailyPnlUsd: 0, day, stopped: false, stoppedReason: null };
    return stored;
  }

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    const now = Math.floor(Date.now() / 1000);
    try {
      if (path === "/state" && request.method === "GET") {
        return json({ ok: true, state: await this.load(now) });
      }
      if (path === "/quote" && request.method === "POST") {
        return await this.handleQuote(now, (await request.json()) as QuotePayload);
      }
      if (path === "/fill" && request.method === "POST") {
        return await this.handleFill(now, (await request.json()) as FillPayload);
      }
      if (path === "/reset" && request.method === "POST") {
        await this.ctx.storage.put<HouseState>(STATE_KEY, {
          inventory: {},
          dailyPnlUsd: 0,
          day: utcDay(now),
          stopped: false,
          stoppedReason: null,
        });
        return json({ ok: true });
      }
      return json({ ok: false, error: "NoRoute" }, { status: 404 });
    } catch (error) {
      return json({ ok: false, error: error instanceof Error ? error.message : "Internal" }, { status: 500 });
    }
  }

  private async handleQuote(now: number, payload: QuotePayload): Promise<Response> {
    const state = await this.load(now);
    if (state.stopped) return json({ ok: true, decision: { ok: false, code: state.stoppedReason ?? "Stopped" } });

    const decision = houseDecision(
      {
        ticker: payload.ticker,
        houseSide: payload.houseSide,
        refMicro: BigInt(payload.refMicro),
        refAgeSec: payload.refAgeSec,
        halted: payload.halted,
        tokenPaused: payload.tokenPaused,
        multiplierPending: payload.multiplierPending,
        marketOpen: isMarketOpen(now),
        inventoryUsd: state.inventory[payload.ticker] ?? 0,
        dailyPnlUsd: state.dailyPnlUsd,
        dealNotionalUsd: payload.dealNotionalUsd,
      },
      POLICY,
    );
    return json({
      ok: true,
      decision: decision.ok
        ? {
            ok: true,
            houseSide: decision.houseSide,
            quoteMicro: decision.quoteMicro.toString(),
            reserveMicro: decision.reserveMicro.toString(),
          }
        : { ok: false, code: decision.code },
    });
  }

  private async handleFill(now: number, payload: FillPayload): Promise<Response> {
    const state = await this.load(now);
    const delta = payload.notionalUsd * (payload.houseSide === "buyer" ? 1 : -1);
    state.inventory[payload.ticker] = (state.inventory[payload.ticker] ?? 0) + delta;
    state.dailyPnlUsd += payload.pnlUsd;
    if (state.dailyPnlUsd <= -Math.abs(POLICY.house.dailyStopLossUsd)) {
      state.stopped = true;
      state.stoppedReason = "DailyStopLoss";
    }
    await this.ctx.storage.put<HouseState>(STATE_KEY, state);
    return json({ ok: true, state });
  }
}

interface QuotePayload {
  ticker: string;
  houseSide: HouseSide;
  refMicro: string;
  refAgeSec: number;
  halted?: boolean;
  tokenPaused?: boolean;
  multiplierPending?: boolean;
  dealNotionalUsd: number;
}

interface FillPayload {
  ticker: string;
  houseSide: HouseSide;
  notionalUsd: number;
  pnlUsd: number;
}
