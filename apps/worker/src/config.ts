// Typed view over the repo's single source of truth: config/chain.json and
// config/policy.json (Plan section 11 "non-secret configuration"). The Worker
// imports the JSON at build time; there is no runtime config fetch.
// Resolved per deployment profile: wrangler*.toml [alias] picks the chain file.
import chainJson from "@taojia/chain-config";
import policyJson from "../../../config/policy.json";
import type { Address } from "./env";

export type { Address };

export interface TokenEntry {
  ticker: string;
  address: Address;
  feed: Address | null;
  priceSource?: string;
  priceApi?: string;
}

interface ChainConfig {
  chain: {
    name: string;
    chainId: number;
    nativeCurrency: string;
    rpcUrl: string;
  };
  contracts: {
    usdg: { address: Address; decimals: number };
    permit2: { address: Address };
    multicall3: { address: Address };
  };
  stockToken: {
    decimals: number;
    beacon: Address;
    implementation: Address;
    uiMultiplierScale: string;
  };
  priceFeed: {
    decimals: number;
    heartbeatSeconds: number;
    tradingHours: string;
  };
  tokens: TokenEntry[];
  allowedTokenPolicy: string;
}

export interface Policy {
  settlement: {
    maxDealUsdg: string;
    feeBpsEach: number;
    maxFeeBps: number;
    deadlineSeconds: number;
    deadlineMaxSeconds: number;
  };
  negotiation: {
    maxOffers: number;
    offersPerSide: number;
    turnTimeoutSeconds: number;
    sessionTimeoutSeconds: number;
    anchorPct: number;
    anchorFreshSeconds: number;
    concessionFactorNumerator: number;
    concessionFactorDenominator: number;
    messageMaxChars: number;
    minFillPctDefault: number;
    schemaFailureLimit: number;
  };
  matching: Record<string, unknown>;
  house: {
    tickers: string[];
    quoteSpreadPct: number;
    reserveSpreadPct: number;
    maxInventoryUsdPerTicker: number;
    maxDealUsd: number;
    dailyStopLossUsd: number;
    usesLlm: boolean;
  };
  tiers: {
    free: { activeMandates: number; mandatesPerDay: number };
    premium: { activeMandates: number; mandatesPerDay: number; priceUsdg: number; periodDays: number };
  };
  geo: { blocked: string[]; requireNonUsPersonAttestation: boolean };
}

export const chain = chainJson as unknown as ChainConfig;
export const policy = policyJson as unknown as Policy;

export const TOKENS: readonly TokenEntry[] = chain.tokens;
export const TICKERS: readonly string[] = TOKENS.map((t) => t.ticker);

export const TOKEN_BY_TICKER: ReadonlyMap<string, TokenEntry> = new Map(
  TOKENS.map((t) => [t.ticker, t]),
);

export const TOKEN_BY_ADDRESS: ReadonlyMap<string, TokenEntry> = new Map(
  TOKENS.map((t) => [t.address.toLowerCase(), t]),
);

/** Whitelist by address, never by symbol (chain.json allowedTokenPolicy). */
export const ALLOWED_TOKEN_ADDRESSES: readonly string[] = TOKENS.map((t) =>
  t.address.toLowerCase(),
);

export const ALLOWED_TOKEN_ADDRESS_SET: ReadonlySet<string> = new Set(
  ALLOWED_TOKEN_ADDRESSES,
);

export const CHAIN_ID = chain.chain.chainId;
export const MULTICALL3: Address = chain.contracts.multicall3.address;
export const USDG: Address = chain.contracts.usdg.address;
export const USDG_DECIMALS = chain.contracts.usdg.decimals;
export const STOCK_TOKEN_BEACON: Address = chain.stockToken.beacon;
export const STOCK_TOKEN_IMPLEMENTATION: string = chain.stockToken.implementation.toLowerCase();

/**
 * Parse a decimal integer string that may use scientific notation (chain.json uses
 * "1e18" for uiMultiplierScale). Falls back to plain BigInt for digit-only strings.
 */
export function parseBigIntString(value: string): bigint {
  const trimmed = value.trim();
  const match = /^(\d+)(?:\.(\d+))?e\+?(\d+)$/i.exec(trimmed);
  if (!match) return BigInt(trimmed);
  const fraction = match[2] ?? "";
  const exponent = BigInt(match[3]!) - BigInt(fraction.length);
  return BigInt(`${match[1]}${fraction}`) * 10n ** exponent;
}

export const UI_MULTIPLIER_SCALE = parseBigIntString(chain.stockToken.uiMultiplierScale);
export const WAD = 10n ** 18n;
export const MICRO = 1_000_000n;

export const FEED_DECIMALS = chain.priceFeed.decimals;
export const FEED_HEARTBEAT_SECONDS = chain.priceFeed.heartbeatSeconds;
export const PRICE_MAX_AGE_SECONDS = 86_400;

export const POLICY = policy;
export const GEO_BLOCKED: readonly string[] = policy.geo.blocked;
export const HOUSE_TICKERS: readonly string[] = policy.house.tickers;

export const MAX_DEAL_USDG = BigInt(policy.settlement.maxDealUsdg);
export const FEE_BPS_EACH = policy.settlement.feeBpsEach;
export const DEADLINE_SECONDS = policy.settlement.deadlineSeconds;

export const TURN_TIMEOUT_SECONDS = policy.negotiation.turnTimeoutSeconds;
export const SESSION_TIMEOUT_SECONDS = policy.negotiation.sessionTimeoutSeconds;
export const MAX_OFFERS = policy.negotiation.maxOffers;
export const OFFERS_PER_SIDE = policy.negotiation.offersPerSide;
export const SCHEMA_FAILURE_LIMIT = policy.negotiation.schemaFailureLimit;

export const FREE_ACTIVE_MANDATES = policy.tiers.free.activeMandates;
export const PREMIUM_ACTIVE_MANDATES = policy.tiers.premium.activeMandates;

export function isHouseTicker(ticker: string): boolean {
  return HOUSE_TICKERS.includes(ticker);
}

export function tokenByTicker(ticker: string): TokenEntry | undefined {
  return TOKEN_BY_TICKER.get(ticker);
}

/** True when a ticker's ticker string exists in the config whitelist. */
export function isKnownTicker(ticker: string): boolean {
  return TOKEN_BY_TICKER.has(ticker);
}
