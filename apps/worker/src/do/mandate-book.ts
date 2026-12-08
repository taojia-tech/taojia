// MandateBook Durable Object: one instance per ticker (Plan section 8).
// Holds the mandate queue (reserve kept as AES-GCM ciphertext), runs the engine
// `matchQueue`, and hands a matched pair to a Negotiation DO.
import { matchQueue, type MatchMandate } from "@taojia/engine";
import { database, type NegotiationRow } from "../db";
import type { Env } from "../env";
import { decryptReserve } from "../lib/crypto";
import { json } from "../lib/http";
import { newNegotiationId } from "../lib/ids";
import { afterMandateFill, afterNegotiationFailure, pairKey, pickMatch } from "../lib/mandate-state";
import { isHouseAddress } from "../lib/house-wallet";

type QueueRow = {
  id: string;
  ticker: string;
  owner: string;
  side: string;
  qty_raw: string;
  min_fill_pct: number;
  reserve_enc: string;
  expires_at: number | null;
  created_at: number;
  status: string;
};

interface AddPayload {
  id: string;
  owner: string;
  ticker: string;
  side: "buyer" | "seller";
  qtyRaw: string;
  minFillPct: number;
  reserveEnc: string;
  expiresAt?: number | null;
  createdAt: number;
  /** Set on a house counter-quote: it may only be matched with this mandate. */
  counterFor?: string;
}

const MAX_MATCHES_PER_CALL = 5;

export class MandateBook implements DurableObject {
  private readonly ctx: DurableObjectState;
  private readonly env: Env;

