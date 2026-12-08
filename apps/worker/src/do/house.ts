// House Durable Object: the house agent's quoting + risk state (Plan section 9).
//
// No LLM: the house uses the same code concession curve as the fallback path, so it
// never consumes Gemini quota. It never quotes ANT. It only signs; it never pays gas.
import { POLICY } from "../config";
import { createPublicClient, http, parseAbi } from "viem";
import type { Env } from "../env";
import { json } from "../lib/http";
import {
  houseDecision,
  openReservations,
  promisedUsdg,
  reservationRefusal,
  valueHouseInventoryUsd,
  type HouseReservation,
  type HouseSide,
} from "../lib/house";
import { isMarketOpen } from "../lib/prices";
import { houseAddress } from "../lib/house-wallet";
import { tokenByTicker, USDG } from "../config";

interface HouseState {
  reservations?: HouseReservation[];
  dailyPnlUsd: number;
  totalPnlUsd: number;
  day: string;
  stopped: boolean;
  stoppedReason: string | null;
  processedDealIds: string[];
}

const STATE_KEY = "house_state";
const balanceAbi = parseAbi([
  "function balanceOf(address account) view returns (uint256)",
  "function balanceOfUI(address account) view returns (uint256)",
]);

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
    if (!stored) return { dailyPnlUsd: 0, totalPnlUsd: 0, day, stopped: false, stoppedReason: null, processedDealIds: [] };
    if (stored.day !== day) return { ...stored, dailyPnlUsd: 0, totalPnlUsd: stored.totalPnlUsd ?? 0, day, stopped: false, stoppedReason: null, processedDealIds: stored.processedDealIds ?? [] };
    return { ...stored, totalPnlUsd: stored.totalPnlUsd ?? 0, processedDealIds: stored.processedDealIds ?? [] };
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
      if (path === "/reserve" && request.method === "POST") {
        return await this.handleReserve(now, (await request.json()) as ReservePayload);
      }
      if (path === "/fill" && request.method === "POST") {
        return await this.handleFill(now, (await request.json()) as FillPayload);
      }
      if (path === "/reset" && request.method === "POST") {
        await this.ctx.storage.put<HouseState>(STATE_KEY, {
          dailyPnlUsd: 0,
          totalPnlUsd: 0,
          day: utcDay(now),
          stopped: false,
          stoppedReason: null,
          processedDealIds: [],
        });
        return json({ ok: true });
      }
      return json({ ok: false, error: "NoRoute" }, { status: 404 });
    } catch (error) {
      return json({ ok: false, error: error instanceof Error ? error.message : "Internal" }, { status: 500 });
    }
  }

  private async handleQuote(now: number, payload: QuotePayload): Promise<Response> {
    // Testnet uses mock tokens and seeded 24/7 prices: no market hours, no inventory cap (brief).
    const testnet = this.env.ENVIRONMENT === "testnet";
    // Chain reads happen before the state is loaded, so nothing interleaves after it.
    const wallet = testnet ? null : await this.walletBalances(payload.ticker);
    const state = await this.load(now);
    if (state.stopped) return json({ ok: true, decision: { ok: false, code: state.stoppedReason ?? "Stopped" } });
    if (!testnet && !wallet) return json({ ok: true, decision: { ok: false, code: "BalanceUnavailable" } });
    const open = openReservations(state.reservations ?? [], now);
    if (payload.houseSide === "seller" && open.some((r) => r.side === "seller" && r.ticker === payload.ticker)) {
      return json({ ok: true, decision: { ok: false, code: "HouseBusy" } });
    }

    const decision = houseDecision(
      {
        ticker: payload.ticker,
        houseSide: payload.houseSide,
        refMicro: BigInt(payload.refMicro),
        refAgeSec: payload.refAgeSec,
        halted: payload.halted,
        tokenPaused: payload.tokenPaused,
        multiplierPending: payload.multiplierPending,
        marketOpen: testnet || isMarketOpen(now),
        unlimitedInventory: testnet,
        inventoryUsd: wallet ? valueHouseInventoryUsd(wallet.sharesWad, BigInt(payload.refMicro)) : 0,
        usdgFreeUsd: wallet ? Number(wallet.usdg - promisedUsdg(open)) / 1_000_000 : undefined,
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

  private async handleReserve(now: number, payload: ReservePayload): Promise<Response> {
    const testnet = this.env.ENVIRONMENT === "testnet";
    const wallet = testnet ? null : await this.walletBalances(payload.ticker);
    if (!testnet && !wallet) return json({ ok: false, code: "BalanceUnavailable" });
    const state = await this.load(now);
    if (state.stopped) return json({ ok: false, code: state.stoppedReason ?? "Stopped" });
    const open = openReservations(state.reservations ?? [], now);
    const next: HouseReservation = {
      dealId: payload.dealId.toLowerCase(),
      ticker: payload.ticker,
      side: payload.houseSide,
      usdgTotal: payload.houseSide === "buyer" ? payload.usdgTotal : "0",
      notionalUsd: payload.notionalUsd,
      deadline: payload.deadline,
    };
    if (wallet) {
      const refusal = reservationRefusal({
        next,
        open,
        rawAmount: BigInt(payload.rawAmount),
        stockRaw: wallet.stockRaw,
        stockUsd: valueHouseInventoryUsd(wallet.sharesWad, BigInt(payload.refMicro)),
        usdgBalance: wallet.usdg,
        maxInventoryUsd: POLICY.house.maxInventoryUsdPerTicker,
      });
      if (refusal) return json({ ok: false, code: refusal });
    }
    await this.ctx.storage.put<HouseState>(STATE_KEY, { ...state, reservations: [...open, next] });
    return json({ ok: true });
  }

  private async handleFill(now: number, payload: FillPayload): Promise<Response> {
    const state = await this.load(now);
    const dealId = payload.dealId.toLowerCase();
    if (state.processedDealIds.includes(dealId)) return json({ ok: true, duplicate: true, state });
    state.reservations = (state.reservations ?? []).filter((r) => r.dealId !== dealId);
    state.dailyPnlUsd += payload.pnlUsd;
    state.totalPnlUsd += payload.pnlUsd;
    state.processedDealIds = [...state.processedDealIds, dealId].slice(-5_000);
    if (state.dailyPnlUsd <= -Math.abs(POLICY.house.dailyStopLossUsd)) {
      state.stopped = true;
      state.stoppedReason = "DailyStopLoss";
    }
    await this.ctx.storage.put<HouseState>(STATE_KEY, state);
    return json({ ok: true, state });
  }

  /** The wallet is the inventory: top-ups and withdrawals count immediately. */
  private async walletBalances(ticker: string): Promise<{ usdg: bigint; stockRaw: bigint; sharesWad: bigint } | null> {
    const owner = houseAddress(this.env);
    const token = tokenByTicker(ticker);
    if (!owner || !token) return null;
    try {
      const client = createPublicClient({ transport: http(this.env.RPC_URL) });
      const [usdg, stockRaw, sharesWad] = await Promise.all([
        client.readContract({ address: USDG, abi: balanceAbi, functionName: "balanceOf", args: [owner] }),
        client.readContract({ address: token.address, abi: balanceAbi, functionName: "balanceOf", args: [owner] }),
        client.readContract({ address: token.address, abi: balanceAbi, functionName: "balanceOfUI", args: [owner] }),
      ]);
      return { usdg, stockRaw, sharesWad };
    } catch {
      return null;
    }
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

interface ReservePayload {
  dealId: string;
  ticker: string;
  houseSide: HouseSide;
  rawAmount: string;
  usdgTotal: string;
  notionalUsd: number;
  refMicro: string;
  deadline: number;
}

interface FillPayload {
  dealId: string;
  ticker: string;
  houseSide: HouseSide;
  notionalUsd: number;
  pnlUsd: number;
}
