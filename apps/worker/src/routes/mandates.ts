// Mandate routes (Plan section 8): POST /mandates, GET /mandates, DELETE /mandates/:id.
//
// The reserve is encrypted with AES-GCM (RESERVE_ENC_KEY) before it touches storage
// and is never returned to any client, logged, or placed in an LLM prompt.
import { FREE_ACTIVE_MANDATES, MAX_DEAL_USDG, PREMIUM_ACTIVE_MANDATES, POLICY, PRICE_MAX_AGE_SECONDS, policy } from "../config";
import { database, type MandateRow, type PriceRow } from "../db";
import type { Address, Env } from "../env";
import { toMicro } from "@taojia/engine";
import { computeUsdgAmount } from "@taojia/protocol";
import { encryptReserve } from "../lib/crypto";
import { conflict, forbidden, notFound, serverError } from "../lib/errors";
import { json, route } from "../lib/http";
import { newMandateId } from "../lib/ids";
import { houseAddress, isHouseAddress } from "../lib/house-wallet";
import { attestationRequired } from "../lib/geo";
import { fromMicro, isStale } from "../lib/prices";
import { requireAddress } from "../lib/session";
import { createMandateRequest, readJson } from "../lib/validation";

interface PublicMandate {
  id: string;
  owner: Address;
  ticker: string;
  side: string;
  qtyRaw: string;
  multiplier: string | null;
  minFillPct: number;
  targetPrice: string | null;
  expiresAt: number | null;
  style: string | null;
  status: string;
  negotiationId: string | null;
  createdAt: number;
}

function toPublic(row: MandateRow, multiplier: string | null = null): PublicMandate {
  return {
    multiplier,
    id: row.id,
    owner: row.owner as Address,
    ticker: row.ticker,
    side: row.side,
    qtyRaw: row.qty_raw,
    minFillPct: row.min_fill_pct,
    targetPrice: row.target_price,
    expiresAt: row.expires_at,
    style: row.style,
    status: row.status,
    negotiationId: row.negotiation_id,
    createdAt: row.created_at,
  };
}

