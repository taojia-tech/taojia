// Walk a Chainlink feed's past rounds, newest first, one Multicall3 eth_call per page.
import { createPublicClient, http, parseAbi, type Address } from "viem";
import { MULTICALL3 } from "../config";
import type { PricePoint } from "./candles";
import { computeRefPriceMicro } from "./prices";

const feedAbi = parseAbi([
  "function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)",
  "function getRoundData(uint80 roundId) view returns (uint80, int256, uint256, uint256, uint80)",
]);

const PAGE = 400;
/** Bounds RPC work per request; a very busy feed shows a shorter window. */
const MAX_PAGES = 4;
const ROUND_MASK = (1n << 64n) - 1n;

type Round = readonly [bigint, bigint, bigint, bigint, bigint];

export async function readFeedHistory(input: {
  rpcUrl: string;
  feed: Address;
  uiMultiplier: bigint;
  from: number;
}): Promise<PricePoint[]> {
  const client = createPublicClient({ transport: http(input.rpcUrl) });
  const latest = (await client.readContract({
    address: input.feed,
    abi: feedAbi,
    functionName: "latestRoundData",
  })) as Round;

  const points: PricePoint[] = [];
  const add = (round: Round) => {
    const p = computeRefPriceMicro({ answer: round[1], uiMultiplier: input.uiMultiplier });
    if (p !== null && round[3] > 0n) points.push({ t: Number(round[3]), p });
  };
  add(latest);

  let id = latest[0] - 1n;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const ids: bigint[] = [];
    // Round numbers restart at 1 in each aggregator phase (the high bits).
    while (ids.length < PAGE && (id & ROUND_MASK) > 0n) {
      ids.push(id);
      id -= 1n;
    }
    if (ids.length === 0) break;
    const results = (await client.multicall({
      multicallAddress: MULTICALL3,
      allowFailure: true,
      batchSize: 0,
      contracts: ids.map((roundId) => ({
        address: input.feed,
        abi: feedAbi,
        functionName: "getRoundData",
        args: [roundId],
      })) as never,
    })) as Array<{ status: "success" | "failure"; result?: unknown }>;
    let reached = false;
    for (const item of results) {
      if (item.status !== "success") continue;
      const round = item.result as Round;
      add(round);
      // One point older than the window seeds the first candle's open.
      if (round[3] > 0n && Number(round[3]) < input.from) {
        reached = true;
        break;
      }
    }
    if (reached) break;
  }
  return points;
}
