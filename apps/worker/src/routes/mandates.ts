// Mandate routes (Plan section 8): POST /mandates, GET /mandates, DELETE /mandates/:id.
//
// The reserve is encrypted with AES-GCM (RESERVE_ENC_KEY) before it touches storage
// and is never returned to any client, logged, or placed in an LLM prompt.
import { FREE_ACTIVE_MANDATES, POLICY, PRICE_MAX_AGE_SECONDS, policy } from "../config";
import { database, type MandateRow } from "../db";
import type { Address, Env } from "../env";
import { toMicro } from "@taojia/engine";
import { encryptReserve } from "../lib/crypto";
import { conflict, forbidden, notFound, serverError } from "../lib/errors";
import { json, route } from "../lib/http";
import { newMandateId } from "../lib/ids";
import { fromMicro, isStale } from "../lib/prices";
import { requireAddress } from "../lib/session";
import { createMandateRequest, readJson } from "../lib/validation";

interface PublicMandate {
  id: string;
  owner: Address;
  ticker: string;
  side: string;
  qtyRaw: string;
  minFillPct: number;
  targetPrice: string | null;
  expiresAt: number | null;
  style: string | null;
  status: string;
  negotiationId: string | null;
  createdAt: number;
}

function toPublic(row: MandateRow): PublicMandate {
  return {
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

    // Non-US-person attestation is required before the first mandate.
    const user = await db.getUser(address);
    if (!user?.attested_non_us) {
      if (body.attest_non_us === true) {
        await db.setAttestation(address, now);
      } else {
        throw forbidden("AttestationRequired", "you must attest that you are not a US person before creating a mandate");
      }
    }

    // Premium (custom style) is not implemented yet: the plan flags payment/activation as undecided.
    if (body.style) throw forbidden("PremiumRequired", "custom negotiation style is a premium feature that is not enabled yet");

    // Tier cap. Premium is not purchasable yet, so everyone is on the free tier.
    const active = await db.countActiveMandates(address);
    if (active >= FREE_ACTIVE_MANDATES) {
      throw conflict("TierLimit", `free tier allows ${FREE_ACTIVE_MANDATES} active mandates`);
    }

    // Ticker must be tradeable right now.
    const price = await db.getPrice(body.ticker);
    if (!price) throw conflict("PriceUnavailable", `${body.ticker} has no price yet; the price cron has not run`);
    if (price.halted === 1) throw conflict("TickerHalted", `${body.ticker} is halted: ${price.halt_reason ?? "unknown"}`);

    if (!env.RESERVE_ENC_KEY) throw serverError("ConfigMissing", "RESERVE_ENC_KEY is not configured");
    // Store the reserve as integer micro-units so downstream BigInt(decrypt) is correct.
    const reserveMicro = toMicro(body.reserve_usdg);
    if (reserveMicro === null) throw conflict("BadReserve", "reserve_usdg must be a decimal USDG value");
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
      createdAt: row.created_at,
    })) as { negotiationId?: string | null; matched?: boolean } | null;

    const refreshed = (await db.getMandate(id)) ?? row;
    const anchorWarning = buildAnchorWarning(body.reserve_usdg, price.ref_price, price.age_sec, now);

    return json({
      ok: true,
      mandate: toPublic(refreshed),
      matched: matchResult?.matched ?? false,
      negotiationId: matchResult?.negotiationId ?? refreshed.negotiation_id,
      anchorWarning,
    });
  }),

  route("GET", "/mandates", async ({ request, env }) => {
    const address = await requireAddress(env, request);
    const db = database(env.DB);
    const rows = await db.listMandatesByOwner(address);
    return json({ ok: true, mandates: rows.map(toPublic) });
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
    await db.updateMandateStatus(row.id, "cancelled");
    await notifyMandateBook(env, row.ticker, "/remove", { id: row.id }).catch(() => undefined);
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
