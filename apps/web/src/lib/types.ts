// Shared types for the Taojia web app. These mirror the Worker API (Plan section 8 "Rute API")
// and the on-chain Deal struct (Plan section 4). All big integers cross the wire as decimal strings.

export type Side = "buyer" | "seller";

export type Hex = `0x${string}`;

/* ------------------------------------------------------------------ */
/* Tickers / reference price (GET /tokens)                             */
/* ------------------------------------------------------------------ */

export type PriceSource = "chainlink" | "robinhoodApi" | "mock" | "unavailable";

export interface TokenStatus {
  ticker: string;
  address: Hex;
  /** Chainlink feed address, null for API-priced tokens. */
  feed: Hex | null;
  /** USDG per 1 base share, 6 decimals, as a decimal string. Null when unavailable. */
  priceUsdg: string | null;
  /** True when the house desk is on and quotes this ticker. */
  houseAgent?: boolean;
  /** Age of the reference data in seconds. Null when unavailable. */
  priceAgeSeconds: number | null;
  priceSource: PriceSource;
  /** tokenPaused() on the Stock Token. */
  tokenPaused: boolean;
  /** newUIMultiplier() != uiMultiplier() (pending corporate action). */
  multiplierChanged: boolean;
  /** Trading halted (ANT via Robinhood API isTradingHalt, or feed/oracle pause). */
  halted: boolean;
  /** uiMultiplier() as a decimal string (18 decimals). Null when unread. */
  multiplier: string | null;
  /** ISO timestamp the row was read. */
  updatedAt: string | null;
}

export type PriceRange = "24h" | "7d" | "30d";

export interface Candle {
  /** Bucket start, unix seconds. */
  t: number;
  o: string;
  h: string;
  l: string;
  c: string;
}

export interface PriceHistory {
  ticker: string;
  range: PriceRange;
  source: string;
  bucketSeconds: number;
  candles: Candle[];
}

export interface TokensResponse {
  tokens: TokenStatus[];
  /** ISO timestamp the snapshot was produced. */
  asOf: string | null;
  /** True when the chain RPC did not respond for this snapshot. */
  chainUnavailable?: boolean;
}

/* ------------------------------------------------------------------ */
/* Mandates                                                            */
/* ------------------------------------------------------------------ */

export type MandateStatus = "open" | "negotiating" | "filled" | "cancelled" | "expired";

export interface Mandate {
  id: string;
  owner: string;
  ticker: string;
  side: Side;
  /** Raw token units (18 decimals), decimal string. */
  qtyRaw: string;
  /** uiMultiplier() at mandate creation (18 decimals), when known. */
  multiplier: string | null;
  /** Minimum fill percentage (0-100). */
  minFillPct: number;
  /** USDG per base share (6 decimals), decimal string. Optional user target. */
  targetPrice: string | null;
  expiresAt: string | null;
  /** Negotiation style; only premium accounts may customize. */
  style: string | null;
  status: MandateStatus;
  createdAt: string;
  /** Active negotiation id, when one is running. */
  negotiationId: string | null;
  /** True when the counterparty is the in-house agent. */
  counterpartyIsHouse?: boolean;
}

export interface CreateMandateInput {
  ticker: string;
  side: Side;
  /** Raw token units (18 decimals), decimal string. */
  qtyRaw: string;
  /** Base shares as entered by the user, decimal string (kept for the API's own conversion checks). */
  qtyShares: string;
  /** USDG per base share (6 decimals), decimal string. */
  targetPrice: string;
  /** Secret reserve, USDG per base share (6 decimals), decimal string. Encrypted at rest by the Worker. */
  reserve: string;
  /** ISO timestamp. */
  expiresAt: string;
  minFillPct: number;
  style?: string;
}

/* ------------------------------------------------------------------ */
/* Negotiations                                                        */
/* ------------------------------------------------------------------ */

export type OfferAction = "offer" | "accept" | "walk_away";

export interface NegotiationOffer {
  turn: number;
  side: Side;
  action: OfferAction;
  /** USDG per base share (6 decimals), decimal string. Null when not applicable. */
  price: string | null;
  /** Sanitized plain text. NEVER rendered as HTML. */
  message: string;
  valid: boolean;
  /** Validator rejection reason code, when invalid. */
  reason: string | null;
  at: string;
  /** Who produced the offer. */
  agent: "user" | "house";
}

export type NegotiationStatus =
  | "running"
  | "awaiting_signatures"
  | "ready_to_settle"
  | "settled"
  | "failed"
  | "cancelled"
  | "no_deal";

export interface Negotiation {
  id: string;
  ticker: string;
  buyer: string;
  seller: string;
  buyerIsHouse: boolean;
  sellerIsHouse: boolean;
  status: NegotiationStatus;
  offers: NegotiationOffer[];
  /** Last valid offer price, USDG per base share (6 decimals). */
  lastPrice: string | null;
  /** Current turn number. */
  turn: number;
  /** Whose turn it is. Null when ended. */
  turnSide: Side | null;
  /** Offers left before the session cap. */
  offersRemaining: number;
  /** Reference price at negotiation time, USDG per base share (6 decimals). */
  referencePrice: string | null;
  referenceAgeSeconds: number | null;
  startedAt: string;
  endsAt: string;
  /** Deal id once the negotiation reaches awaiting_signatures. */
  dealId: string | null;
}

