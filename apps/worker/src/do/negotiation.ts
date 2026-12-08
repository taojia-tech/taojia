// Negotiation Durable Object: one per negotiation (Plan section 8 "Alur negosiasi").
//
// Guards implemented here:
//  - turns are driven by alarms; the whole session is bounded by 8 offers / 5 minutes
//  - DO state is persisted BEFORE any side effect (LLM call / deal write)
//  - offers always pass engine `validateOffer`; failures fall back to the code curve
//  - one mandate never sits in two active negotiations (the MandateBook enforces this)
//  - the reserve is decrypted only in memory and is never put in a prompt or a log
import {
  fromMicro,
  sessionStatus,
  solvePrice,
  toMicro,
  type PromptHistoryItem,
  type ValidateCtx,
} from "@taojia/engine";
import { computeUsdgAmount } from "@taojia/protocol";
import {
  CHAIN_ID,
  MAX_OFFERS,
  OFFERS_PER_SIDE,
  SESSION_TIMEOUT_SECONDS,
  TURN_TIMEOUT_SECONDS,
  policy,
  tokenByTicker,
} from "../config";
import { database, type PriceRow } from "../db";
import type { Address, Env } from "../env";
import { decryptReserve } from "../lib/crypto";
import { buildDeal, type DealParties } from "../lib/deal";
import { callGemini, parseKeyList } from "../lib/gemini";
import { json } from "../lib/http";
import { houseAddress, housePaymentAuthorizations, houseSignDeal, isHouseAddress } from "../lib/house-wallet";
import { closeIfAcceptable, codeTurn, parseLlmJson, resolveAgentTurn, type TurnResolution } from "../lib/offer";
import { buildNegotiationPrompt } from "../lib/prompt";

type Side = "buyer" | "seller";

interface NegotiationState {
  id: string;
  ticker: string;
  buyerMandateId: string;
  sellerMandateId: string;
  buyer: string;
  seller: string;
  houseBuyer: boolean;
  houseSeller: boolean;
  status: "active" | "awaiting_signatures" | "failed" | "cancelled";
  phase: "idle" | "turning" | "final";
  turn: number;
  sideCounts: { buyer: number; seller: number };
  lastBuyerMicro: string | null;
  lastSellerMicro: string | null;
  refMicro: string | null;
  refAgeSec: number | null;
  multiplier: string | null;
  fillRaw: string;
  startedAt: number;
  lastTurnAt: number;
  schemaFailures: number;
  endedReason: string | null;
}

interface StartPayload {
  negotiationId: string;
  buyerMandateId: string;
  sellerMandateId: string;
  fillRaw: string;
}

const STATE_KEY = "state";
const TURN_DELAY_MS = 3_000;

