// Negotiation routes: live transcript (+ SSE) and EIP-712 signature intake.
// The transcript is public (Plan section 8) and never contains the reserve.
import { verifyTypedData, type TypedData } from "viem";
import { CHAIN_ID } from "../config";
import { database, type DealRow, type NegotiationRow, type OfferRow } from "../db";
import type { Address, Env } from "../env";
import { DEAL_TYPES, buildDomain } from "@taojia/protocol";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors";
import { json, route, sleep } from "../lib/http";
import { requireAddress } from "../lib/session";
import { houseAddress } from "../lib/house-wallet";
import { checksumAddress, readJson, signRequest } from "../lib/validation";

const TERMINAL_STATUSES = new Set(["awaiting_signatures", "awaiting_settlement", "settled", "failed", "cancelled"]);
const SSE_MAX_MS = 25_000;
const SSE_POLL_MS = 1_500;

function toPublicNegotiation(row: NegotiationRow, house: string | null): Record<string, unknown> {
  return {
    id: row.id,
    buyer: row.buyer,
    seller: row.seller,
    buyerIsHouse: house !== null && row.buyer.toLowerCase() === house,
    sellerIsHouse: house !== null && row.seller.toLowerCase() === house,
    ticker: row.ticker,
    status: row.status,
    lastPrice: row.last_price,
    refPrice: row.ref_price,
    refAgeSec: row.ref_age_sec,
    turn: row.turn,
    dealId: row.deal_id,
    endedReason: row.ended_reason,
    createdAt: row.created_at,
    endedAt: row.ended_at,
  };
}

function toPublicOffer(row: OfferRow): Record<string, unknown> {
  return {
    turn: row.turn,
    side: row.side,
    action: row.action,
    price: row.price,
    message: row.message,
    source: row.source,
    valid: row.valid === 1,
    reason: row.reason,
    createdAt: row.created_at,
  };
}

function dealRowToStruct(row: DealRow) {
  return {
    dealId: row.deal_id as `0x${string}`,
    buyer: checksumAddress(row.buyer),
    seller: checksumAddress(row.seller),
    stockToken: checksumAddress(row.token),
    rawAmount: BigInt(row.raw_amount),
    multiplier: BigInt(row.multiplier),
    priceUsdg: BigInt(row.price_usdg),
    usdgAmount: BigInt(row.usdg_amount),
    feeBpsEach: row.fee_bps_each,
    deadline: BigInt(row.deadline),
  };
}

