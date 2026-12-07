// Price + token-guard cron, every minute (Plan section 9).
//
// One Multicall3 request per cycle for the 10 Chainlink tickers reads:
//   feed.latestRoundData(), feed.decimals(),
//   token.uiMultiplier(), token.newUIMultiplier(), token.tokenPaused()
// plus a beacon implementation() read. ANT has no feed and uses the Robinhood API.
//
// A ticker is marked unavailable (halted) on: tokenPaused, a pending multiplier
// change, a feed older than 24h, a beacon implementation change, or (after three
// consecutive RPC failures) a chain-wide outage.
import { createPublicClient, http, parseAbi } from "viem";
import {
  FEED_DECIMALS,
  FEED_HEARTBEAT_SECONDS,
  MULTICALL3,
  PRICE_MAX_AGE_SECONDS,
  STOCK_TOKEN_BEACON,
  STOCK_TOKEN_IMPLEMENTATION,
  TOKENS,
  type TokenEntry,
} from "../config";
import type { Env, Address } from "../env";
import { database, type PriceRow } from "../db";
import { aggregatorAbi, erc8056Abi } from "../lib/abi";
import { applyMarketQuote, computeRefPriceMicro, evaluateAvailability, isStale, midPriceMicro } from "../lib/prices";

const ABI_IMPLEMENTATION = parseAbi(["function implementation() view returns (address)"]);

interface BatchEntry {
  ticker: string;
  kind: "uiMultiplier" | "newUIMultiplier" | "tokenPaused" | "oraclePaused" | "feedDecimals" | "latestRoundData";
}

interface MulticallOutcome {
  status: "success" | "failure";
  result?: unknown;
  error?: unknown;
}

type MulticallFn = (args: {
  contracts: unknown[];
  allowFailure: boolean;
  multicallAddress: Address;
}) => Promise<MulticallOutcome[]>;

export async function runPriceCron(env: Env): Promise<void> {
  const db = database(env.DB);
  const now = Math.floor(Date.now() / 1000);
  const client = createPublicClient({ transport: http(env.RPC_URL) });

  let rpcOk = true;
  let beaconChanged = false;

  try {
    const implementation = (await client.readContract({
      address: STOCK_TOKEN_BEACON,
      abi: ABI_IMPLEMENTATION,
      functionName: "implementation",
    })) as Address;
    const normalised = implementation.toLowerCase();
    beaconChanged = normalised !== STOCK_TOKEN_IMPLEMENTATION;
    await db.setState("beacon_implementation", normalised);
  } catch {
    rpcOk = false;
  }

  // Build one batched multicall for every token with a Chainlink feed.
  const entries: BatchEntry[] = [];
  const contracts: unknown[] = [];
  for (const token of TOKENS) {
    entries.push({ ticker: token.ticker, kind: "uiMultiplier" });
    contracts.push({ address: token.address, abi: erc8056Abi, functionName: "uiMultiplier" });
    entries.push({ ticker: token.ticker, kind: "newUIMultiplier" });
    contracts.push({ address: token.address, abi: erc8056Abi, functionName: "newUIMultiplier" });
    entries.push({ ticker: token.ticker, kind: "tokenPaused" });
    contracts.push({ address: token.address, abi: erc8056Abi, functionName: "tokenPaused" });
    entries.push({ ticker: token.ticker, kind: "oraclePaused" });
    contracts.push({ address: token.address, abi: erc8056Abi, functionName: "oraclePaused" });
    if (token.feed) {
      entries.push({ ticker: token.ticker, kind: "feedDecimals" });
      contracts.push({ address: token.feed, abi: aggregatorAbi, functionName: "decimals" });
      entries.push({ ticker: token.ticker, kind: "latestRoundData" });
      contracts.push({ address: token.feed, abi: aggregatorAbi, functionName: "latestRoundData" });
    }
  }

  let outcomes: MulticallOutcome[] = [];
  try {
    const multicall = client.multicall as unknown as MulticallFn;
    outcomes = await multicall({ contracts, allowFailure: true, multicallAddress: MULTICALL3 });
  } catch {
    rpcOk = false;
  }

  const grouped = new Map<string, Partial<Record<BatchEntry["kind"], unknown>>>();
  entries.forEach((entry, index) => {
    const outcome = outcomes[index];
    if (!outcome || outcome.status !== "success") return;
    const bucket = grouped.get(entry.ticker) ?? {};
    bucket[entry.kind] = outcome.result;
    grouped.set(entry.ticker, bucket);
  });

  // Repeated RPC failure policy: mark everything unavailable on the third cycle.
  const previousFailures = Number.parseInt((await db.getState("price_rpc_failures")) ?? "0", 10) || 0;
  let chainOutage = false;
  if (!rpcOk) {
    const failures = previousFailures + 1;
    await db.setState("price_rpc_failures", String(failures));
    chainOutage = failures >= 3;
  } else {
    await db.setState("price_rpc_failures", "0");
  }

  // Stocks are priced from Robinhood's live quote; the Chainlink row guards and backs it up.
  const quotes = new Map(
    await Promise.all(
      TOKENS.filter((token) => token.feed && token.priceApi).map(
        async (token) => [token.ticker, await fetchQuote(token)] as const,
      ),
    ),
  );

  for (const token of TOKENS) {
    const row = buildPriceRow({ token, bucket: grouped.get(token.ticker) ?? {}, now, beaconChanged, chainOutage });
    const quote = quotes.get(token.ticker);
    await db.upsertPrice(quote ? applyMarketQuote(row, quote, now) : row);
  }

  // ANT: no Chainlink feed, use the Robinhood API; unavailable on failure or halt.
  const ant = TOKENS.find((token) => token.ticker === "ANT");
  if (ant) {
    const antRow = await buildAntPriceRow(ant, grouped.get(ant.ticker) ?? {}, now, beaconChanged || chainOutage);
    await db.upsertPrice(antRow);
    // No feed means no on-chain history, so keep our own, one point per 5 minutes.
    if (antRow.ref_price && antRow.halted === 0) {
      await db.recordPricePoint(ant.ticker, Math.floor(now / 300) * 300, antRow.ref_price);
    }
  }
}

