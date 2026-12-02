// MandateBook Durable Object: one instance per ticker (Plan section 8).
// Holds the mandate queue (reserve kept as AES-GCM ciphertext), runs the engine
// `matchQueue`, and hands a matched pair to a Negotiation DO.
import { matchQueue, type MatchMandate } from "@taojia/engine";
import { database, type NegotiationRow } from "../db";
import type { Env } from "../env";
import { decryptReserve } from "../lib/crypto";
import { json } from "../lib/http";
import { newNegotiationId } from "../lib/ids";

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
  }

  async fetch(request: Request): Promise<Response> {
    const path = new URL(request.url).pathname;
    if (request.method !== "POST") return json({ ok: false, error: "MethodNotAllowed" }, { status: 405 });
    try {
      if (path === "/add") return await this.handleAdd((await request.json()) as AddPayload);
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

    const matches = await this.drainMatches();
    const first = matches[0] ?? null;
    return json({ ok: true, matched: matches.length > 0, count: matches.length, negotiationId: first?.negotiationId ?? null });
  }

  private async handleRemove(id: string): Promise<Response> {
    this.ctx.storage.sql.exec("UPDATE queue SET status = 'cancelled' WHERE id = ?1", id);
    return json({ ok: true, id });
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

  private async matchOnce(): Promise<{ negotiationId: string } | null> {
    const key = this.env.RESERVE_ENC_KEY;
    if (!key) throw new Error("RESERVE_ENC_KEY is not configured");

    const rows = this.ctx.storage.sql
      .exec<QueueRow>("SELECT * FROM queue WHERE status = 'open' ORDER BY created_at ASC")
      .toArray();
    const now = Math.floor(Date.now() / 1000);
    const usable = rows.filter((row) => row.expires_at === null || row.expires_at > now);
    if (usable.length < 2) return null;

    const mandates: MatchMandate[] = [];
    const byId = new Map<string, QueueRow>();
    for (const row of usable) {
      const plaintext = await decryptReserve(row.reserve_enc, key);
      const reserveMicro = BigInt(plaintext);
      mandates.push({
        id: row.id,
        side: row.side as "buyer" | "seller",
        ticker: row.ticker,
        qtyRaw: BigInt(row.qty_raw),
        reserveMicro,
        minFillPct: row.min_fill_pct,
        createdAt: row.created_at,
      });
      byId.set(row.id, row);
    }

    const matches = matchQueue(mandates);
    if (matches.length === 0) return null;
    const best = matches[0]!;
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
    await stub.fetch("https://negotiation/start", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        negotiationId,
        buyerMandateId: buyerRow.id,
        sellerMandateId: sellerRow.id,
        fillRaw: best.fillRaw.toString(),
      }),
    });

    return { negotiationId };
  }
}