/* ------------------------------------------------------------------ */
/* Deal package (GET /deals/:id, negotiation sign flow)                */
/* ------------------------------------------------------------------ */

/** On-chain Deal struct with numeric fields as decimal strings. */
export interface RawDeal {
  dealId: Hex;
  buyer: Hex;
  seller: Hex;
  stockToken: Hex;
  /** 18 decimals. */
  rawAmount: string;
  /** 18 decimals. */
  multiplier: string;
  /** USDG per base share, 6 decimals. */
  priceUsdg: string;
  /** Total USDG, 6 decimals. */
  usdgAmount: string;
  feeBpsEach: number;
  /** Unix seconds. */
  deadline: number;
}

export interface AuthorizationSig {
  validAfter: string;
  validBefore: string;
  nonce: Hex;
  v: number;
  r: Hex;
  s: Hex;
}

export interface PermitSig {
  deadline: string;
  v: number;
  r: Hex;
  s: Hex;
}

export interface ReferencePrice {
  ticker: string;
  /** USDG per base share, 6 decimals. */
  priceUsdg: string;
  ageSeconds: number;
  source: PriceSource;
  capturedAt: string;
}

export type DealPackageStatus = "awaiting_signatures" | "ready" | "settled" | "cancelled" | "expired";

export interface DealPackage {
  dealId: Hex;
  negotiationId: string | null;
  chainId: number;
  /** TaojiaSettlement proxy address. */
  settlement: Hex;
  deal: RawDeal;
  /** Human label for the stock token. */
  ticker: string;
  /** Seller receiveWithAuthorization/allowance state. */
  permitRequired: boolean;
  /** Whether the buyer's USDG authorization is still needed. */
  authRequired: boolean;
  reference: ReferencePrice | null;
  status: DealPackageStatus;
  buyerSig: Hex | null;
  sellerSig: Hex | null;
  /** Buyer EIP-3009 authorization, present once signed. */
  auth: AuthorizationSig | null;
  /** Seller EIP-2612 permit, present once signed (or empty when not required). */
  permit: PermitSig | null;
  txHash: Hex | null;
  createdAt: string;
}

/** Body of POST /negotiations/:id/sign. */
export interface SignDealBody {
  role: Side;
  dealSig: Hex;
  /** Present for the buyer. */
  auth?: AuthorizationSig;
  /** Present for the seller. */
  permit?: PermitSig;
}

export interface SignResult {
  role: Side;
  dealId: Hex;
  status: "awaiting_signatures" | "awaiting_settlement";
  missing: { buyer: boolean; seller: boolean };
}

/* ------------------------------------------------------------------ */
/* History (GET /history)                                              */
/* ------------------------------------------------------------------ */

export interface HistoryDeal {
  dealId: Hex;
  ticker: string;
  buyer: string;
  seller: string;
  buyerIsHouse: boolean;
  sellerIsHouse: boolean;
  token: Hex;
  rawAmount: string;
  usdgAmount: string;
  feeTotal: string | null;
  txHash: Hex | null;
  block: number | null;
  settledAt: string | number | null;
}

/* ------------------------------------------------------------------ */
/* House agent (GET /house)                                            */
/* ------------------------------------------------------------------ */

export interface HouseInventoryRow {
  ticker: string;
  /** USD notional held. */
  inventoryUsd: number;
  /** Number of base shares held, decimal string. */
  shares: string;
}

export interface HouseState {
  enabled: boolean;
  inventory: HouseInventoryRow[];
  /** Realized + unrealized PnL in USD. */
  pnlUsd: number;
  pnlTodayUsd: number;
  parameters: {
    tickers: string[];
    quoteSpreadPct: number;
    reserveSpreadPct: number;
    maxInventoryUsdPerTicker: number;
    maxDealUsd: number;
    dailyStopLossUsd: number;
    usesLlm: boolean;
  };
  halted: boolean;
  haltReason: string | null;
  updatedAt: string | null;
}

/* ------------------------------------------------------------------ */
/* Auth / session                                                      */
/* ------------------------------------------------------------------ */

export type Tier = "free" | "premium";

export interface Session {
  address: string;
  tier: Tier;
  tierExpiresAt?: string | null;
  /** False on an open demo deployment: hide the attestation and region panels. */
  attestationRequired?: boolean;
  attestedNonUs: boolean;
  attestedAt: string | null;
  country?: string | null;
  blocked?: boolean;
  activeMandates: number;
  activeMandateLimit: number;
}

export interface TierInfo {
  chainId: number;
  currency: "USDG";
  priceUsdg: string;
  amount: string;
  periodDays: number;
  freeActiveMandates: number;
  premiumActiveMandates: number;
  treasury: Hex;
  paymentMethod: string;
}

export interface NonceResponse {
  nonce: string;
}

/* ------------------------------------------------------------------ */
/* API errors                                                          */
/* ------------------------------------------------------------------ */

export interface ApiErrorBody {
  error?: string;
  code?: string;
  detail?: string;
}