export class Negotiation implements DurableObject {
  private readonly ctx: DurableObjectState;
  private readonly env: Env;
  private readonly cooldowns = new Map<string, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
  }

  private db() {
    return database(this.env.DB);
  }

  private loadState(): Promise<NegotiationState | undefined> {
    return this.ctx.storage.get<NegotiationState>(STATE_KEY);
  }

  private saveState(state: NegotiationState): Promise<void> {
    return this.ctx.storage.put(STATE_KEY, state);
  }

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    try {
      if (path === "/start" && request.method === "POST") {
        return await this.handleStart((await request.json()) as StartPayload);
      }
      if (path === "/state" && request.method === "GET") {
        const state = await this.loadState();
        return state ? json({ ok: true, state: publicState(state) }) : json({ ok: false, error: "NotStarted" }, { status: 404 });
      }
      if (path === "/cancel" && request.method === "POST") {
        const state = await this.loadState();
        if (state) await this.finalize(state, "cancelled", "Cancelled", Math.floor(Date.now() / 1000));
        return json({ ok: true });
      }
      return json({ ok: false, error: "NoRoute" }, { status: 404 });
    } catch (error) {
      return json({ ok: false, error: error instanceof Error ? error.message : "Internal" }, { status: 500 });
    }
  }

  async alarm(): Promise<void> {
    await this.runTurn();
  }

  private async handleStart(payload: StartPayload): Promise<Response> {
    const existing = await this.loadState();
    if (existing) return json({ ok: true, state: publicState(existing) });

    const db = this.db();
    const buyerMandate = await db.getMandate(payload.buyerMandateId);
    const sellerMandate = await db.getMandate(payload.sellerMandateId);
    if (!buyerMandate || !sellerMandate) {
      return json({ ok: false, error: "MandateMissing" }, { status: 400 });
    }
    const now = Math.floor(Date.now() / 1000);
    const state: NegotiationState = {
      id: payload.negotiationId,
      ticker: buyerMandate.ticker,
      buyerMandateId: buyerMandate.id,
      sellerMandateId: sellerMandate.id,
      buyer: buyerMandate.owner,
      seller: sellerMandate.owner,
      houseBuyer: isHouseAddress(this.env, buyerMandate.owner),
      houseSeller: isHouseAddress(this.env, sellerMandate.owner),
      status: "active",
      phase: "idle",
      turn: 0,
      sideCounts: { buyer: 0, seller: 0 },
      lastBuyerMicro: null,
      lastSellerMicro: null,
      refMicro: null,
      refAgeSec: null,
      multiplier: null,
      fillRaw: payload.fillRaw,
      startedAt: now,
      lastTurnAt: now,
      schemaFailures: 0,
      endedReason: null,
    };
    await this.saveState(state);
    await this.ctx.storage.setAlarm(Date.now() + 500);
    return json({ ok: true, state: publicState(state) });
  }

  private async runTurn(): Promise<void> {
    const state = await this.loadState();
    if (!state || state.status !== "active") return;
    const now = Math.floor(Date.now() / 1000);
    const db = this.db();

    // Stall detector: a turn must not sit unfinished far beyond the policy bound.
    if (now - state.lastTurnAt > TURN_TIMEOUT_SECONDS * 3) {
      await this.finalize(state, "failed", "turn_timeout", now);
      return;
    }

    const offers = await db.listOffers(state.id);
    const session = sessionStatus({
      offersCount: offers.length,
      sideCounts: state.sideCounts,
      startedAt: state.startedAt,
      now,
    });
    if (session.ended) {
      await this.finalize(state, "failed", session.reason, now);
      return;
    }
    if (now - state.startedAt >= SESSION_TIMEOUT_SECONDS) {
      await this.finalize(state, "failed", "timeout", now);
      return;
    }

    // Pick the side that has spoken less, so neither side starves.
    let side: Side = state.sideCounts.buyer <= state.sideCounts.seller ? "buyer" : "seller";
    if (state.sideCounts[side] >= OFFERS_PER_SIDE) side = side === "buyer" ? "seller" : "buyer";
    if (state.sideCounts[side] >= OFFERS_PER_SIDE) {
      await this.finalize(state, "failed", "side_limit", now);
      return;
    }

    const mandateId = side === "buyer" ? state.buyerMandateId : state.sellerMandateId;
    const mandate = await db.getMandate(mandateId);
    if (!mandate) {
      await this.finalize(state, "failed", "MandateMissing", now);
      return;
    }
    if (mandate.status === "cancelled" || mandate.status === "expired") {
      await this.finalize(state, "cancelled", "MandateCancelled", now);
      return;
    }
    if (mandate.expires_at !== null && mandate.expires_at <= now) {
      await this.finalize(state, "failed", "MandateExpired", now);
      return;
    }
    if (!this.env.RESERVE_ENC_KEY) throw new Error("RESERVE_ENC_KEY is not configured");
    const reserveMicro = BigInt(await decryptReserve(mandate.reserve_enc, this.env.RESERVE_ENC_KEY));

    const price = await db.getPrice(state.ticker);
    const refMicro = price?.ref_price ? BigInt(price.ref_price) : null;
    const refAgeSec = price?.age_sec ?? null;
    if (!price || !refMicro || price.halted === 1 || price.token_paused === 1 || refAgeSec === null || refAgeSec >= 86_400) {
      await this.finalize(state, "failed", price?.halt_reason ?? "PriceUnavailable", now);
      return;
    }
    const setReference = state.refMicro === null && refMicro !== null;
    if (setReference) {
      state.refMicro = refMicro.toString();
      state.refAgeSec = refAgeSec;
    }
    state.multiplier = price?.multiplier ?? state.multiplier;

    // PERSIST BEFORE SIDE EFFECT.
    state.phase = "turning";
    state.lastTurnAt = now;
    await this.saveState(state);

    const lastOwn = side === "buyer" ? state.lastBuyerMicro : state.lastSellerMicro;
    const lastOpp = side === "buyer" ? state.lastSellerMicro : state.lastBuyerMicro;
    const ctx: ValidateCtx = {
      side,
      reserveMicro,
      lastOwnMicro: lastOwn !== null ? BigInt(lastOwn) : null,
      lastOppMicro: lastOpp !== null ? BigInt(lastOpp) : null,
      refMicro,
      refAgeSec: refAgeSec ?? undefined,
    };

    const history: PromptHistoryItem[] = offers.map((offer) => ({
      side: offer.side,
      action: offer.action,
      priceMicro: offer.price ? BigInt(offer.price) : undefined,
      message: offer.message ?? "",
    }));

    const isHouseSide = side === "buyer" ? state.houseBuyer : state.houseSeller;
    let resolution: TurnResolution;
    if (isHouseSide) {
      resolution = await this.houseTurn(ctx, state, side, price);
    } else {
      const targetMicro = mandate.target_price ? toMicro(mandate.target_price) : null;
      const prompt = buildNegotiationPrompt({
        side,
        ticker: state.ticker,
        refMicro,
        refAgeSec: refAgeSec ?? undefined,
        // Target is visible to its own agent; never forward it if it equals the reserve.
        targetMicro: targetMicro !== null && targetMicro !== reserveMicro ? targetMicro : undefined,
        history,
        turn: state.turn + 1,
        remainingOffers: MAX_OFFERS - offers.length,
        style: mandate.style ?? undefined,
      });
      const call = await callGemini({
        models: [this.env.GEMINI_MODEL, this.env.GEMINI_FALLBACK_MODEL].filter(
          (m): m is string => typeof m === "string" && m.length > 0,
        ),
        keys: parseKeyList(this.env.GEMINI_KEYS),
        prompt,
        cooldowns: this.cooldowns,
      });
      const raw = call.ok ? parseLlmJson(call.text) : null;
      resolution = resolveAgentTurn(ctx, raw);
      if (!call.ok || resolution.source === "code") state.schemaFailures += 1;
    }

    resolution = closeIfAcceptable(ctx, resolution, {
      isFinal: offers.length >= MAX_OFFERS - 1,
      isLastOwn: state.sideCounts[side] >= OFFERS_PER_SIDE - 1,
      isHouse: isHouseSide,
    });

    const source = isHouseSide && resolution.offer.action !== "walk_away" ? "house" : resolution.source;
    const offerRow = {
      negotiation_id: state.id,
      turn: state.turn,
      side,
      action: resolution.offer.action,
      price: resolution.offer.priceMicro !== undefined ? resolution.offer.priceMicro.toString() : null,
      message: resolution.offer.message,
      source,
      valid: 1,
      reason: resolution.reason,
      created_at: now,
    };
    await db.insertOffer(offerRow);

    if (resolution.offer.action === "walk_away") {
      await this.finalize(state, "failed", resolution.reason || "WalkAway", now);
      return;
    }

    let dealMicro: bigint | null = null;
    if (resolution.offer.action === "accept") {
      dealMicro = lastOpp !== null ? BigInt(lastOpp) : null;
      if (dealMicro === null) {
        await this.finalize(state, "failed", "AcceptNoTarget", now);
        return;
      }
    } else if (resolution.offer.priceMicro !== undefined) {
      if (side === "buyer") state.lastBuyerMicro = resolution.offer.priceMicro.toString();
      else state.lastSellerMicro = resolution.offer.priceMicro.toString();
    }

    state.sideCounts[side] += 1;
    state.turn += 1;
    state.phase = "idle";
    await this.saveState(state);
    await db.updateNegotiation(state.id, {
      turn: state.turn,
      last_price: offerRow.price,
      ...(setReference ? { ref_price: state.refMicro, ref_age_sec: state.refAgeSec } : {}),
      status: "active",
    });

    if (dealMicro === null && state.lastBuyerMicro !== null && state.lastSellerMicro !== null) {
      const buyerMicro = BigInt(state.lastBuyerMicro);
      const sellerMicro = BigInt(state.lastSellerMicro);
      const solved = solvePrice({ buyerMicro, sellerMicro });
      if (solved !== null) dealMicro = solved;
    }

    if (dealMicro !== null) {
      try {
        await this.formDeal(state, dealMicro, now);
      } catch (error) {
        // Never let the alarm retry into a misleading "max_offers"; record the real failure.
        console.error("deal formation failed", state.id, error instanceof Error ? error.message : error);
        await this.finalize(state, "failed", "DealFormationFailed", now);
      }
      return;
    }

    if (state.turn >= MAX_OFFERS) {
      await this.finalize(state, "failed", "max_offers", now);
      return;
    }
    await this.ctx.storage.setAlarm(Date.now() + TURN_DELAY_MS);
  }

  private async houseTurn(ctx: ValidateCtx, state: NegotiationState, side: Side, price: PriceRow): Promise<TurnResolution> {
    const refMicro = state.refMicro !== null ? BigInt(state.refMicro) : null;
    if (refMicro === null || ctx.refAgeSec === undefined) return codeFallback(ctx, "HouseNoReference");
    const multiplier = state.multiplier !== null ? BigInt(state.multiplier) : 0n;
    const notional =
      multiplier > 0n
        ? Number(computeUsdgAmount({ rawAmount: BigInt(state.fillRaw), multiplier, priceUsdg: refMicro })) / 1e6
        : 0;

    const stub = this.env.HOUSE.get(this.env.HOUSE.idFromName("singleton"));
    const response = await stub.fetch("https://house/quote", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ticker: state.ticker,
        houseSide: side,
        refMicro: refMicro.toString(),
        refAgeSec: ctx.refAgeSec,
        halted: price?.halted === 1,
        tokenPaused: price?.token_paused === 1,
        multiplierPending: Boolean(price?.halt_reason && /multiplier/i.test(price.halt_reason)),
        dealNotionalUsd: notional,
      }),
    });
    const payload = (await response.json()) as { decision?: { ok: boolean; quoteMicro?: string; code?: string } };
    if (!payload.decision?.ok) {
      return {
        offer: { action: "walk_away", message: "House desk is unavailable under its current risk limits." },
        source: "code",
        reason: `House:${payload.decision?.code ?? "Refused"}`,
      };
    }
    // Plan section 9: the house uses the deterministic code concession curve (no LLM),
    // while the House DO above still enforces inventory / stop-loss / market guards.
    if (ctx.lastOwnMicro == null) {
      return resolveAgentTurn(ctx, {
        action: "offer",
        price_usdg: fromMicro(BigInt(payload.decision.quoteMicro ?? refMicro.toString())),
        message: "House desk opening quote.",
      });
    }
    return codeTurn(ctx);
  }

  private async formDeal(state: NegotiationState, priceUsdg: bigint, now: number): Promise<void> {
    const db = this.db();
    const token = tokenByTicker(state.ticker);
    if (!token || state.multiplier === null) {
      await this.finalize(state, "failed", "TokenNotTradeable", now);
      return;
    }
    const parties: DealParties = {
      buyer: state.buyer as Address,
      seller: state.seller as Address,
      stockToken: token.address,
      rawAmount: BigInt(state.fillRaw),
      multiplier: BigInt(state.multiplier),
      priceUsdg,
      ticker: state.ticker,
    };
    const built = buildDeal(parties, BigInt(now), CHAIN_ID, this.env.SETTLEMENT_ADDRESS as Address);
    if (built.violations.length > 0) {
      await this.finalize(state, "failed", `DealInvalid:${built.violations.join("|")}`, now);
      return;
    }

    const house = houseAddress(this.env);
    const houseSide = house && house.toLowerCase() === parties.buyer.toLowerCase()
      ? "buyer"
      : house && house.toLowerCase() === parties.seller.toLowerCase()
        ? "seller"
        : null;
    let houseSig: `0x${string}` | null = null;
    let payments: Record<string, unknown> | null = null;
    if (houseSide) {
      try {
        houseSig = await houseSignDeal(this.env, built.domain, built.deal);
        payments = await housePaymentAuthorizations(this.env, {
          deal: built.deal,
          buyerTotal: built.usdgAmount + built.feeEach,
        });
      } catch {
        await this.finalize(state, "failed", "HouseAuthorizationUnavailable", now);
        return;
      }
      if (!houseSig || !payments) {
        await this.finalize(state, "failed", "HouseAuthorizationUnavailable", now);
        return;
      }
      // The signatures leave the Worker only if the wallet can cover this deal too.
      const stub = this.env.HOUSE.get(this.env.HOUSE.idFromName("singleton"));
      const response = await stub.fetch("https://house/reserve", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          dealId: built.deal.dealId,
          ticker: state.ticker,
          houseSide,
          rawAmount: parties.rawAmount.toString(),
          usdgTotal: (built.usdgAmount + built.feeEach).toString(),
          notionalUsd: Number(built.usdgAmount) / 1_000_000,
          refMicro: state.refMicro ?? priceUsdg.toString(),
          deadline: Number(built.deadline),
        }),
      });
      const reserved = (await response.json()) as { ok?: boolean; code?: string };
      if (!reserved.ok) {
        await this.finalize(state, "failed", `House:${reserved.code ?? "Refused"}`, now);
        return;
      }
    }

    await db.insertDeal({
      deal_id: built.deal.dealId,
      tx_hash: null,
      block: null,
      buyer: parties.buyer,
      seller: parties.seller,
      token: parties.stockToken,
      ticker: state.ticker,
      raw_amount: parties.rawAmount.toString(),
      multiplier: parties.multiplier.toString(),
      price_usdg: priceUsdg.toString(),
      usdg_amount: built.usdgAmount.toString(),
      fee_bps_each: built.deal.feeBpsEach,
      fee_total: built.feeTotal.toString(),
      deadline: Number(built.deadline),
      status: "awaiting_signatures",
      buyer_sig: null,
      seller_sig: null,
      house_sig: null,
      payments: payments ? JSON.stringify(payments) : null,
      formed_at: now,
      settled_at: null,
    });

    // The house signs only off-chain authorizations; a human party sends settle() and pays gas.
    if (houseSide && houseSig) await db.setDealSignature(built.deal.dealId, "house", houseSig);

    state.status = "awaiting_signatures";
    state.phase = "final";
    state.endedReason = "deal";
    await this.saveState(state);
    await db.updateNegotiation(state.id, {
      status: "awaiting_signatures",
      deal_id: built.deal.dealId,
      last_price: priceUsdg.toString(),
      ended_at: now,
    });
    await this.ctx.storage.deleteAlarm();
  }

  private async finalize(state: NegotiationState, status: "failed" | "cancelled", reason: string, now: number): Promise<void> {
    state.status = status;
    state.phase = "final";
    state.endedReason = reason;
    await this.saveState(state);
    await this.db().updateNegotiation(state.id, { status, ended_reason: reason, ended_at: now });
    await this.ctx.storage.deleteAlarm();
    const mandateBook = this.env.MANDATE_BOOK.get(this.env.MANDATE_BOOK.idFromName(state.ticker));
    await mandateBook.fetch("https://mandate-book/reopen", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ negotiationId: state.id }),
    }).catch(() => undefined);
  }
}

function codeFallback(ctx: ValidateCtx, reason: string): TurnResolution {
  const resolution = resolveAgentTurn(ctx, null);
  return { ...resolution, reason };
}

function publicState(state: NegotiationState): Record<string, unknown> {
  return {
    id: state.id,
    ticker: state.ticker,
    status: state.status,
    phase: state.phase,
    turn: state.turn,
    sideCounts: state.sideCounts,
    lastBuyerMicro: state.lastBuyerMicro,
    lastSellerMicro: state.lastSellerMicro,
    refMicro: state.refMicro,
    refAgeSec: state.refAgeSec,
    houseBuyer: state.houseBuyer,
    houseSeller: state.houseSeller,
    startedAt: state.startedAt,
    endedReason: state.endedReason,
    policy: {
      maxOffers: policy.negotiation.maxOffers,
      turnTimeoutSeconds: policy.negotiation.turnTimeoutSeconds,
      sessionTimeoutSeconds: policy.negotiation.sessionTimeoutSeconds,
      schemaFailureLimit: policy.negotiation.schemaFailureLimit,
    },
  };
}
