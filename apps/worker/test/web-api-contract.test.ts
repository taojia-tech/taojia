import { describe, expect, it } from "vitest";
import {
  normalizeDeal,
  normalizeMandate,
  normalizeNegotiation,
  serializeCreateMandate,
  serializeSignBody,
} from "../../web/src/lib/api-contract";

describe("web Worker API boundary", () => {
  it("serializes the mandate form into the Worker ingress schema", () => {
    expect(
      serializeCreateMandate({
        ticker: "AAPL",
        side: "buyer",
        qtyRaw: "1000000000000000000",
        qtyShares: "1",
        targetPrice: "351.46",
        reserve: "355",
        expiresAt: "2026-12-05T10:00:00.000Z",
        minFillPct: 50,
      }),
    ).toEqual({
      ticker: "AAPL",
      side: "buyer",
      qty_raw: "1000000000000000000",
      target_price: "351.46",
      reserve_usdg: "355",
      expires_at: Math.floor(Date.parse("2026-12-05T10:00:00.000Z") / 1000),
      min_fill_pct: 50,
    });
  });

  it("normalizes the Worker negotiation envelope, micro prices, and timestamps", () => {
    const result = normalizeNegotiation({
      negotiation: {
        id: "neg_1",
        buyer: "0xbuyer",
        seller: "0xseller",
        ticker: "AAPL",
        status: "active",
        lastPrice: "351460000",
        refPrice: "351460000",
        refAgeSec: 20,
        turn: 2,
        dealId: null,
        endedReason: null,
        createdAt: 1_796_400_000,
        endedAt: null,
      },
      offers: [
        { turn: 1, side: "buyer", action: "offer", price: "351460000", message: "Bid", source: "code", valid: true, reason: null, createdAt: 1_796_400_010 },
      ],
    });
    expect(result.status).toBe("running");
    expect(result.lastPrice).toBe("351.46");
    expect(result.referencePrice).toBe("351.46");
    expect(result.offers[0]?.price).toBe("351.46");
    expect(result.offers[0]?.agent).toBe("user");
    expect(result.offers[0]?.at).toBe(new Date(1_796_400_010 * 1000).toISOString());
    expect(result.offersRemaining).toBe(7);
    expect(result.turnSide).toBe("seller");
  });

  it("normalizes a mandate response with nullable Unix expiry", () => {
    expect(
      normalizeMandate({
        id: "man_1",
        owner: "0xowner",
        ticker: "AAPL",
        side: "buyer",
        qtyRaw: "1000000000000000000",
        minFillPct: 50,
        targetPrice: "351.46",
        expiresAt: 1_796_400_000,
        style: null,
        status: "open",
        negotiationId: null,
        createdAt: 1_796_300_000,
      }),
    ).toMatchObject({
      expiresAt: new Date(1_796_400_000 * 1000).toISOString(),
      createdAt: new Date(1_796_300_000 * 1000).toISOString(),
      multiplier: null,
    });
  });

  it("serializes buyer authorization using the sign route payment envelope", () => {
    expect(
      serializeSignBody({
        role: "buyer",
        dealSig: "0xdealsig",
        auth: { validAfter: "0", validBefore: "100", nonce: "0xnonce", v: 27, r: "0xr", s: "0xs" },
      }),
    ).toEqual({
      role: "buyer",
      deal_signature: "0xdealsig",
      payment: {
        kind: "eip3009",
        value: { validAfter: "0", validBefore: "100", nonce: "0xnonce", v: 27, r: "0xr", s: "0xs" },
      },
    });
  });

  it("normalizes the Worker settle package and maps the house signature only to its side", () => {
    const result = normalizeDeal({
      deal: {
        dealId: `0x${"11".repeat(32)}`,
        buyer: "0x0000000000000000000000000000000000000001",
        seller: "0x0000000000000000000000000000000000000002",
        stockToken: "0x0000000000000000000000000000000000000003",
        rawAmount: "1000000000000000000",
        multiplier: "1000000000000000000",
        priceUsdg: "351460000",
        usdgAmount: "351460000",
        feeBpsEach: 15,
        deadline: "1796400900",
        ticker: "AAPL",
        pricePerShare: "351.46",
        totalUsdg: "351.46",
        feeEach: "0.52719",
        feeTotal: "1.05438",
      },
      status: "awaiting_settlement",
      negotiationId: "neg_1",
      settlePackage: {
        chainId: 46630,
        settlement: "0x0000000000000000000000000000000000000004",
        message: {},
        signatures: { buyer: null, seller: "0xsellersig", house: "0xhousesig", houseSide: "buyer" },
        payments: { buyer: { kind: "eip3009", value: { validBefore: "1796400900" } } },
      },
      txHash: null,
      formedAt: 1_796_400_000,
    });
    expect(result.status).toBe("ready");
    expect(result.buyerSig).toBe("0xhousesig");
    expect(result.sellerSig).toBe("0xsellersig");
    expect(result.auth).toEqual({ validBefore: "1796400900" });
    expect(result.negotiationId).toBe("neg_1");
  });
});