export const negotiationRoutes = [
  route("GET", "/negotiations/:id", async ({ request, env, params }) => {
    const id = params.id ?? "";
    const db = database(env.DB);
    const negotiation = await db.getNegotiation(id);
    if (!negotiation) throw notFound("NegotiationNotFound", "no such negotiation");

    if ((request.headers.get("accept") ?? "").includes("text/event-stream")) {
      return sseStream(env, id);
    }

    const offers = await db.listOffers(id);
    return json({
      ok: true,
      negotiation: toPublicNegotiation(negotiation, houseAddress(env)?.toLowerCase() ?? null),
      offers: offers.map(toPublicOffer),
    });
  }),

  route("POST", "/negotiations/:id/sign", async ({ request, env, params }) => {
    const address = await requireAddress(env, request);
    const body = await readJson(request, signRequest);
    const id = params.id ?? "";
    const db = database(env.DB);

    const negotiation = await db.getNegotiation(id);
    if (!negotiation) throw notFound("NegotiationNotFound", "no such negotiation");
    if (negotiation.status === "failed" || negotiation.status === "cancelled") {
      throw conflict("NegotiationEnded", `negotiation is ${negotiation.status}`);
    }

    const deal = await db.getDealByNegotiation(id);
    if (!deal) throw conflict("NoDeal", "negotiation has not produced a deal yet");
    if (deal.status !== "awaiting_signatures" && deal.status !== "awaiting_settlement") {
      throw conflict("DealNotSignable", `deal is ${deal.status}`);
    }

    if (deal.deadline <= Math.floor(Date.now() / 1000)) {
      throw conflict("DealExpired", "the deal deadline has passed; it can no longer be settled");
    }

    const buyer = negotiation.buyer.toLowerCase();
    const seller = negotiation.seller.toLowerCase();
    const caller = address.toLowerCase();
    let role: "buyer" | "seller";
    if (caller === buyer) role = "buyer";
    else if (caller === seller) role = "seller";
    else throw forbidden("NotParty", "you are not a party to this negotiation");
    if (body.role !== role) throw forbidden("RoleMismatch", `you are the ${role} of this deal`);

    const struct = dealRowToStruct(deal);
    const domain = buildDomain({ chainId: CHAIN_ID, verifyingContract: env.SETTLEMENT_ADDRESS as Address });
    const valid = await verifyTypedData({
      address,
      domain,
      types: DEAL_TYPES as unknown as TypedData,
      primaryType: "Deal",
      message: struct,
      signature: body.deal_signature as `0x${string}`,
    });
    if (!valid) throw badRequest("BadDealSignature", "EIP-712 signature does not match the deal");

    // Without the buyer's USDG authorization or the seller's permit, settle() cannot be sent.
    const expected = role === "buyer" ? "eip3009" : "permit";
    if (body.payment?.kind !== expected || !body.payment.value) {
      throw badRequest("PaymentRequired", `the ${role} must send the ${expected} authorization with the signature`);
    }
    // Payment first, so a visible signature always has its authorization.
    await db.setDealPayment(deal.deal_id, role, JSON.stringify(body.payment));
    await db.setDealSignature(deal.deal_id, role, body.deal_signature);

    const updated = (await db.getDeal(deal.deal_id)) ?? deal;
    const house = houseAddress(env)?.toLowerCase() ?? null;
    const houseIsBuyer = house !== null && buyer === house;
    const houseIsSeller = house !== null && seller === house;
    const buyerSigned = Boolean(updated.buyer_sig) || (houseIsBuyer && Boolean(updated.house_sig));
    const sellerSigned = Boolean(updated.seller_sig) || (houseIsSeller && Boolean(updated.house_sig));
    const bothSigned = buyerSigned && sellerSigned;
    if (bothSigned) {
      await db.setDealStatus(deal.deal_id, "awaiting_settlement");
      await db.updateNegotiation(id, { status: "awaiting_settlement" });
    }
    return json({
      ok: true,
      role,
      dealId: deal.deal_id,
      status: bothSigned ? "awaiting_settlement" : "awaiting_signatures",
      missing: {
        buyer: !buyerSigned,
        seller: !sellerSigned,
      },
    });
  }),
];

function sseStream(env: Env, negotiationId: string): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (event: string, data: unknown): void => {
        controller.enqueue(encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`));
      };
      const deadline = Date.now() + SSE_MAX_MS;
      let lastTurn = -1;
      try {
        while (Date.now() < deadline) {
          const db = database(env.DB);
          const negotiation = await db.getNegotiation(negotiationId);
          if (!negotiation) {
            send("error", { code: "NegotiationNotFound" });
            break;
          }
          const offers = await db.listOffers(negotiationId);
          if (offers.length !== lastTurn + 1) {
            send("offers", offers.map(toPublicOffer));
            lastTurn = offers.length - 1;
          }
          send("status", toPublicNegotiation(negotiation, houseAddress(env)?.toLowerCase() ?? null));
          if (TERMINAL_STATUSES.has(negotiation.status)) break;
          await sleep(SSE_POLL_MS);
        }
      } catch {
        // client disconnected; fall through to close.
      } finally {
        try {
          controller.close();
        } catch {
          // already closed
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "content-type": "text/event-stream; charset=utf-8",
      "cache-control": "no-cache, no-transform",
      connection: "keep-alive",
      "x-accel-buffering": "no",
    },
  });
}