function buildPriceRow(input: {
  token: TokenEntry;
  bucket: Partial<Record<BatchEntry["kind"], unknown>>;
  now: number;
  beaconChanged: boolean;
  chainOutage: boolean;
}): PriceRow {
  const { token, bucket, now } = input;
  const multiplier = toBigInt(bucket.uiMultiplier);
  const newMultiplier = toBigInt(bucket.newUIMultiplier);
  const tokenPaused = bucket.tokenPaused === true;
  const oraclePaused = bucket.oraclePaused === true;
  const multiplierPending = multiplier !== null && newMultiplier !== null && newMultiplier !== multiplier;

  let refPriceMicro: bigint | null = null;
  let updatedAt: number | null = null;
  const source: string | null = token.feed ? "chainlink" : token.priceSource ?? null;

  if (token.feed && multiplier !== null) {
    const feedDecimals = toNumber(bucket.feedDecimals) ?? FEED_DECIMALS;
    const round = bucket.latestRoundData as readonly bigint[] | undefined;
    if (Array.isArray(round) && round.length >= 5) {
      const answer = round[1] as bigint;
      updatedAt = Number(round[3]);
      refPriceMicro = computeRefPriceMicro({ answer, feedDecimals, uiMultiplier: multiplier });
    }
  }

  const availability = evaluateAvailability({
    hasPrice: refPriceMicro !== null,
    tokenPaused,
    oraclePaused,
    multiplierPending,
    updatedAt: updatedAt ?? undefined,
    now,
    beaconChanged: input.beaconChanged,
  });
  const reasons = [...availability.reasons];
  if (input.chainOutage) reasons.push("ChainUnavailable");
  if (!token.feed) reasons.push("NoFeed");

  return {
    ticker: token.ticker,
    ref_price: refPriceMicro !== null ? refPriceMicro.toString() : null,
    multiplier: multiplier !== null ? multiplier.toString() : null,
    source,
    updated_at: updatedAt ?? (refPriceMicro !== null ? now : null),
    age_sec: updatedAt !== null ? Math.max(0, now - updatedAt) : null,
    token_paused: tokenPaused ? 1 : 0,
    halted: reasons.length > 0 ? 1 : 0,
    halt_reason: reasons.length > 0 ? reasons.join(",") : null,
  };
}