  constructor(ctx: DurableObjectState, env: Env) {
    this.ctx = ctx;
    this.env = env;
    ctx.storage.sql.exec(
      `CREATE TABLE IF NOT EXISTS queue (
        id TEXT PRIMARY KEY,
        ticker TEXT NOT NULL,
        owner TEXT NOT NULL,
        side TEXT NOT NULL,
        qty_raw TEXT NOT NULL,
        min_fill_pct INTEGER NOT NULL,
        reserve_enc TEXT NOT NULL,
        expires_at INTEGER,
        created_at INTEGER NOT NULL,
        status TEXT NOT NULL
      )`,
    );
    ctx.storage.sql.exec("CREATE TABLE IF NOT EXISTS failed_pairs (pair TEXT PRIMARY KEY)");
  }

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (request.method !== "POST") return json({ ok: false, error: "MethodNotAllowed" }, { status: 405 });
    try {
      if (path === "/add") return await this.handleAdd((await request.json()) as AddPayload);
      if (path === "/reopen") return await this.handleReopen((await request.json()) as { negotiationId: string; expireIds?: string[] });
      if (path === "/settled") return await this.handleSettled((await request.json()) as { negotiationId: string; fillRaw: string });
      if (path === "/remove") {
        const body = (await request.json()) as { id: string };
        return await this.handleRemove(body.id);
      }
      if (path === "/list") return json({ ok: true, queue: this.list() });
      return json({ ok: false, error: "NoRoute" }, { status: 404 });
    } catch (error) {
      return json({ ok: false, error: error instanceof Error ? error.message : "Internal" }, { status: 500 });
    }
  }

  private list(): QueueRow[] {
    return this.ctx.storage.sql.exec<QueueRow>("SELECT * FROM queue ORDER BY created_at ASC").toArray();
  }

  private async handleAdd(payload: AddPayload): Promise<Response> {
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO queue (id, ticker, owner, side, qty_raw, min_fill_pct, reserve_enc, expires_at, created_at, status) " +
        "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, 'open')",
      payload.id,
      payload.ticker,
      payload.owner,
      payload.side,
      payload.qtyRaw,
      payload.minFillPct,
      payload.reserveEnc,
      payload.expiresAt ?? null,
      payload.createdAt,
    );

    const matches = payload.counterFor
      ? [await this.matchOnce(new Set([payload.id, payload.counterFor]))].filter((m) => m !== null)
      : await this.drainMatches();
    const first = matches[0] ?? null;
    return json({ ok: true, matched: matches.length > 0, count: matches.length, negotiationId: first?.negotiationId ?? null });
  }

  private async handleRemove(id: string): Promise<Response> {
    this.ctx.storage.sql.exec("UPDATE queue SET status = 'cancelled' WHERE id = ?1", id);
    return json({ ok: true, id });
  }

  private async handleReopen(payload: { negotiationId: string; expireIds?: string[] }): Promise<Response> {
    const db = database(this.env.DB);
    const negotiation = await db.getNegotiation(payload.negotiationId);
    if (!negotiation) return json({ ok: false, error: "NegotiationNotFound" }, { status: 404 });
    const now = Math.floor(Date.now() / 1000);
    if (negotiation.buyer_mandate && negotiation.seller_mandate) {
      this.ctx.storage.sql.exec("INSERT OR IGNORE INTO failed_pairs (pair) VALUES (?1)", pairKey(negotiation.buyer_mandate, negotiation.seller_mandate));
    }
    for (const id of [negotiation.buyer_mandate, negotiation.seller_mandate]) {
      if (!id) continue;
      const row = await db.getMandate(id);
      if (!row || row.negotiation_id !== negotiation.id) continue;
      let status = isHouseAddress(this.env, row.owner) ? "cancelled" : afterNegotiationFailure(row, now);
      if (status === "open" && payload.expireIds?.includes(id)) status = "expired";
      await db.updateMandateStatus(id, status, status === "open" ? null : undefined);
      this.ctx.storage.sql.exec("UPDATE queue SET status = ?2 WHERE id = ?1", id, status);
    }
    await this.drainMatches();
    return json({ ok: true });
  }

  private async handleSettled(payload: { negotiationId: string; fillRaw: string }): Promise<Response> {
    const db = database(this.env.DB);
    const negotiation = await db.getNegotiation(payload.negotiationId);
    if (!negotiation) return json({ ok: false, error: "NegotiationNotFound" }, { status: 404 });
    const fillRaw = BigInt(payload.fillRaw);
    const now = Math.floor(Date.now() / 1000);
    for (const id of [negotiation.buyer_mandate, negotiation.seller_mandate]) {
      if (!id) continue;
      const row = await db.getMandate(id);
      if (!row || row.negotiation_id !== negotiation.id) continue;
      if (isHouseAddress(this.env, row.owner)) {
        await db.updateMandateStatus(id, "filled");
        this.ctx.storage.sql.exec("UPDATE queue SET status = 'filled' WHERE id = ?1", id);
        continue;
      }
      const result = afterMandateFill(row, fillRaw, now);
      if (result.requeue) await db.updateMandateQuantity(id, result.qtyRaw);
      await db.updateMandateStatus(id, result.status, result.requeue ? null : undefined);
      this.ctx.storage.sql.exec(
        "UPDATE queue SET qty_raw = ?2, status = ?3 WHERE id = ?1",
        id,
        result.qtyRaw,
        result.status,
      );
    }
    await this.drainMatches();
    return json({ ok: true });
  }

  /** Repeatedly match open mandates until no valid pair remains. */
  private async drainMatches(): Promise<Array<{ negotiationId: string }>> {
    const created: Array<{ negotiationId: string }> = [];
    for (let i = 0; i < MAX_MATCHES_PER_CALL; i += 1) {
      const created_ = await this.matchOnce();
      if (!created_) break;
      created.push(created_);
    }
    return created;
  }

  private async matchOnce(only?: ReadonlySet<string>): Promise<{ negotiationId: string } | null> {
    const key = this.env.RESERVE_ENC_KEY;
    if (!key) throw new Error("RESERVE_ENC_KEY is not configured");

    const rows = this.ctx.storage.sql
      .exec<QueueRow>("SELECT * FROM queue WHERE status = 'open' ORDER BY created_at ASC")
      .toArray();
    const now = Math.floor(Date.now() / 1000);
    for (const row of rows) {
      if (row.expires_at === null || row.expires_at > now) continue;
      this.ctx.storage.sql.exec("UPDATE queue SET status = 'expired' WHERE id = ?1", row.id);
      await database(this.env.DB).updateMandateStatus(row.id, "expired");
    }
    const usable = rows.filter((row) => (row.expires_at === null || row.expires_at > now) && (!only || only.has(row.id)));
    if (usable.length < 2) return null;

    const mandates: MatchMandate[] = [];
    const byId = new Map<string, QueueRow>();
    for (const row of usable) {
      const plaintext = await decryptReserve(row.reserve_enc, key);
      const reserveMicro = BigInt(plaintext);
      mandates.push({
        id: row.id,
        owner: row.owner,
        side: row.side as "buyer" | "seller",
        ticker: row.ticker,
        qtyRaw: BigInt(row.qty_raw),
        reserveMicro,
        minFillPct: row.min_fill_pct,
        createdAt: row.created_at,
      });
      byId.set(row.id, row);
    }

    const failed = new Set(this.ctx.storage.sql.exec<{ pair: string }>("SELECT pair FROM failed_pairs").toArray().map((row) => row.pair));
    const best = pickMatch(matchQueue(mandates), failed);
    if (!best) return null;
    const buyerRow = byId.get(best.buyerId);
    const sellerRow = byId.get(best.sellerId);
    if (!buyerRow || !sellerRow) return null;

    const negotiationId = newNegotiationId();
    this.ctx.storage.sql.exec("UPDATE queue SET status = 'negotiating' WHERE id IN (?1, ?2)", buyerRow.id, sellerRow.id);

    const db = database(this.env.DB);
    await db.updateMandateStatus(buyerRow.id, "negotiating", negotiationId);
    await db.updateMandateStatus(sellerRow.id, "negotiating", negotiationId);

    const row: NegotiationRow = {
      id: negotiationId,
      buyer: buyerRow.owner,
      seller: sellerRow.owner,
      ticker: buyerRow.ticker,
      buyer_mandate: buyerRow.id,
      seller_mandate: sellerRow.id,
      status: "active",
      last_price: null,
      ref_price: null,
      ref_age_sec: null,
      turn: 0,
      deal_id: null,
      ended_reason: null,
      created_at: now,
      ended_at: null,
    };
    await db.insertNegotiation(row);

    const stub = this.env.NEGOTIATION.get(this.env.NEGOTIATION.idFromName(negotiationId));
    const response = await stub.fetch("https://negotiation/start", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        negotiationId,
        buyerMandateId: buyerRow.id,
        sellerMandateId: sellerRow.id,
        fillRaw: best.fillRaw.toString(),
      }),
    });
    if (!response.ok) {
      for (const id of [buyerRow.id, sellerRow.id]) {
        await db.updateMandateStatus(id, "open", null);
        this.ctx.storage.sql.exec("UPDATE queue SET status = 'open' WHERE id = ?1", id);
      }
      await db.updateNegotiation(negotiationId, { status: "failed", ended_reason: "NegotiationStartFailed", ended_at: now });
      return null;
    }

    return { negotiationId };
  }
}
