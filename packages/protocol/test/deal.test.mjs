import { test } from "node:test";
import assert from "node:assert/strict";
import {
  DEAL_TYPEHASH_STRING,
  DEAL_TYPEHASH,
  computeUsdgAmount,
  feeAmount,
  buildDomain,
  dealDigest,
  validateDealShape,
  MAX_DEAL_USDG,
} from "../src/index.mjs";
import { keccak256, toBytes } from "viem";

test("DEAL_TYPEHASH string matches the plan and hashes correctly", () => {
  assert.equal(
    DEAL_TYPEHASH_STRING,
    "Deal(bytes32 dealId,address buyer,address seller,address stockToken,uint256 rawAmount,uint256 multiplier,uint256 priceUsdg,uint256 usdgAmount,uint16 feeBpsEach,uint64 deadline)",
  );
  assert.equal(DEAL_TYPEHASH, keccak256(toBytes(DEAL_TYPEHASH_STRING)));
});

test("computeUsdgAmount: exact vectors", () => {
  const W = 10n ** 18n;
  // 1 share, multiplier 1.0, 100 USDG/share => 100 USDG = 100_000_000 (6dp)
  assert.equal(computeUsdgAmount({ rawAmount: W, multiplier: W, priceUsdg: 100_000_000n }), 100_000_000n);
  // 0.5 share at 200 USDG => 100 USDG
  assert.equal(computeUsdgAmount({ rawAmount: W / 2n, multiplier: W, priceUsdg: 200_000_000n }), 100_000_000n);
  // multiplier 1.001090616965388660 applied to 1 share at 351.46 USDG
  const raw = W;
  const mult = 1001090616965388660n;
  const price = 351_460_000n;
  const got = computeUsdgAmount({ rawAmount: raw, multiplier: mult, priceUsdg: price });
  assert.equal(got, (raw * mult * price) / (W * W));
  assert.ok(got > 351_000_000n && got < 352_000_000n);
  // floors to zero for dust
  assert.equal(computeUsdgAmount({ rawAmount: 1n, multiplier: W, priceUsdg: 1n }), 0n);
});

test("feeAmount floors", () => {
  assert.equal(feeAmount({ usdgAmount: 100_000_000n, feeBps: 15 }), 150_000n); // 0.15% of 100 USDG
  assert.equal(feeAmount({ usdgAmount: 1n, feeBps: 15 }), 0n);
});

test("dealDigest is stable and bound to the domain", () => {
  const domain = buildDomain({ chainId: 4663, verifyingContract: "0x1111111111111111111111111111111111111111" });
  const deal = {
    dealId: "0x" + "11".repeat(32),
    buyer: "0x2222222222222222222222222222222222222222",
    seller: "0x3333333333333333333333333333333333333333",
    stockToken: "0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9",
    rawAmount: 10n ** 18n,
    multiplier: 10n ** 18n,
    priceUsdg: 351_460_000n,
    usdgAmount: 351_460_000n,
    feeBpsEach: 15,
    deadline: 1_800_000_000n,
  };
  const a = dealDigest(domain, deal);
  const b = dealDigest(domain, deal);
  assert.match(a, /^0x[0-9a-f]{64}$/);
  assert.equal(a, b);
  // changing one field changes the digest
  const c = dealDigest(domain, { ...deal, priceUsdg: 351_470_000n });
  assert.notEqual(a, c);
  // changing the domain (verifyingContract) changes the digest
  const d2 = buildDomain({ chainId: 4663, verifyingContract: "0x9999999999999999999999999999999999999999" });
  assert.notEqual(a, dealDigest(d2, deal));
});

test("validateDealShape mirrors contract checks", () => {
  const now = 1_800_000_000n;
  const base = {
    dealId: "0x" + "11".repeat(32),
    buyer: "0x2222222222222222222222222222222222222222",
    seller: "0x3333333333333333333333333333333333333333",
    stockToken: "0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9",
    rawAmount: 10n ** 18n,
    multiplier: 10n ** 18n,
    priceUsdg: 100_000_000n,
    usdgAmount: 100_000_000n,
    feeBpsEach: 15,
    deadline: now + 60n,
  };
  assert.deepEqual(validateDealShape({ deal: base, now }), []);
  assert.ok(validateDealShape({ deal: { ...base, usdgAmount: 100_000_002n }, now }).includes("AmountMismatch"));
  assert.ok(validateDealShape({ deal: { ...base, deadline: now + 1000n }, now }).includes("DeadlineTooFar"));
  assert.ok(validateDealShape({ deal: { ...base, deadline: now - 1n }, now }).includes("Expired"));
  assert.ok(validateDealShape({ deal: { ...base, feeBpsEach: 51 }, now }).includes("FeeTooHigh"));
  assert.ok(validateDealShape({ deal: { ...base, usdgAmount: MAX_DEAL_USDG + 1n, rawAmount: 0n }, now }).includes("OverCap"));
});