async function notifyMandateBook(env: Env, ticker: string, path: string, payload: unknown): Promise<unknown> {
  const id = env.MANDATE_BOOK.idFromName(ticker);
  const stub = env.MANDATE_BOOK.get(id);
  const response = await stub.fetch(`https://mandate-book${path}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw serverError("MandateBookUnavailable", `MandateBook rejected ${path}: ${response.status}`);
  }
  return response.json();
}

export const mandateRoutes = [
  route("POST", "/mandates", async ({ request, env }) => {
    const address = await requireAddress(env, request);
    const body = await readJson(request, createMandateRequest);
    const db = database(env.DB);
    const now = Math.floor(Date.now() / 1000);
    if (body.expires_at !== undefined && body.expires_at < now + 60) {
      throw conflict("ExpiryTooSoon", "mandate expiry must be at least 60 seconds in the future");
    }

    // Non-US-person attestation is required before the first mandate.
    const user = await db.getUser(address);
    if (attestationRequired(env) && !user?.attested_non_us) {
      if (body.attest_non_us === true) {
        await db.setAttestation(address, now);
      } else {
        throw forbidden("AttestationRequired", "you must attest that you are not a US person before creating a mandate");
      }
    }

    const subscription = await db.getActiveSubscription(address, now);
    const tier = subscription ? "premium" : "free";
    if (body.style && tier !== "premium") throw forbidden("PremiumRequired", "an active premium subscription is required for a custom negotiation style");

    // Apply the current subscription tier's active-mandate allowance.
    const active = await db.countActiveMandates(address, now);
    const activeLimit = tier === "premium" ? PREMIUM_ACTIVE_MANDATES : FREE_ACTIVE_MANDATES;
    if (active >= activeLimit) {
      throw conflict("TierLimit", `${tier} tier allows ${activeLimit} active mandates`);
    }

    // Every mandate can start LLM negotiations; bound create/cancel churn per wallet per day.
    const dailyLimit = tier === "premium" ? POLICY.tiers.premium.mandatesPerDay : POLICY.tiers.free.mandatesPerDay;
    if ((await db.countMandatesCreatedSince(address, now - 86_400)) >= dailyLimit) {
      throw conflict("DailyLimit", `${tier} tier allows ${dailyLimit} new mandates per 24 hours`);
    }

    // Ticker must be tradeable right now.
    const price = await db.getPrice(body.ticker);
    if (!price) throw conflict("PriceUnavailable", `${body.ticker} has no price yet; the price cron has not run`);
    if (price.halted === 1) throw conflict("TickerHalted", `${body.ticker} is halted: ${price.halt_reason ?? "unknown"}`);

    if (!env.RESERVE_ENC_KEY) throw serverError("ConfigMissing", "RESERVE_ENC_KEY is not configured");
    // Store the reserve as integer micro-units so downstream BigInt(decrypt) is correct.
    const reserveMicro = toMicro(body.reserve_usdg);
    if (reserveMicro === null) throw conflict("BadReserve", "reserve_usdg must be a decimal USDG value");
    // Refuse sizes the contract would reject, instead of failing after the negotiation.
    const highestPrice = [BigInt(price.ref_price ?? "0"), reserveMicro, toMicro(body.target_price ?? "") ?? 0n].reduce((a, b) => (a > b ? a : b));
    const worstCase = computeUsdgAmount({ rawAmount: BigInt(body.qty_raw), multiplier: BigInt(price.multiplier ?? "0"), priceUsdg: highestPrice });
    if (worstCase > MAX_DEAL_USDG) throw conflict("OverCap", `a mandate may be worth at most ${fromMicro(MAX_DEAL_USDG)} USDG in this beta`);
    const reserveEnc = await encryptReserve(reserveMicro.toString(), env.RESERVE_ENC_KEY);

    const id = newMandateId();
    const row: MandateRow = {
      id,
      owner: address,
      ticker: body.ticker,
      side: body.side,
      qty_raw: body.qty_raw,
      min_fill_pct: body.min_fill_pct ?? policy.negotiation.minFillPctDefault,
      target_price: body.target_price ?? null,
      reserve_enc: reserveEnc,
      expires_at: body.expires_at ?? null,
      style: body.style ?? null,
      status: "open",
      negotiation_id: null,
      created_at: now,
    };
    await db.insertMandate(row);

    const matchResult = (await notifyMandateBook(env, body.ticker, "/add", {
      id: row.id,
      owner: row.owner,
      ticker: row.ticker,
      side: row.side,
      qtyRaw: row.qty_raw,
      minFillPct: row.min_fill_pct,
      reserveEnc: row.reserve_enc,
      expiresAt: row.expires_at,
      createdAt: row.created_at,
    })) as { negotiationId?: string | null; matched?: boolean } | null;

    let houseMatch: { negotiationId?: string | null; matched?: boolean } | null = null;
    if (!matchResult?.matched && row.status === "open" && !isHouseAddress(env, address)) {
      houseMatch = await tryCreateHouseCounterMandate(env, db, row, body.reserve_usdg, price, now);
    }

    const refreshed = (await db.getMandate(id)) ?? row;
    const anchorWarning = buildAnchorWarning(body.reserve_usdg, price.ref_price, price.age_sec, now);

    return json({
      ok: true,
      mandate: toPublic(refreshed),
      matched: refreshed.status === "negotiating",
      negotiationId: refreshed.negotiation_id ?? matchResult?.negotiationId ?? null,
      counterpartyIsHouse: Boolean(refreshed.negotiation_id && refreshed.negotiation_id === houseMatch?.negotiationId),
      anchorWarning,
    });
  }),

  route("GET", "/mandates", async ({ request, env }) => {
    const address = await requireAddress(env, request);
    const db = database(env.DB);
    const rows = await db.listMandatesByOwner(address);
    const now = Math.floor(Date.now() / 1000);
    for (const row of rows) {
      if ((row.status === "open" || row.status === "negotiating") && row.expires_at !== null && row.expires_at <= now) {
        await db.updateMandateStatus(row.id, "expired");
        row.status = "expired";
      }
    }
    const multipliers = new Map((await db.listPrices()).map((price) => [price.ticker, price.multiplier]));
    return json({ ok: true, mandates: rows.map((row) => toPublic(row, multipliers.get(row.ticker) ?? null)) });
  }),

  route("DELETE", "/mandates/:id", async ({ request, env, params }) => {
    const address = await requireAddress(env, request);
    const db = database(env.DB);
    const row = await db.getMandate(params.id ?? "");
    if (!row) throw notFound("MandateNotFound", "no such mandate");
    if (row.owner.toLowerCase() !== address.toLowerCase()) throw forbidden("NotOwner", "you do not own this mandate");
    if (row.status !== "open" && row.status !== "negotiating") {
      throw conflict("NotCancellable", `mandate is ${row.status} and cannot be cancelled`);
    }
    if (row.negotiation_id) {
      const negotiation = await db.getNegotiation(row.negotiation_id);
      if (negotiation && (negotiation.status === "awaiting_signatures" || negotiation.status === "awaiting_settlement" || negotiation.status === "settled")) {
        throw conflict("DealPending", "a formed deal cannot be cancelled as a mandate; use the deal cancellation flow");
      }
    }
    await db.updateMandateStatus(row.id, "cancelled");
    await notifyMandateBook(env, row.ticker, "/remove", { id: row.id }).catch(() => undefined);
    if (row.negotiation_id) {
      const stub = env.NEGOTIATION.get(env.NEGOTIATION.idFromName(row.negotiation_id));
      await stub.fetch("https://negotiation/cancel", { method: "POST" }).catch(() => undefined);
    }
    return json({ ok: true, id: row.id, status: "cancelled" });
  }),
];

function buildAnchorWarning(
  reserveUsdg: string,
  refPrice: string | null,
  ageSec: number | null,
  now: number,
): string | null {
  if (!refPrice || ageSec === null) return null;
  const updatedAt = now - ageSec;
  if (isStale(updatedAt, now, PRICE_MAX_AGE_SECONDS)) return null;
  const refMicro = BigInt(refPrice);
  const reserveMicro = toMicroSafe(reserveUsdg);
  if (reserveMicro === null) return null;
  const low = (refMicro * BigInt(100 - POLICY.negotiation.anchorPct)) / 100n;
  const high = (refMicro * BigInt(100 + POLICY.negotiation.anchorPct)) / 100n;
  if (reserveMicro < low) return `reserve is more than ${POLICY.negotiation.anchorPct}% below the reference (${fromMicro(refMicro)})`;
  if (reserveMicro > high) return `reserve is more than ${POLICY.negotiation.anchorPct}% above the reference (${fromMicro(refMicro)})`;
  return null;
}

function toMicroSafe(value: string): bigint | null {
  return toMicro(value);
}

async function tryCreateHouseCounterMandate(
  env: Env,
  db: ReturnType<typeof database>,
  userMandate: MandateRow,
  userReserveDecimal: string,
  price: PriceRow | null,
  now: number,
): Promise<{ negotiationId?: string | null; matched?: boolean } | null> {
  const owner = houseAddress(env);
  const houseSide = userMandate.side === "buyer" ? "seller" : "buyer";
  const reference = price?.ref_price ? BigInt(price.ref_price) : 0n;
  const multiplier = price?.multiplier ? BigInt(price.multiplier) : 0n;
  if (!owner || !env.RESERVE_ENC_KEY || reference <= 0n || multiplier <= 0n || price?.age_sec === null || !price) return null;

  const userReserve = toMicro(userReserveDecimal);
  const maxNotional = toMicro(String(POLICY.house.maxDealUsd));
  if (userReserve === null || maxNotional === null) return null;
  const maxRaw = (maxNotional * 10n ** 36n) / (multiplier * reference);
  const userRaw = BigInt(userMandate.qty_raw);
  const houseRaw = userRaw < maxRaw ? userRaw : maxRaw;
  if (houseRaw <= 0n || (houseRaw * 100n) / userRaw < BigInt(userMandate.min_fill_pct)) return null;

  const notionalMicro = computeUsdgAmount({ rawAmount: houseRaw, multiplier, priceUsdg: reference });
  const houseStub = env.HOUSE.get(env.HOUSE.idFromName("singleton"));
  try {
    const quoteResponse = await houseStub.fetch("https://house/quote", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        ticker: userMandate.ticker,
        houseSide,
        refMicro: reference.toString(),
        refAgeSec: price.age_sec,
        halted: price.halted === 1,
        tokenPaused: price.token_paused === 1,
        multiplierPending: Boolean(price.halt_reason && /multiplier/i.test(price.halt_reason)),
        dealNotionalUsd: Number(notionalMicro) / 1_000_000,
      }),
    });
    if (!quoteResponse.ok) return null;
    const result = (await quoteResponse.json()) as { decision?: { ok: boolean; reserveMicro?: string } };
    if (!result.decision?.ok || !result.decision.reserveMicro) return null;
    const reserveMicro = BigInt(result.decision.reserveMicro);
    if (userMandate.side === "buyer" && userReserve < reserveMicro) return null;
    if (userMandate.side === "seller" && userReserve > reserveMicro) return null;

    const id = newMandateId();
    const reserveEnc = await encryptReserve(reserveMicro.toString(), env.RESERVE_ENC_KEY);
    const houseMandate: MandateRow = {
      id,
      owner,
      ticker: userMandate.ticker,
      side: houseSide,
      qty_raw: houseRaw.toString(),
      min_fill_pct: 100,
      target_price: null,
      reserve_enc: reserveEnc,
      expires_at: now + 90,
      style: null,
      status: "open",
      negotiation_id: null,
      created_at: now,
    };
    await db.insertMandate(houseMandate);
    const response = (await notifyMandateBook(env, userMandate.ticker, "/add", {
      id,
      owner,
      ticker: houseMandate.ticker,
      side: houseMandate.side,
      qtyRaw: houseMandate.qty_raw,
      minFillPct: houseMandate.min_fill_pct,
      reserveEnc: houseMandate.reserve_enc,
      expiresAt: houseMandate.expires_at,
      createdAt: houseMandate.created_at,
      counterFor: userMandate.id,
    })) as { negotiationId?: string | null; matched?: boolean } | null;
    if (!response?.matched) {
      await db.updateMandateStatus(id, "cancelled");
      await notifyMandateBook(env, userMandate.ticker, "/remove", { id }).catch(() => undefined);
    }
    return response;
  } catch {
    return null;
  }
}
