import { describe, expect, test } from "vitest";
import { checkDeal } from "../src/lib/deal";

describe("approval deal guards", () => {
  test("validates a complete deal without throwing during the contract shape checks", () => {
    const now = Math.floor(Date.now() / 1000);
    const result = checkDeal(
      {
        dealId: `0x${"11".repeat(32)}`,
        buyer: "0x0000000000000000000000000000000000000001",
        seller: "0x0000000000000000000000000000000000000002",
        stockToken: "0x0000000000000000000000000000000000000003",
        rawAmount: "1000000000000000000",
        multiplier: "1000000000000000000",
        priceUsdg: "350000000",
        usdgAmount: "350000000",
        feeBpsEach: 15,
        deadline: now + 600,
      },
      { now, settlement: "0x0000000000000000000000000000000000000004" },
    );

    expect(result.ok).toBe(true);
    expect(result.expectedUsdg).toBe(350_000_000n);
  });
});
