// GET /deals/:id: the settle()-ready package once both parties have signed.
// Only a party to the deal (or the house agent) may read it.
import { CHAIN_ID, FEE_BPS_EACH } from "../config";
import { database } from "../db";
import type { Address, Env } from "../env";
import { buildDomain, feeAmount } from "@taojia/protocol";
import { forbidden, notFound } from "../lib/errors";
import { json, route } from "../lib/http";
import { buildSettlePackage, type SerializedDeal } from "../lib/deal";
import { houseAddress } from "../lib/house-wallet";
import { requireAddress } from "../lib/session";
import { checksumAddress } from "../lib/validation";

export const dealRoutes = [
  route("GET", "/deals/:id", async ({ request, env, params }) => {
    const address = await requireAddress(env, request);
    const db = database(env.DB);
    const dealId = (params.id ?? "") as string;
    const row = await db.getDeal(dealId);
    if (!row) throw notFound("DealNotFound", "no such deal");

    const buyer = row.buyer.toLowerCase();
    const seller = row.seller.toLowerCase();
    const caller = address.toLowerCase();
    const house = houseAddress(env)?.toLowerCase() ?? null;
    const isParty = caller === buyer || caller === seller || (house !== null && caller === house);
    if (!isParty) throw forbidden("NotParty", "you are not a party to this deal");

    const rawAmount = BigInt(row.raw_amount);
    const multiplier = BigInt(row.multiplier);
    const priceUsdg = BigInt(row.price_usdg);
    const usdgAmount = BigInt(row.usdg_amount);
    const feeEach = feeAmount({ usdgAmount, feeBps: row.fee_bps_each || FEE_BPS_EACH });

    const serialized: SerializedDeal = {
      dealId: row.deal_id as `0x${string}`,
      buyer: checksumAddress(row.buyer),
      seller: checksumAddress(row.seller),
      stockToken: checksumAddress(row.token),
      rawAmount: rawAmount.toString(),
      multiplier: multiplier.toString(),
      priceUsdg: priceUsdg.toString(),
      usdgAmount: usdgAmount.toString(),
      feeBpsEach: row.fee_bps_each,
      deadline: row.deadline.toString(),
      ticker: row.ticker ?? "",
      pricePerShare: microToDecimal(priceUsdg),
      totalUsdg: microToDecimal(usdgAmount),
      feeEach: microToDecimal(feeEach),
      feeTotal: microToDecimal(feeEach * 2n),
    };

    const domain = buildDomain({ chainId: CHAIN_ID, verifyingContract: env.SETTLEMENT_ADDRESS as Address });
    const payments = row.payments ? (JSON.parse(row.payments) as unknown) : null;
    const houseSide = house !== null && house === buyer ? "buyer" : house !== null && house === seller ? "seller" : null;
    const package_ = buildSettlePackage({
      serialized,
      domain,
      chainId: CHAIN_ID,
      settlement: env.SETTLEMENT_ADDRESS as Address,
      buyerSig: row.buyer_sig,
      sellerSig: row.seller_sig,
      houseSig: row.house_sig,
      houseSide,
      payments,
    });
    const negotiation = await db.getNegotiationByDealId(dealId);
    const referenceSource = await db.getPrice(serialized.ticker);
    const reference = negotiation?.ref_price
      ? {
          ticker: serialized.ticker,
          priceUsdg: negotiation.ref_price,
          ageSeconds: negotiation.ref_age_sec ?? 0,
          source: referenceSource?.source ?? "unavailable",
          capturedAt: negotiation.created_at,
        }
      : null;

    return json({
      ok: true,
      deal: serialized,
      status: row.status,
      settlePackage: package_,
      negotiationId: negotiation?.id ?? null,
      txHash: row.tx_hash,
      formedAt: row.formed_at ?? Math.floor(Date.now() / 1000),
      reference,
      step: package_.ready
        ? "A human party can now send settle() from their own wallet (the platform never pays gas)."
        : "Waiting for the remaining signature(s).",
    });
  }),
];

function microToDecimal(micro: bigint): string {
  const whole = micro / 1_000_000n;
  const frac = (micro % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return frac.length ? `${whole}.${frac}` : whole.toString();
}
