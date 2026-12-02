// Chain indexer cron (Plan section 8): getLogs for Settled / Cancelled, then update
// `deals` and `indexer_state`. Runs on its own cron trigger; chunks the block range
// because public RPCs cap getLogs spans.
import { createPublicClient, http, parseAbi } from "viem";
import type { Env, Address } from "../env";
import { database, type DealRow } from "../db";

const SETTLEMENT_EVENTS = parseAbi([
  "event Settled(bytes32 indexed dealId, address indexed buyer, address indexed seller, address stockToken, uint256 rawAmount, uint256 usdgAmount, uint256 feeTotal)",
  "event Cancelled(bytes32 indexed dealId, address indexed by)",
]);

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
const CHUNK_SIZE = 2_000n;
const DEFAULT_LOOKBACK = 5_000n;

export async function runIndexerCron(env: Env): Promise<void> {
  const settlement = env.SETTLEMENT_ADDRESS as Address;
  if (!settlement || settlement.toLowerCase() === ZERO_ADDRESS) return; // not deployed yet

  const db = database(env.DB);
  const client = createPublicClient({ transport: http(env.RPC_URL) });

  const latest = await client.getBlockNumber();
  const stored = await db.getState("last_block");
  const startFrom = stored ? BigInt(stored) + 1n : latest > DEFAULT_LOOKBACK ? latest - DEFAULT_LOOKBACK : 0n;
  if (startFrom > latest) return;

  const now = Math.floor(Date.now() / 1000);

  for (let from = startFrom; from <= latest; from += CHUNK_SIZE) {
    const to = from + CHUNK_SIZE - 1n > latest ? latest : from + CHUNK_SIZE - 1n;
    const logs = await client.getLogs({
      address: settlement,
      events: SETTLEMENT_EVENTS,
      fromBlock: from,
      toBlock: to,
    });

    for (const log of logs) {
      const dealId = log.args.dealId;
      if (!dealId) continue;
      const txHash = log.transactionHash ?? "";
      const block = Number(log.blockNumber);

      if (log.eventName === "Settled") {
        const args = log.args;
        const buyer = args.buyer;
        const seller = args.seller;
        const stockToken = args.stockToken;
        const rawAmount = args.rawAmount;
        const usdgAmount = args.usdgAmount;
        const feeTotal = args.feeTotal;
        const existing = await db.getDeal(dealId);
        if (!existing && buyer && seller && stockToken && rawAmount !== undefined && usdgAmount !== undefined && feeTotal !== undefined) {
          const placeholder: DealRow = {
            deal_id: dealId,
            tx_hash: txHash,
            block,
            buyer,
            seller,
            token: stockToken,
            ticker: null,
            raw_amount: rawAmount.toString(),
            multiplier: "0",
            price_usdg: "0",
            usdg_amount: usdgAmount.toString(),
            fee_bps_each: 0,
            fee_total: feeTotal.toString(),
            deadline: 0,
            status: "settled",
            buyer_sig: null,
            seller_sig: null,
            house_sig: null,
            payments: null,
            formed_at: now,
            settled_at: now,
          };
          await db.insertDeal(placeholder);
        }
        await db.markDealSettled(dealId, txHash, block, feeTotal !== undefined ? feeTotal.toString() : null, now);
      } else if (log.eventName === "Cancelled") {
        const existing = await db.getDeal(dealId);
        if (existing) await db.markDealCancelled(dealId);
      }
    }
  }

  await db.setState("last_block", latest.toString());
}
