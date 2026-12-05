// Close deals whose deadline passed without settle(). The chain is the authority:
// a deal is only expired once the latest block is past its deadline AND the contract
// reports the dealId unused, so a late-indexed settlement can never be overwritten.
import { createPublicClient, http, parseAbi } from "viem";
import { database } from "../db";
import type { Address, Env } from "../env";
import { releaseOnExpiry } from "../lib/deal-expiry";
import { houseAddress } from "../lib/house-wallet";

const usedAbi = parseAbi(["function used(bytes32) view returns (bool)"]);
// Newest first: old deals that are used on-chain but were never indexed stay in the
// result forever and must not starve fresh ones.
const BATCH = 10;

export async function expireStaleDeals(env: Env): Promise<number> {
  const db = database(env.DB);
  const now = Math.floor(Date.now() / 1000);
  const stale = await db.listDealsPastDeadline(now, BATCH);
  if (stale.length === 0) return 0;

  const client = createPublicClient({ transport: http(env.RPC_URL) });
  const block = await client.getBlock();
  const house = houseAddress(env)?.toLowerCase() ?? null;
  let expired = 0;

  for (const deal of stale) {
    if (block.timestamp <= BigInt(deal.deadline)) continue;
    const used = await client.readContract({
      address: env.SETTLEMENT_ADDRESS as Address,
      abi: usedAbi,
      functionName: "used",
      args: [deal.deal_id as `0x${string}`],
      blockNumber: block.number,
    });
    if (used) continue; // settled or cancelled on-chain: the indexer owns it

    const negotiation = await db.getNegotiationByDealId(deal.deal_id);
    if (negotiation) {
      const houseSide = house && negotiation.buyer.toLowerCase() === house
        ? "buyer"
        : house && negotiation.seller.toLowerCase() === house
          ? "seller"
          : null;
      const release = releaseOnExpiry(deal, houseSide);
      const expireIds = [
        release.buyer ? null : negotiation.buyer_mandate,
        release.seller ? null : negotiation.seller_mandate,
      ].filter((id): id is string => Boolean(id));
      const book = env.MANDATE_BOOK.get(env.MANDATE_BOOK.idFromName(negotiation.ticker));
      const response = await book.fetch("https://mandate-book/reopen", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ negotiationId: negotiation.id, expireIds }),
      });
      if (!response.ok) throw new Error(`Mandate release after expiry failed: ${response.status}`);
      await db.updateNegotiation(negotiation.id, { status: "failed", ended_reason: "DealExpired", ended_at: now });
    }
    await db.setDealStatus(deal.deal_id, "expired");
    expired += 1;
  }
  return expired;
}
