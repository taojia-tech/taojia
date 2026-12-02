// @taojia/protocol - shared constants, EIP-712 Deal hashing, and usdgAmount math.
// Pure: no network, no clock. Time and prices are arguments.
import { hashTypedData, keccak256, toBytes } from "viem";

/** Must match TaojiaSettlement.sol exactly (Plan section 4). */
export const DEAL_TYPEHASH_STRING =
  "Deal(bytes32 dealId,address buyer,address seller,address stockToken,uint256 rawAmount,uint256 multiplier,uint256 priceUsdg,uint256 usdgAmount,uint16 feeBpsEach,uint64 deadline)";

export const DEAL_TYPEHASH = keccak256(toBytes(DEAL_TYPEHASH_STRING));

export const DOMAIN_NAME = "TaojiaSettlement";
export const DOMAIN_VERSION = "1";

export const MAX_FEE_BPS = 50; // 0.50% per side, initial implementation cap
export const MAX_DEAL_USDG = 1_000_000_000n; // 1,000 USDG (6 decimals), beta cap
export const DEADLINE_SECONDS = 900; // 15 minutes
export const WAD = 10n ** 18n;
export const USDG_SCALE = 10n ** 6n;

export const DEAL_TYPES = {
  Deal: [
    { name: "dealId", type: "bytes32" },
    { name: "buyer", type: "address" },
    { name: "seller", type: "address" },
    { name: "stockToken", type: "address" },
    { name: "rawAmount", type: "uint256" },
    { name: "multiplier", type: "uint256" },
    { name: "priceUsdg", type: "uint256" },
    { name: "usdgAmount", type: "uint256" },
    { name: "feeBpsEach", type: "uint16" },
    { name: "deadline", type: "uint64" },
  ],
};

/** EIP-712 domain for the settlement contract (verifyingContract = proxy address). */
export function buildDomain({ chainId = 4663, verifyingContract }) {
  return {
    name: DOMAIN_NAME,
    version: DOMAIN_VERSION,
    chainId,
    verifyingContract,
  };
}

/**
 * Settlement amount in USDG base units (6 decimals).
 * usdgAmount = rawAmount * multiplier * priceUsdg / 1e36, floor.
 * Raw and multiplier are 18-decimal; priceUsdg is USDG per base share (6 decimals).
 */
export function computeUsdgAmount({ rawAmount, multiplier, priceUsdg }) {
  const raw = BigInt(rawAmount);
  const mult = BigInt(multiplier);
  const price = BigInt(priceUsdg);
  return (raw * mult * price) / (WAD * WAD);
}

/** Per-side fee in USDG base units, floor. */
export function feeAmount({ usdgAmount, feeBps }) {
  return (BigInt(usdgAmount) * BigInt(feeBps)) / 10_000n;
}

/** EIP-712 digest of a Deal for the given domain. */
export function dealDigest(domain, deal) {
  return hashTypedData({
    domain,
    types: DEAL_TYPES,
    primaryType: "Deal",
    message: deal,
  });
}

/**
 * Structural + economic pre-checks mirroring the contract's settle() order.
 * Returns a list of violation codes; empty means the deal looks settleable.
 */
export function validateDealShape({ deal, now, domainChainId = 4663, verifyingContract }) {
  const v = [];
  if (deal.buyer === deal.seller) v.push("SameParty");
  if (deal.rawAmount <= 0n) v.push("ZeroAmount");
  if (deal.multiplier <= 0n) v.push("ZeroMultiplier");
  if (BigInt(deal.deadline) < BigInt(now)) v.push("Expired");
  if (BigInt(deal.deadline) > BigInt(now) + BigInt(DEADLINE_SECONDS)) v.push("DeadlineTooFar");
  const expected = computeUsdgAmount(deal);
  const diff = expected > deal.usdgAmount ? expected - deal.usdgAmount : deal.usdgAmount - expected;
  if (diff > 1n) v.push("AmountMismatch");
  if (deal.usdgAmount > MAX_DEAL_USDG) v.push("OverCap");
  if (deal.feeBpsEach > MAX_FEE_BPS) v.push("FeeTooHigh");
  void domainChainId;
  void verifyingContract;
  return v;
}
