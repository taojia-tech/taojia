// Pure price + token-guard logic (Plan section 9 "Kondisi hentikan semuanya").
// No network, no clock: `now` is always an argument, so this is unit-testable.
import { FEED_DECIMALS, MICRO, PRICE_MAX_AGE_SECONDS, WAD } from "../config";

export { PRICE_MAX_AGE_SECONDS };

export interface RefPriceInput {
  answer: bigint;
  feedDecimals?: number;
  uiMultiplier: bigint;
}

/**
 * USDG per raw (base) share, 6dp, from a Chainlink answer.
 * price = answer / 10^decimals / (uiMultiplier / 1e18)
 * chain.json uiMultiplierScale is 1e18 (verified, evidence/onchain/item-02).
 */
export function computeRefPriceMicro(input: RefPriceInput): bigint | null {
  const feedDecimals = input.feedDecimals ?? FEED_DECIMALS;
  if (input.uiMultiplier <= 0n) return null;
  if (input.answer <= 0n) return null;
  const numerator = input.answer * WAD * MICRO;
  const denominator = 10n ** BigInt(feedDecimals) * input.uiMultiplier;
  if (denominator === 0n) return null;
  const micro = numerator / denominator;
  return micro > 0n ? micro : null;
}

export function priceAgeSeconds(updatedAt: number, now: number): number {
  return Math.max(0, now - updatedAt);
}

export function isStale(updatedAt: number, now: number, maxAgeSeconds = PRICE_MAX_AGE_SECONDS): boolean {
  return priceAgeSeconds(updatedAt, now) > maxAgeSeconds;
}

export interface AvailabilityInput {
  /** A reference price exists at all. */
  hasPrice: boolean;
  /** Token `tokenPaused()` getter. */
  tokenPaused?: boolean;
  /** Token `oraclePaused()` getter (verified getter, Plan item 18). */
  oraclePaused?: boolean;
  /** `newUIMultiplier() != uiMultiplier()` (a change is pending). */
  multiplierPending?: boolean;
  /** Last price update (unix seconds). */
  updatedAt?: number;
  now: number;
  maxAgeSeconds?: number;
  /** Beacon implementation changed from the pinned value -> halt everything. */
  beaconChanged?: boolean;
}

export interface Availability {
  halted: boolean;
  reasons: string[];
}

export function evaluateAvailability(input: AvailabilityInput): Availability {
  const reasons: string[] = [];
  if (input.beaconChanged) reasons.push("BeaconImplementationChanged");
  if (input.tokenPaused) reasons.push("TokenPaused");
  if (input.oraclePaused) reasons.push("OraclePaused");
  if (input.multiplierPending) reasons.push("MultiplierPending");
  if (!input.hasPrice) reasons.push("PriceUnavailable");
  else if (input.updatedAt !== undefined && isStale(input.updatedAt, input.now, input.maxAgeSeconds)) {
    reasons.push("StalePrice");
  }
  return { halted: reasons.length > 0, reasons };
}

/** Midpoint of an ANT-style bid/ask, in 6dp micro units. */
export function midPriceMicro(bid: number | string, ask: number | string): bigint | null {
  const b = toMicroNumber(bid);
  const a = toMicroNumber(ask);
  if (b === null || a === null) return null;
  if (b <= 0 || a <= 0) return null;
  const lo = a < b ? a : b;
  const hi = a < b ? b : a;
  return (lo + hi) / 2n;
}

/** A market quote older than this, or wider than this, is ignored in favour of the oracle. */
export const QUOTE_MAX_AGE_SECONDS = 300;
const QUOTE_MAX_SPREAD_BPS = 200n;
/** Quote and oracle further apart than this: one of them is wrong, so stop the ticker. */
export const MAX_DIVERGENCE_BPS = 300n;

export interface MarketQuote {
  bid?: string | number;
  ask?: string | number;
  isTradingHalt?: boolean;
  generatedAt?: string;
}

export interface OracleRow {
  ref_price: string | null;
  source: string | null;
  updated_at: number | null;
  age_sec: number | null;
  halted: number;
  halt_reason: string | null;
}

/**
 * Price a stock from the live quote (USD per underlying share, the same unit as the
 * oracle-derived reference), keeping every oracle halt. Without a usable quote the
 * oracle row is returned unchanged.
 */
export function applyMarketQuote<T extends OracleRow>(row: T, quote: MarketQuote, now: number): T {
  const halt = (reason: string): T => ({
    ...row,
    halted: 1,
    halt_reason: row.halt_reason ? `${row.halt_reason},${reason}` : reason,
  });
  if (quote.isTradingHalt === true) return halt("TradingHalt");
  if (!row.ref_price || quote.bid === undefined || quote.ask === undefined) return row;

  const mid = midPriceMicro(quote.bid, quote.ask);
  const bid = toMicroNumber(quote.bid);
  const ask = toMicroNumber(quote.ask);
  const at = Math.floor(Date.parse(quote.generatedAt ?? "") / 1000);
  if (mid === null || bid === null || ask === null || !Number.isFinite(at)) return row;
  if (isStale(at, now, QUOTE_MAX_AGE_SECONDS)) return row;
  const spread = ask > bid ? ask - bid : bid - ask;
  if (spread * 10_000n > mid * QUOTE_MAX_SPREAD_BPS) return row;

  const oracle = BigInt(row.ref_price);
  const gap = mid > oracle ? mid - oracle : oracle - mid;
  if (gap * 10_000n > oracle * MAX_DIVERGENCE_BPS) return halt("PriceDivergence");
  return { ...row, ref_price: mid.toString(), source: "robinhoodApi", updated_at: at, age_sec: priceAgeSeconds(at, now) };
}

/** Parse a JS number/string USD price into 6dp micro units (floor). */
export function toMicroNumber(value: number | string): bigint | null {
  const text = typeof value === "number" ? value.toString() : value;
  if (!/^\d+(\.\d+)?$/.test(text)) return null;
  const [whole, frac = ""] = text.split(".");
  const padded = (frac + "000000").slice(0, 6);
  try {
    return BigInt(whole!) * MICRO + BigInt(padded);
  } catch {
    return null;
  }
}

/** 6dp micro units -> trimmed decimal string. */
export function fromMicro(micro: bigint): string {
  const whole = micro / MICRO;
  const frac = (micro % MICRO).toString().padStart(6, "0").replace(/0+$/, "");
  return frac.length ? `${whole}.${frac}` : whole.toString();
}

/**
 * 24/5 market guard for the house agent (Chainlink category "High risk", 24/5).
 * Closed from Friday 21:00 UTC through Sunday 22:00 UTC (approx US equity week).
 * The owner should confirm exchange calendars before beta; this is a coarse guard.
 */
export function isMarketOpen(now: number): boolean {
  const date = new Date(now * 1000);
  const day = date.getUTCDay();
  const hour = date.getUTCHours();
  if (day === 6) return false; // Saturday
  if (day === 0) return hour >= 22; // Sunday reopens late
  if (day === 5) return hour < 21; // Friday close
  return true;
}
