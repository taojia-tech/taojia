// Chain indexer cron (Plan section 8): getLogs for Settled / Cancelled, then update
// `deals` and `indexer_state`. Runs on its own cron trigger; chunks the block range
// because public RPCs cap getLogs spans.
import { parseAbi } from "viem";
import type { Env, Address } from "../env";
import { database, type DealRow } from "../db";
import { houseAddress } from "../lib/house-wallet";
import { logClient } from "../lib/log-client";
import { expireStaleDeals } from "./expire";

const SETTLEMENT_EVENTS = parseAbi([
  "event Settled(bytes32 indexed dealId, address indexed buyer, address indexed seller, address stockToken, uint256 rawAmount, uint256 usdgAmount, uint256 feeTotal)",
  "event Cancelled(bytes32 indexed dealId, address indexed by)",
]);

const ZERO_ADDRESS = "0x0000000000000000000000000000000000000000";
/** The smallest span limit among the log RPCs in use. */
const CHUNK_SIZE = 1_000n;
const DEFAULT_LOOKBACK = 5_000n;
/** Bounds subrequests per run; a longer backlog is caught up over several runs. */
const MAX_CHUNKS_PER_RUN = 10;

export async function runIndexerCron(env: Env): Promise<void> {
  // Expiry checks the chain itself, so a failing log RPC must not stop it.
  try {
    await indexSettlementLogs(env);
  } catch (error) {
    console.error("indexer failed", error instanceof Error ? error.message : error);
  }
  await expireStaleDeals(env);
}

async function indexSettlementLogs(env: Env): Promise<void> {
  const settlement = env.SETTLEMENT_ADDRESS as Address;
  if (!settlement || settlement.toLowerCase() === ZERO_ADDRESS) return; // not deployed yet

  const db = database(env.DB);
  const client = logClient(env);

  const latest = await client.getBlockNumber();
  const stored = await db.getState("last_block");
  const startFrom = stored ? BigInt(stored) + 1n : latest > DEFAULT_LOOKBACK ? latest - DEFAULT_LOOKBACK : 0n;
  if (startFrom > latest) return;

  const now = Math.floor(Date.now() / 1000);

  let chunks = 0;
  for (let from = startFrom; from <= latest && chunks < MAX_CHUNKS_PER_RUN; from += CHUNK_SIZE) {
    chunks += 1;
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
        const negotiation = await db.getNegotiationByDealId(dealId);
        if (negotiation) {
          await db.updateNegotiation(negotiation.id, { status: "settled", ended_at: now });
          const mandateBook = env.MANDATE_BOOK.get(env.MANDATE_BOOK.idFromName(negotiation.ticker));
          const mandateResponse = await mandateBook.fetch("https://mandate-book/settled", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ negotiationId: negotiation.id, fillRaw: rawAmount?.toString() ?? existing?.raw_amount ?? "0" }),
          });
          if (!mandateResponse.ok) throw new Error(`Mandate lifecycle update failed: ${mandateResponse.status}`);

          const house = houseAddress(env)?.toLowerCase();
          const houseSide = house && negotiation.buyer.toLowerCase() === house
            ? "buyer"
            : house && negotiation.seller.toLowerCase() === house
              ? "seller"
              : null;
          const deal = await db.getDeal(dealId);
          if (houseSide && deal && deal.ticker && negotiation.ref_price) {
            const refMicro = BigInt(negotiation.ref_price);
            const priceMicro = BigInt(deal.price_usdg);
            const signedDiff = houseSide === "buyer" ? refMicro - priceMicro : priceMicro - refMicro;
            const pnlMicro = (signedDiff * BigInt(deal.raw_amount) * BigInt(deal.multiplier)) / 10n ** 36n;
            const houseStub = env.HOUSE.get(env.HOUSE.idFromName("singleton"));
            const fillResponse = await houseStub.fetch("https://house/fill", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                dealId,
                ticker: deal.ticker,
                houseSide,
                notionalUsd: Number(BigInt(deal.usdg_amount)) / 1_000_000,
                pnlUsd: Number(pnlMicro) / 1_000_000,
              }),
            });
            if (!fillResponse.ok) throw new Error(`House inventory update failed: ${fillResponse.status}`);
          }
        }
      } else if (log.eventName === "Cancelled") {
        const existing = await db.getDeal(dealId);
        if (existing) await db.markDealCancelled(dealId);
        const negotiation = await db.getNegotiationByDealId(dealId);
        if (negotiation) {
          await db.updateNegotiation(negotiation.id, { status: "cancelled", ended_reason: "DealCancelledOnChain", ended_at: now });
          const mandateBook = env.MANDATE_BOOK.get(env.MANDATE_BOOK.idFromName(negotiation.ticker));
          const response = await mandateBook.fetch("https://mandate-book/reopen", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ negotiationId: negotiation.id }),
          });
          if (!response.ok) throw new Error(`Mandate lifecycle update after cancellation failed: ${response.status}`);
        }
      }
    }
    // Persist progress per chunk so a failure never replays the whole backlog.
    await db.setState("last_block", to.toString());
  }
}
