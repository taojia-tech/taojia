import { describe, expect, it } from "vitest";
import chain from "../../../config/chain.mainnet.json";
import verify from "../../../evidence/deploy/mainnet-4663-verify.json";
import { TAOJIA_CONTRACTS, TREASURY } from "../src/lib/deployments";

const verified = (label: string) => verify.checks.find((c) => c.label === label)?.value.toLowerCase();

describe("published addresses", () => {
  it("match the deployed mainnet profile and its on-chain verification", () => {
    const [proxy, implementation, safe] = TAOJIA_CONTRACTS.map((c) => c.address.toLowerCase());
    expect(proxy).toBe(chain.contracts.settlement.proxy.toLowerCase());
    expect(implementation).toBe(chain.contracts.settlement.implementation.toLowerCase());
    expect(safe).toBe(verified("admin is TAOJIA_ADMIN_SAFE"));
    expect(TREASURY.address.toLowerCase()).toBe(verified("treasury is TAOJIA_TREASURY"));
  });
});
