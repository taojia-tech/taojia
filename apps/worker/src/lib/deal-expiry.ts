// Who gets their mandate back when a formed deal passes its deadline unsettled.
// Pure: the party that did its part is released, the one that stalled is not, so a
// no-show can never be re-matched into an endless chain of new deals.
import type { DealRow } from "../db";

export interface ExpiryRelease {
  buyer: boolean;
  seller: boolean;
}

export function releaseOnExpiry(
  deal: Pick<DealRow, "buyer_sig" | "seller_sig" | "house_sig">,
  houseSide: "buyer" | "seller" | null,
): ExpiryRelease {
  const buyerSigned = Boolean(deal.buyer_sig) || (houseSide === "buyer" && Boolean(deal.house_sig));
  const sellerSigned = Boolean(deal.seller_sig) || (houseSide === "seller" && Boolean(deal.house_sig));
  if (buyerSigned && sellerSigned) {
    // Both signed, nobody sent settle(): the buyer sends it, unless the house is the buyer.
    const sender = houseSide === "buyer" ? "seller" : "buyer";
    return { buyer: sender !== "buyer", seller: sender !== "seller" };
  }
  return { buyer: buyerSigned, seller: sellerSigned };
}
