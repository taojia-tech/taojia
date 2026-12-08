import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import mainnet from "../../../config/chain.mainnet.json";
import { parseAntQuote } from "../src/cron/price";
import type { Env } from "../src/env";
import { attestationRequired } from "../src/lib/geo";
import worker from "../src/index";
import { buildDeal } from "../src/lib/deal";
import { houseAddress } from "../src/lib/house-wallet";

const toml = readFileSync("wrangler.mainnet.toml", "utf8");

describe("mainnet profile", () => {
  it("targets chain 4663 with a live feed or price API for every token", () => {
    expect(mainnet.chain.chainId).toBe(4663);
    expect(mainnet.tokens).toHaveLength(11);
    for (const token of mainnet.tokens) expect(Boolean(token.feed || token.priceApi)).toBe(true);
  });

  it("has no IP geo-blocking while retaining the non-US attestation gate", () => {
    for (const line of ['ENVIRONMENT = "production"', 'ATTESTATION_REQUIRED = "true"', 'HOUSE_ENABLED = "true"', 'SCHEDULER_MODE = "live"']) {
      expect(toml).toContain(line);
    }
    expect(toml).not.toMatch(/GEOFENCE_/);
  });

  it("never inherits the open testnet settings", () => {
    expect(toml).not.toContain('ATTESTATION_REQUIRED = "false"');
    expect(attestationRequired({})).toBe(true);
  });

  it("reads the ANT quote only for the official address", () => {
    const body = { quotes: [{ bid: "125.02", ask: "125.2", deployments: [{ contractAddress: "0xbbB6c29bCc3a1028A2B54310DF73F4F7A3bcB373" }] }] };
    expect(parseAntQuote(body, "0xbbb6c29bcc3a1028a2b54310df73f4f7a3bcb373").bid).toBe("125.02");
    expect(parseAntQuote(body, "0x36c2861a1f94c6f277a388338a4f8a686e0d9b30").bid).toBeUndefined();
  });

  it("refuses to serve a bundle whose chain does not match", async () => {
    const response = await worker.fetch!(new Request("https://x/health"), { CHAIN_ID: "4663" } as Env, { waitUntil() {} } as unknown as ExecutionContext);
    expect(response.status).toBe(500);
  });

  it("stays off without a house key, and can be switched off with one", () => {
    expect(houseAddress({ HOUSE_ENABLED: "true" } as Env)).toBeNull();
    expect(houseAddress({ HOUSE_ENABLED: "false", HOUSE_PRIVATE_KEY: `0x${"11".repeat(32)}` } as Env)).toBeNull();
  });

  it("gives identical deals different, unguessable ids", () => {
    const parts = { buyer: "0x0000000000000000000000000000000000000001", seller: "0x0000000000000000000000000000000000000002", stockToken: "0x0000000000000000000000000000000000000003", rawAmount: 10n ** 18n, multiplier: 10n ** 18n, priceUsdg: 100_000_000n, ticker: "AAPL" } as const;
    const a = buildDeal(parts, 1_000n, 4663, "0x0000000000000000000000000000000000000004");
    const b = buildDeal(parts, 1_000n, 4663, "0x0000000000000000000000000000000000000004");
    expect(a.deal.dealId).not.toBe(b.deal.dealId);
  });
});
