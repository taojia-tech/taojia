import type { MandateRow } from "../db";

export interface MandateFillResult {
  status: "open" | "filled" | "expired" | "cancelled";
  qtyRaw: string;
  requeue: boolean;
}

/** Resolve the persisted order state after an on-chain fill. */
export function afterMandateFill(row: MandateRow, fillRaw: bigint, now: number): MandateFillResult {
  if (row.status === "cancelled") return { status: "cancelled", qtyRaw: row.qty_raw, requeue: false };
  if (row.status === "expired" || (row.expires_at !== null && row.expires_at <= now)) {
    return { status: "expired", qtyRaw: row.qty_raw, requeue: false };
  }
  const quantity = BigInt(row.qty_raw);
  const filled = fillRaw > quantity ? quantity : fillRaw;
  const remaining = quantity - filled;
  if (remaining === 0n) return { status: "filled", qtyRaw: row.qty_raw, requeue: false };
  return { status: "open", qtyRaw: remaining.toString(), requeue: true };
}

export const pairKey = (buyerId: string, sellerId: string): string => `${buyerId}:${sellerId}`;

/** Best match whose pair has not already failed; without this a failed pair is rematched forever. */
export function pickMatch<T extends { buyerId: string; sellerId: string }>(matches: readonly T[], failed: ReadonlySet<string>): T | null {
  return matches.find((match) => !failed.has(pairKey(match.buyerId, match.sellerId))) ?? null;
}

/** A failed/cancelled negotiation releases only mandates still owned by that session. */
export function afterNegotiationFailure(row: MandateRow, now: number): "open" | "expired" | "cancelled" {
  if (row.status === "cancelled") return "cancelled";
  if (row.status === "expired" || (row.expires_at !== null && row.expires_at <= now)) return "expired";
  return "open";
}
