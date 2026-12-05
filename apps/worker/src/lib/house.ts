// House agent quoting rules (Plan section 9 "Agent rumah").
// Pure: no LLM, no network, no clock. The house uses the same code concession
// curve as the fallback path, so it never consumes Gemini quota.
import type { Policy } from "../config";
import { PRICE_MAX_AGE_SECONDS } from "./prices";

export type HouseSide = "buyer" | "seller";

export interface HouseQuoteInput {
  ticker: string;
  /** The side the house agent takes, i.e. the opposite of the human mandate. */
  houseSide: HouseSide;
  /** Reference price, 6dp USDG per raw share. */
  refMicro: bigint;
  /** Age of the reference price in seconds. */
  refAgeSec: number;
  /** Ticker-level halt (paused / pending multiplier / stale / beacon change). */
  halted?: boolean;
  tokenPaused?: boolean;
  multiplierPending?: boolean;
  /** 24/5 market guard (weekends/holidays the house stands down). */
  marketOpen?: boolean;
  /** Testnet only: mock inventory is not capped (brief: "testnet: tanpa batas"). */
  unlimitedInventory?: boolean;
  /** Existing house inventory for this ticker, USD. */
  inventoryUsd?: number;
  /** House realised + unrealised PnL for the UTC day, USD. */
  dailyPnlUsd?: number;
  /** Notional of the proposed deal in USD. */
  dealNotionalUsd: number;
}

export type HouseDecision =
  | { ok: true; houseSide: HouseSide; quoteMicro: bigint; reserveMicro: bigint; spreadBps: number; reserveBps: number }
  | { ok: false; code: string };

const BPS_DENOMINATOR = 10_000n;
const SHARE_SCALE = 10n ** 18n;

/** Value a house wallet's UI-denominated share balance at the reference USDG price. */
export function valueHouseInventoryUsd(sharesWad: bigint, refMicro: bigint): number {
  if (sharesWad <= 0n || refMicro <= 0n) return 0;
  return Number((sharesWad * refMicro) / SHARE_SCALE) / 1_000_000;
}

function bps(pct: number): bigint {
  // policy values are percentages, e.g. 0.25 -> 25 bps.
  return BigInt(Math.round(pct * 100));
}

function applySpread(micro: bigint, pct: number, direction: "up" | "down"): bigint {
  const b = bps(pct);
  const delta = (micro * b) / BPS_DENOMINATOR;
  return direction === "up" ? micro + delta : micro - delta;
}

/**
 * Target quote = reference +/- quoteSpreadPct (favourable to the house).
 * Reserve      = reference +/- reserveSpreadPct (the line the house never crosses).
 * Seller (house sells stock): quote = ref * (1 + s), reserve floor = ref * (1 - r).
 * Buyer  (house buys stock):  quote = ref * (1 - s), reserve cap   = ref * (1 + r).
 */
export function houseDecision(input: HouseQuoteInput, policy: Policy): HouseDecision {
  const house = policy.house;
  if (!house.tickers.includes(input.ticker)) return { ok: false, code: "HouseDoesNotQuoteTicker" };
  if (input.halted) return { ok: false, code: "TickerHalted" };
  if (input.tokenPaused) return { ok: false, code: "TokenPaused" };
  if (input.multiplierPending) return { ok: false, code: "MultiplierPending" };
  if (input.refAgeSec >= PRICE_MAX_AGE_SECONDS) return { ok: false, code: "StalePrice" };
  if (input.marketOpen === false) return { ok: false, code: "MarketClosed" };
  if (input.refMicro <= 0n) return { ok: false, code: "PriceUnavailable" };
  if ((input.dailyPnlUsd ?? 0) <= -Math.abs(house.dailyStopLossUsd)) return { ok: false, code: "DailyStopLoss" };
  if (input.dealNotionalUsd > house.maxDealUsd) return { ok: false, code: "DealTooLarge" };
  if (
    !input.unlimitedInventory &&
    input.houseSide === "buyer" &&
    (input.inventoryUsd ?? 0) + input.dealNotionalUsd > house.maxInventoryUsdPerTicker
  ) {
    return { ok: false, code: "InventoryLimit" };
  }
  if (!input.unlimitedInventory && input.houseSide === "seller" && (input.inventoryUsd ?? 0) < input.dealNotionalUsd) {
    return { ok: false, code: "InsufficientInventory" };
  }

  const quoteMicro =
    input.houseSide === "seller"
      ? applySpread(input.refMicro, house.quoteSpreadPct, "up")
      : applySpread(input.refMicro, house.quoteSpreadPct, "down");
  const reserveMicro =
    input.houseSide === "seller"
      ? applySpread(input.refMicro, house.reserveSpreadPct, "down")
      : applySpread(input.refMicro, house.reserveSpreadPct, "up");

  // Invariant: the quote must be on the acceptable side of the reserve.
  if (input.houseSide === "seller" && quoteMicro < reserveMicro) return { ok: false, code: "InternalQuoteBounds" };
  if (input.houseSide === "buyer" && quoteMicro > reserveMicro) return { ok: false, code: "InternalQuoteBounds" };

  return {
    ok: true,
    houseSide: input.houseSide,
    quoteMicro,
    reserveMicro,
    spreadBps: Number(bps(house.quoteSpreadPct)),
    reserveBps: Number(bps(house.reserveSpreadPct)),
  };
}
