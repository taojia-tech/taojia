// Client-side Deal reconstruction and signature helpers.
// Everything here is pure except the optional wallet callbacks, and re-derives amounts from the
// struct that is about to be signed. A server cannot make the UI sign a different amount.
import { bytesToHex, parseSignature } from "viem";
import type { Hex, TypedData, TypedDataDomain } from "viem";
import {
  DEAL_TYPES,
  WAD,
  buildDomain,
  computeUsdgAmount,
  feeAmount,
  validateDealShape,
} from "@taojia/protocol";
import { CHAIN_ID } from "./chain";
import type { AuthorizationSig, PermitSig, RawDeal } from "./types";

export const ZERO32 = "0x0000000000000000000000000000000000000000000000000000000000000000" as const;

/** The Deal typed-data message with numeric fields as bigint (what the wallet signs).
 *  A type alias (not an interface) so it stays assignable to viem's index-signature message type. */
export type DealMessage = {
  dealId: Hex;
  buyer: Hex;
  seller: Hex;
  stockToken: Hex;
  rawAmount: bigint;
  multiplier: bigint;
  priceUsdg: bigint;
  usdgAmount: bigint;
  feeBpsEach: number;
  deadline: bigint;
};

export function toDealMessage(raw: RawDeal): DealMessage {
  return {
    dealId: raw.dealId,
    buyer: raw.buyer,
    seller: raw.seller,
    stockToken: raw.stockToken,
    rawAmount: BigInt(raw.rawAmount),
    multiplier: BigInt(raw.multiplier),
    priceUsdg: BigInt(raw.priceUsdg),
    usdgAmount: BigInt(raw.usdgAmount),
    feeBpsEach: Number(raw.feeBpsEach),
    deadline: BigInt(raw.deadline),
  };
}

/** EIP-712 domain for TaojiaSettlement, built from the protocol constant. */
export function dealDomain(settlement: Hex, chainId: number = CHAIN_ID): TypedDataDomain {
  return buildDomain({ chainId, verifyingContract: settlement }) as TypedDataDomain;
}

/** The protocol DEAL_TYPES, cast to viem's TypedData (the .mjs package ships no `as const`). */
export const DEAL_TYPES_TYPED = DEAL_TYPES as unknown as TypedData;

/** EIP-3009 receiveWithAuthorization (USDG) typed data. Canonical field order. */
export const RECEIVE_WITH_AUTHORIZATION_TYPES = {
  ReceiveWithAuthorization: [
    { name: "from", type: "address" },
    { name: "to", type: "address" },
    { name: "value", type: "uint256" },
    { name: "validAfter", type: "uint256" },
    { name: "validBefore", type: "uint256" },
    { name: "nonce", type: "bytes32" },
  ],
} as const satisfies TypedData;

/** EIP-2612 permit (Stock Token) typed data. */
export const PERMIT_TYPES = {
  Permit: [
    { name: "owner", type: "address" },
    { name: "spender", type: "address" },
    { name: "value", type: "uint256" },
    { name: "nonce", type: "uint256" },
    { name: "deadline", type: "uint256" },
  ],
} as const satisfies TypedData;

export interface DealCheck {
  deal: DealMessage;
  /** usdgAmount recomputed from rawAmount * multiplier * priceUsdg. */
  expectedUsdg: bigint;
  amountMatches: boolean;
  /** Base shares, 18 decimals. */
  baseShares: bigint;
  buyerFee: bigint;
  sellerFee: bigint;
  /** Buyer authorizes usdgAmount + buyerFee. */
  buyerTotal: bigint;
  /** Seller receives usdgAmount - sellerFee. */
  sellerProceeds: bigint;
  /** Violation codes from validateDealShape plus local checks. */
  violations: string[];
  ok: boolean;
}

/**
 * Recompute the Deal the way the contract will, then compare against the server package.
 * This is the money guard: the UI refuses to sign when the numbers disagree.
 */
export function checkDeal(raw: RawDeal, options: { now: number; settlement: Hex; chainId?: number }): DealCheck {
  const deal = toDealMessage(raw);
  const expectedUsdg = computeUsdgAmount({
    rawAmount: deal.rawAmount,
    multiplier: deal.multiplier,
    priceUsdg: deal.priceUsdg,
  });
  const diff = expectedUsdg > deal.usdgAmount ? expectedUsdg - deal.usdgAmount : deal.usdgAmount - expectedUsdg;
  const amountMatches = diff <= 1n;

  const baseShares = (deal.rawAmount * deal.multiplier) / WAD;
  const buyerFee = feeAmount({ usdgAmount: deal.usdgAmount, feeBps: deal.feeBpsEach });
  const sellerFee = buyerFee;
  const buyerTotal = deal.usdgAmount + buyerFee;
  const sellerProceeds = deal.usdgAmount - sellerFee;

  const violations = validateDealShape({
    deal: {
      buyer: deal.buyer,
      seller: deal.seller,
      rawAmount: deal.rawAmount,
      multiplier: deal.multiplier,
      priceUsdg: deal.priceUsdg,
      deadline: deal.deadline,
      usdgAmount: deal.usdgAmount,
      feeBpsEach: deal.feeBpsEach,
    },
    now: options.now,
    domainChainId: options.chainId ?? CHAIN_ID,
    verifyingContract: options.settlement,
  });
  if (!amountMatches) violations.push("AmountMismatch");

  return {
    deal,
    expectedUsdg,
    amountMatches,
    baseShares,
    buyerFee,
    sellerFee,
    buyerTotal,
    sellerProceeds,
    violations,
    ok: violations.length === 0,
  };
}

/** Split a 65-byte signature into v/r/s for the contract tuples. */
export function splitSig(signature: Hex): { v: number; r: Hex; s: Hex } {
  const parsed = parseSignature(signature);
  const v = parsed.v !== undefined ? Number(parsed.v) : (parsed.yParity ?? 0) + 27;
  return { v, r: parsed.r, s: parsed.s };
}

/** A permit tuple that tells the contract to skip the permit path (allowance is already enough). */
export function emptyPermit(): PermitSig {
  return { deadline: "0", v: 0, r: ZERO32, s: ZERO32 };
}

/** Random 32-byte nonce for the buyer's EIP-3009 authorization. */
export function randomNonce(): Hex {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return bytesToHex(bytes);
}

/** The 60-second guard from Plan section 10: never sign/settle with almost no time left. */
export function hasSafeDeadline(deadlineUnix: number, nowSeconds: number, minSeconds = 60): boolean {
  return deadlineUnix - nowSeconds >= minSeconds;
}

/** Human violation messages, for the approval page. */
export const VIOLATION_LABELS: Record<string, string> = {
  AmountMismatch: "The server amount does not match the amount recomputed in your browser.",
  SameParty: "Buyer and seller cannot be the same address.",
  ZeroAmount: "The token amount is zero.",
  ZeroMultiplier: "The token multiplier is zero.",
  Expired: "The deadline has passed.",
  DeadlineTooFar: "The deadline is more than 15 minutes ahead.",
  OverCap: "The deal is above the 1,000 USDG beta cap.",
  FeeTooHigh: "The fee per side is above the contract limit.",
};
