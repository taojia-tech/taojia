// Type surface for @taojia/engine (packages/engine/src/index.mjs).
// The engine ships plain ESM with no declaration file; tsconfig `paths` maps the
// package here so `tsc --noEmit` is deterministic. Runtime uses the real .mjs.
// Keep in sync with packages/engine/src/index.mjs.

export interface EngineLimits {
  maxOffers: number;
  offersPerSide: number;
  turnTimeoutSeconds: number;
  sessionTimeoutSeconds: number;
  anchorPct: number;
  freshSeconds: number;
  messageMaxChars: number;
  minFillPctDefault: number;
  concessionNumerator: number;
  concessionDenominator: number;
}

export declare const LIMITS: EngineLimits;
export declare const ACTIONS: Set<string>;

export declare function toMicro(value: unknown): bigint | null;
export declare function fromMicro(micro: bigint): string;
export declare function sanitizeMessage(message: unknown): string;

export type OfferAction = "offer" | "accept" | "walk_away";

export interface ParsedOffer {
  action: OfferAction;
  message: string;
  priceMicro?: bigint;
}

export type ParseOfferResult = { ok: true; offer: ParsedOffer } | { ok: false; code: string };

export declare function parseOffer(raw: unknown): ParseOfferResult;

export type NegotiationSide = "buyer" | "seller";

export interface ValidateCtx {
  side: NegotiationSide;
  reserveMicro: bigint;
  lastOwnMicro?: bigint | null;
  lastOppMicro?: bigint | null;
  refMicro?: bigint | null;
  refAgeSec?: number;
}

export type ValidateResult =
  | { ok: true; offer: ParsedOffer; code: string; priceMicro?: bigint }
  | { ok: false; code: string };

export declare function validateOffer(ctx: ValidateCtx, rawOffer: unknown): ValidateResult;

export interface ConcessionInput {
  side: NegotiationSide;
  ownLastMicro: bigint;
  oppLastMicro: bigint;
  reserveMicro: bigint;
}

export declare function concessionCurve(input: ConcessionInput): bigint;

export declare function solvePrice(input: { buyerMicro: bigint; sellerMicro: bigint }): bigint | null;

export interface MatchMandate {
  id: string;
  owner?: string;
  side: NegotiationSide;
  ticker: string;
  qtyRaw: bigint;
  reserveMicro: bigint;
  minFillPct?: number;
  createdAt?: number;
}

export interface Match {
  ticker: string;
  buyerId: string;
  sellerId: string;
  fillRaw: bigint;
  priceOverlap: bigint;
  oldest: number;
}

export declare function matchQueue(mandates: MatchMandate[]): Match[];

export interface SessionCtx {
  offersCount: number;
  sideCounts: { buyer: number; seller: number };
  startedAt: number;
  now: number;
  lastTurnAt?: number;
}

export type SessionStatus = { ended: true; reason: string } | { ended: false; remainingOffers: number };

export declare function sessionStatus(ctx: SessionCtx): SessionStatus;

export interface PromptHistoryItem {
  side: string;
  action: string;
  priceMicro?: bigint;
  message: string;
}

export interface PromptCtx {
  side: string;
  ticker: string;
  refMicro?: bigint | null;
  refAgeSec?: number;
  /** The agent's own target price (public to that agent; never the reserve). */
  targetMicro?: bigint | null;
  history?: PromptHistoryItem[];
  turn: number;
  remainingOffers: number;
  style?: string;
}

export declare function buildPrompt(ctx: PromptCtx): { system: string; user: string };
