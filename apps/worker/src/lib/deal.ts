// Deal construction and EIP-712 packaging (Plan section 4 / 8).
// Pure math comes from @taojia/protocol (computeUsdgAmount, feeAmount, validateDealShape);
// this module only wires config + DB rows into a signable struct.
import { encodePacked, keccak256 } from "viem";
import {
  DEADLINE_SECONDS,
  buildDomain,
  computeUsdgAmount,
  dealDigest,
  feeAmount,
  validateDealShape,
  type DealDomain,
  type DealStruct,
} from "@taojia/protocol";
import { FEE_BPS_EACH } from "../config";
import type { Address } from "../env";
import { randomHex } from "./bytes";

export interface DealParties {
  buyer: Address;
  seller: Address;
  stockToken: Address;
  rawAmount: bigint;
  multiplier: bigint;
  priceUsdg: bigint;
  ticker: string;
}

export interface BuiltDeal {
  deal: DealStruct;
  domain: DealDomain;
  digest: `0x${string}`;
  usdgAmount: bigint;
  feeEach: bigint;
  feeTotal: bigint;
  deadline: bigint;
  violations: string[];
}

/** Unguessable bytes32 deal id (Brief decision 17): the deal contents salted with 32 random bytes. */
export function computeDealId(parts: Omit<DealParties, "ticker"> & { usdgAmount: bigint; deadline: bigint }): `0x${string}` {
  return keccak256(
    encodePacked(
      ["bytes32", "address", "address", "address", "uint256", "uint256", "uint256", "uint256", "uint64"],
      [
        `0x${randomHex(32)}`,
        parts.buyer,
        parts.seller,
        parts.stockToken,
        parts.rawAmount,
        parts.multiplier,
        parts.priceUsdg,
        parts.usdgAmount,
        parts.deadline,
      ],
    ),
  );
}

export function buildDeal(parts: DealParties, now: bigint, chainId: number, verifyingContract: Address): BuiltDeal {
  const deadline = now + BigInt(DEADLINE_SECONDS);
  const usdgAmount = computeUsdgAmount({
    rawAmount: parts.rawAmount,
    multiplier: parts.multiplier,
    priceUsdg: parts.priceUsdg,
  });
  const feeEach = feeAmount({ usdgAmount, feeBps: FEE_BPS_EACH });
  const feeTotal = feeEach * 2n;
  const deal: DealStruct = {
    dealId: computeDealId({ ...parts, usdgAmount, deadline }),
    buyer: parts.buyer,
    seller: parts.seller,
    stockToken: parts.stockToken,
    rawAmount: parts.rawAmount,
    multiplier: parts.multiplier,
    priceUsdg: parts.priceUsdg,
    usdgAmount,
    feeBpsEach: FEE_BPS_EACH,
    deadline,
  };
  const domain = buildDomain({ chainId, verifyingContract });
  const violations = validateDealShape({ deal, now, domainChainId: chainId, verifyingContract });
  return { deal, domain, digest: dealDigest(domain, deal), usdgAmount, feeEach, feeTotal, deadline, violations };
}

export interface SerializedDeal {
  dealId: `0x${string}`;
  buyer: Address;
  seller: Address;
  stockToken: Address;
  rawAmount: string;
  multiplier: string;
  priceUsdg: string;
  usdgAmount: string;
  feeBpsEach: number;
  deadline: string;
  ticker: string;
  pricePerShare: string;
  totalUsdg: string;
  feeEach: string;
  feeTotal: string;
}

export function serializeDeal(built: BuiltDeal, ticker: string): SerializedDeal {
  const { deal } = built;
  return {
    dealId: deal.dealId,
    buyer: deal.buyer,
    seller: deal.seller,
    stockToken: deal.stockToken,
    rawAmount: deal.rawAmount.toString(),
    multiplier: deal.multiplier.toString(),
    priceUsdg: deal.priceUsdg.toString(),
    usdgAmount: deal.usdgAmount.toString(),
    feeBpsEach: deal.feeBpsEach,
    deadline: deal.deadline.toString(),
    ticker,
    pricePerShare: microToDecimal(deal.priceUsdg),
    totalUsdg: microToDecimal(deal.usdgAmount),
    feeEach: microToDecimal(built.feeEach),
    feeTotal: microToDecimal(built.feeTotal),
  };
}

function microToDecimal(micro: bigint): string {
  const whole = micro / 1_000_000n;
  const frac = (micro % 1_000_000n).toString().padStart(6, "0").replace(/0+$/, "");
  return frac.length ? `${whole}.${frac}` : whole.toString();
}

export interface SettlePackage {
  chainId: number;
  settlement: Address;
  domain: DealDomain;
  primaryType: "Deal";
  message: {
    dealId: `0x${string}`;
    buyer: Address;
    seller: Address;
    stockToken: Address;
    rawAmount: string;
    multiplier: string;
    priceUsdg: string;
    usdgAmount: string;
    feeBpsEach: number;
    deadline: string;
  };
  signatures: { buyer: string | null; seller: string | null; house: string | null; houseSide: "buyer" | "seller" | null };
  payments: unknown | null;
  /** True when every non-house party has signed and a human can send settle(). */
  ready: boolean;
  missing: Array<"buyer" | "seller">;
}

export function buildSettlePackage(input: {
  serialized: SerializedDeal;
  domain: DealDomain;
  chainId: number;
  settlement: Address;
  buyerSig: string | null;
  sellerSig: string | null;
  houseSig: string | null;
  houseSide: "buyer" | "seller" | null;
  payments: unknown | null;
}): SettlePackage {
  const missing: Array<"buyer" | "seller"> = [];
  if (!input.buyerSig && !(input.houseSide === "buyer" && input.houseSig)) missing.push("buyer");
  if (!input.sellerSig && !(input.houseSide === "seller" && input.houseSig)) missing.push("seller");
  const buyerSigned = Boolean(input.buyerSig) || (input.houseSide === "buyer" && Boolean(input.houseSig));
  const sellerSigned = Boolean(input.sellerSig) || (input.houseSide === "seller" && Boolean(input.houseSig));
  return {
    chainId: input.chainId,
    settlement: input.settlement,
    domain: input.domain,
    primaryType: "Deal",
    message: {
      dealId: input.serialized.dealId,
      buyer: input.serialized.buyer,
      seller: input.serialized.seller,
      stockToken: input.serialized.stockToken,
      rawAmount: input.serialized.rawAmount,
      multiplier: input.serialized.multiplier,
      priceUsdg: input.serialized.priceUsdg,
      usdgAmount: input.serialized.usdgAmount,
      feeBpsEach: input.serialized.feeBpsEach,
      deadline: input.serialized.deadline,
    },
    signatures: { buyer: input.buyerSig, seller: input.sellerSig, house: input.houseSig, houseSide: input.houseSide },
    payments: input.payments,
    ready: buyerSigned && sellerSigned,
    missing,
  };
}
