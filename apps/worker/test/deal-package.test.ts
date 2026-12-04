import { describe, expect, it } from "vitest";
import { buildSettlePackage } from "../src/lib/deal";

const serialized = {
  dealId: `0x${"11".repeat(32)}` as `0x${string}`,
  buyer: "0x0000000000000000000000000000000000000001" as `0x${string}`,
  seller: "0x0000000000000000000000000000000000000002" as `0x${string}`,
  stockToken: "0x0000000000000000000000000000000000000003" as `0x${string}`,
  rawAmount: "1",
  multiplier: "1",
  priceUsdg: "1",
  usdgAmount: "1",
  feeBpsEach: 15,
  deadline: "100",
  ticker: "AAPL",
  pricePerShare: "0.000001",
  totalUsdg: "0.000001",
  feeEach: "0",
  feeTotal: "0",
};

const common = {
  serialized,
  domain: { name: "TaojiaSettlement", version: "1", chainId: 46630, verifyingContract: serialized.stockToken },
  chainId: 46630,
  settlement: serialized.stockToken,
  buyerSig: null,
  sellerSig: null,
  houseSig: "0xhouse",
  payments: null,
};

describe("house settle package readiness", () => {
  it("does not treat the house signature as both parties when the human has not signed", () => {
    const result = buildSettlePackage({ ...common, houseSide: "buyer" });
    expect(result.ready).toBe(false);
    expect(result.missing).toEqual(["seller"]);
  });

  it("accepts exactly the human signature plus the house signature", () => {
    const result = buildSettlePackage({ ...common, buyerSig: "0xbuyer", houseSide: "seller" });
    expect(result.ready).toBe(true);
    expect(result.missing).toEqual([]);
  });
});
