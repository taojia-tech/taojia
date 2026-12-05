import { describe, expect, it } from "vitest";
import { releaseOnExpiry } from "../src/lib/deal-expiry";
import { closeIfAcceptable, codeOfferPrice, type TurnResolution } from "../src/lib/offer";

describe("release after an unsettled deadline", () => {
  const none = { buyer_sig: null, seller_sig: null, house_sig: null };

  it("releases only the party that signed", () => {
    expect(releaseOnExpiry({ ...none, buyer_sig: "0x1" }, null)).toEqual({ buyer: true, seller: false });
    expect(releaseOnExpiry(none, null)).toEqual({ buyer: false, seller: false });
  });

  it("holds the sender responsible when both signed", () => {
    expect(releaseOnExpiry({ ...none, buyer_sig: "0x1", seller_sig: "0x2" }, null)).toEqual({ buyer: false, seller: true });
    expect(releaseOnExpiry({ ...none, seller_sig: "0x2", house_sig: "0x3" }, "buyer")).toEqual({ buyer: true, seller: false });
  });
});

describe("closing an acceptable gap", () => {
  const ctx = { side: "seller" as const, reserveMicro: 349_000_000n, lastOwnMicro: 350_500_000n, lastOppMicro: 350_300_000n, refMicro: 350_000_000n, refAgeSec: 0 };
  const counter: TurnResolution = { offer: { action: "offer", priceMicro: 350_450_000n, message: "" }, source: "code", reason: "Offer" };

  it("accepts for the house when the gap is negligible", () => {
    const result = closeIfAcceptable(ctx, counter, { isFinal: false, isLastOwn: false, isHouse: true });
    expect(result.offer).toMatchObject({ action: "accept", priceMicro: 350_300_000n });
  });

  it("keeps countering for a user agent until the final offer", () => {
    expect(closeIfAcceptable(ctx, counter, { isFinal: false, isLastOwn: false, isHouse: false })).toBe(counter);
    expect(closeIfAcceptable(ctx, counter, { isFinal: true, isLastOwn: true, isHouse: false }).offer.action).toBe("accept");
  });

  it("never accepts beyond the reserve", () => {
    expect(closeIfAcceptable({ ...ctx, reserveMicro: 351_000_000n }, counter, { isFinal: true, isLastOwn: true, isHouse: true })).toBe(counter);
  });

  it("takes an acceptable price on a side's last turn so an overlapping deal is not lost", () => {
    const result = closeIfAcceptable(ctx, counter, { isFinal: false, isLastOwn: true, isHouse: false });
    expect(result.offer).toMatchObject({ action: "accept", priceMicro: 350_300_000n });
  });

  it("moves a user agent's last offer halfway when the price is not yet acceptable, within reserve", () => {
    const strict = { ...ctx, reserveMicro: 350_400_000n };
    const clamped = closeIfAcceptable(strict, counter, { isFinal: false, isLastOwn: true, isHouse: false });
    expect(clamped.offer).toMatchObject({ action: "offer", priceMicro: 350_400_000n });
  });

  it("does not open a counter at the secret reserve", () => {
    const price = codeOfferPrice({ side: "buyer", reserveMicro: 400_000_000n, lastOppMicro: 352_000_000n, refMicro: 350_000_000n, refAgeSec: 0 });
    expect(price).toBeLessThan(352_000_000n);
  });
});
