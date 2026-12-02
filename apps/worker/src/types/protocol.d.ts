// Type surface for @taojia/protocol (packages/protocol/src/*.mjs).
// See src/types/engine.d.ts for why this shim exists.

export declare const DEAL_TYPEHASH_STRING: string;
export declare const DEAL_TYPEHASH: `0x${string}`;
export declare const DOMAIN_NAME: string;
export declare const DOMAIN_VERSION: string;
export declare const MAX_FEE_BPS: number;
export declare const MAX_DEAL_USDG: bigint;
export declare const DEADLINE_SECONDS: number;
export declare const WAD: bigint;
export declare const USDG_SCALE: bigint;

export declare const DEAL_TYPES: {
  Deal: ReadonlyArray<{ name: string; type: string }>;
};

export interface DealDomain {
  name: string;
  version: string;
  chainId: number;
  verifyingContract: `0x${string}`;
}

export declare function buildDomain(input: {
  chainId?: number;
  verifyingContract: `0x${string}`;
}): DealDomain;

export interface DealStruct {
  dealId: `0x${string}`;
  buyer: `0x${string}`;
  seller: `0x${string}`;
  stockToken: `0x${string}`;
  rawAmount: bigint;
  multiplier: bigint;
  priceUsdg: bigint;
  usdgAmount: bigint;
  feeBpsEach: number;
  deadline: bigint;
}

export declare function computeUsdgAmount(input: {
  rawAmount: bigint;
  multiplier: bigint;
  priceUsdg: bigint;
}): bigint;

export declare function feeAmount(input: { usdgAmount: bigint; feeBps: number }): bigint;

export declare function dealDigest(domain: DealDomain, deal: DealStruct): `0x${string}`;

export declare function validateDealShape(input: {
  deal: DealStruct;
  now: bigint;
  domainChainId?: number;
  verifyingContract?: string;
}): string[];

export declare const TAOJIA_SETTLEMENT_ABI: readonly unknown[];
export declare const ERC8056_ABI: readonly unknown[];
export declare const USDG_ABI: readonly unknown[];
export declare const AGGREGATOR_V3_ABI: readonly unknown[];