async function buildAntPriceRow(
  token: TokenEntry,
  bucket: Partial<Record<BatchEntry["kind"], unknown>>,
  now: number,
  chainHalt: boolean,
): Promise<PriceRow> {
  const multiplier = toBigInt(bucket.uiMultiplier);
  const newMultiplier = toBigInt(bucket.newUIMultiplier);
  const reasons: string[] = [];
  if (chainHalt) reasons.push("ChainUnavailable");
  if (multiplier === null) reasons.push("PriceUnavailable");
  else if (newMultiplier !== null && newMultiplier !== multiplier) reasons.push("MultiplierPending");
  if (bucket.oraclePaused === true) reasons.push("OraclePaused");
  let ref: bigint | null = null;
  let agedAt: number | null = null;
  let tokenPaused = bucket.tokenPaused === true;
  if (tokenPaused) reasons.push("TokenPaused");

  if (!token.priceApi) {
    reasons.push("PriceUnavailable");
  } else {
    try {
      const response = await fetch(token.priceApi, { headers: { accept: "application/json" } });
      if (!response.ok) {
        reasons.push("PriceUnavailable");
      } else {
        const payload = parseAntQuote(await response.json(), token.address);
        if (payload.isTradingHalt === true && !tokenPaused) {
          tokenPaused = true;
          reasons.push("TokenPaused");
        }
        if (payload.bid !== undefined && payload.ask !== undefined) {
          ref = midPriceMicro(payload.bid, payload.ask);
        }
        if (ref === null) reasons.push("PriceUnavailable");
        if (payload.generatedAt) {
          const parsed = Math.floor(new Date(payload.generatedAt).getTime() / 1000);
          if (Number.isFinite(parsed)) {
            agedAt = parsed;
            if (isStale(parsed, now, PRICE_MAX_AGE_SECONDS)) reasons.push("StalePrice");
          }
        }
      }
    } catch {
      reasons.push("PriceUnavailable");
    }
  }

  return {
    ticker: token.ticker,
    ref_price: ref !== null ? ref.toString() : null,
    multiplier: multiplier !== null ? multiplier.toString() : null,
    source: token.priceSource ?? "robinhoodApi",
    updated_at: agedAt ?? now,
    age_sec: agedAt !== null ? Math.max(0, now - agedAt) : null,
    token_paused: tokenPaused ? 1 : 0,
    halted: reasons.length > 0 ? 1 : 0,
    halt_reason: reasons.length > 0 ? reasons.join(",") : null,
  };
}

interface AntQuote {
  bid?: string | number;
  ask?: string | number;
  isTradingHalt?: boolean;
  generatedAt?: string;
}

/** Null on any failure, so one bad request only costs that ticker its live quote. */
async function fetchQuote(token: TokenEntry): Promise<AntQuote | null> {
  try {
    const response = await fetch(token.priceApi!, {
      headers: { accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    return response.ok ? parseAntQuote(await response.json(), token.address) : null;
  } catch {
    return null;
  }
}

/** The live API answers `{ quotes: [...] }`. Only the quote deployed at our token address counts. */
export function parseAntQuote(body: unknown, address: string): AntQuote {
  const quotes = (body as { quotes?: Array<AntQuote & { deployments?: Array<{ contractAddress?: string }> }> } | null)?.quotes;
  const match = quotes?.find((quote) =>
    quote.deployments?.some((item) => item.contractAddress?.toLowerCase() === address.toLowerCase()),
  );
  return match ?? {};
}

function toBigInt(value: unknown): bigint | null {
  if (typeof value === "bigint") return value;
  if (typeof value === "number" && Number.isFinite(value)) return BigInt(Math.trunc(value));
  if (typeof value === "string" && /^\d+$/.test(value)) return BigInt(value);
  return null;
}

function toNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "bigint") return Number(value);
  return null;
}

/** Policy values used by the cron (kept referenced so a config change is obvious). */
export const PRICE_POLICY = {
  maxAgeSeconds: PRICE_MAX_AGE_SECONDS,
  heartbeatSeconds: FEED_HEARTBEAT_SECONDS,
};
