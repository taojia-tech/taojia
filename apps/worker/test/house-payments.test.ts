import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";
import type { Env } from "../src/env";
import { housePaymentAuthorizations } from "../src/lib/house-wallet";

describe("house payment authorizations", () => {
  it("produces a package that can be stored as JSON", async () => {
    const key = generatePrivateKey();
    const house = privateKeyToAccount(key).address;
    const payments = await housePaymentAuthorizations(
      { HOUSE_PRIVATE_KEY: key, SETTLEMENT_ADDRESS: "0x0000000000000000000000000000000000000004" } as Env,
      {
        buyerTotal: 100_150_000n,
        deal: {
          dealId: `0x${"11".repeat(32)}`,
          buyer: house,
          seller: "0x0000000000000000000000000000000000000002",
          stockToken: "0x0000000000000000000000000000000000000003",
          rawAmount: 10n ** 18n,
          multiplier: 10n ** 18n,
          priceUsdg: 100_000_000n,
          usdgAmount: 100_000_000n,
          feeBpsEach: 15,
          deadline: 2_000_000_000n,
        },
      },
    );
    const stored = JSON.parse(JSON.stringify(payments)) as { buyer: { value: { v: number } } };
    expect([27, 28]).toContain(stored.buyer.value.v);
  });
});
