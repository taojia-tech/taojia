import { pairKey, pickMatch } from "../src/lib/mandate-state";
import { describe, expect, it } from "vitest";
import type { MandateRow } from "../src/db";
import { afterMandateFill, afterNegotiationFailure } from "../src/lib/mandate-state";

const base: MandateRow = {
  id: "man_1",
  owner: "0xowner",
  ticker: "AAPL",
  side: "buyer",
  qty_raw: "1000",
  min_fill_pct: 50,
  target_price: null,
  reserve_enc: "ciphertext",
  expires_at: 2_000,
  style: null,
  status: "negotiating",
  negotiation_id: "neg_1",
  created_at: 1_000,
};

describe("mandate lifecycle decisions", () => {
  it("marks a fully filled mandate complete", () => {
    expect(afterMandateFill(base, 1_000n, 1_500)).toEqual({ status: "filled", qtyRaw: "1000", requeue: false });
  });

  it("reopens only the unfilled residual after a partial fill", () => {
    expect(afterMandateFill(base, 400n, 1_500)).toEqual({ status: "open", qtyRaw: "600", requeue: true });
  });

  it("does not requeue cancelled or expired mandates", () => {
    expect(afterMandateFill({ ...base, status: "cancelled" }, 400n, 1_500).status).toBe("cancelled");
    expect(afterMandateFill(base, 400n, 2_000).status).toBe("expired");
    expect(afterNegotiationFailure({ ...base, status: "cancelled" }, 1_500)).toBe("cancelled");
    expect(afterNegotiationFailure(base, 2_000)).toBe("expired");
  });

  it("reopens an eligible mandate after a no-deal session", () => {
    expect(afterNegotiationFailure(base, 1_500)).toBe("open");
  });
});

describe("pickMatch", () => {
  const a = { buyerId: "b1", sellerId: "s1" };
  const b = { buyerId: "b1", sellerId: "s2" };

  it("never rematches a pair that already failed", () => {
    expect(pickMatch([a, b], new Set([pairKey("b1", "s1")]))).toBe(b);
    expect(pickMatch([a], new Set([pairKey("b1", "s1")]))).toBeNull();
  });
});
