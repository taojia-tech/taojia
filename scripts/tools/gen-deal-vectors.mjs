#!/usr/bin/env node
// Generate 5 Deal EIP-712 vectors so the Solidity contract and this package can be cross-checked.
import { writeFileSync, mkdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDomain, dealDigest, computeUsdgAmount } from "../../packages/protocol/src/index.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const domain = buildDomain({ chainId: 4663, verifyingContract: "0x00000000000000000000000000000000000000AA" });
const W = 10n ** 18n;
const vectors = [];
for (let i = 1; i <= 5; i++) {
  const rawAmount = BigInt(i) * (W / 10n);
  const multiplier = W + BigInt(i) * 1_000_000_000_000_000n;
  const priceUsdg = BigInt(300 + i) * 1_000_000n;
  const usdgAmount = computeUsdgAmount({ rawAmount, multiplier, priceUsdg });
  const deal = {
    dealId: "0x" + i.toString(16).padStart(2, "0").repeat(32),
    buyer: "0x" + "22".repeat(20),
    seller: "0x" + "33".repeat(20),
    stockToken: "0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9",
    rawAmount,
    multiplier,
    priceUsdg,
    usdgAmount,
    feeBpsEach: 15,
    deadline: BigInt(1_800_000_000 + i),
  };
  vectors.push({ deal: Object.fromEntries(Object.entries(deal).map(([k, v]) => [k, v.toString()])), digest: dealDigest(domain, deal) });
}
mkdirSync(join(ROOT, "evidence"), { recursive: true });
writeFileSync(
  join(ROOT, "evidence", "deal-vectors.json"),
  JSON.stringify({ chainId: 4663, verifyingContract: domain.verifyingContract, vectors }, null, 2),
);
console.log(`wrote evidence/deal-vectors.json (${vectors.length} vectors)`);
for (const v of vectors) console.log(`  ${v.digest}  usdg=${v.deal.usdgAmount}`);
