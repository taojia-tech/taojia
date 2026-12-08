// D1 access layer. All SQL lives here so route code stays declarative.
// Amounts are TEXT (uint256 / 6dp micro values exceed JS safe integers).
import type { Address } from "./env";

export interface UserRow {
  address: string;
  created_at: number;
  attested_non_us: number;
  attested_at: number | null;
}

export interface MandateRow {
  id: string;
  owner: string;
  ticker: string;
  side: "buyer" | "seller";
  qty_raw: string;
  min_fill_pct: number;
  target_price: string | null;
  reserve_enc: string;
  expires_at: number | null;
  style: string | null;
  status: string;
  negotiation_id: string | null;
  created_at: number;
}

export interface NegotiationRow {
  id: string;
  buyer: string;
  seller: string;
  ticker: string;
  buyer_mandate: string | null;
  seller_mandate: string | null;
  status: string;
  last_price: string | null;
  ref_price: string | null;
  ref_age_sec: number | null;
  turn: number;
  deal_id: string | null;
  ended_reason: string | null;
  created_at: number;
  ended_at: number | null;
}

export interface OfferRow {
  negotiation_id: string;
  turn: number;
  side: string;
  action: string;
  price: string | null;
  message: string | null;
  source: string | null;
  valid: number;
  reason: string | null;
  created_at: number;
}

export interface DealRow {
  deal_id: string;
  tx_hash: string | null;
  block: number | null;
  buyer: string;
  seller: string;
  token: string;
  ticker: string | null;
  raw_amount: string;
  multiplier: string;
  price_usdg: string;
  usdg_amount: string;
  fee_bps_each: number;
  fee_total: string | null;
  deadline: number;
  status: string;
  buyer_sig: string | null;
  seller_sig: string | null;
  house_sig: string | null;
  payments: string | null;
  formed_at: number | null;
  settled_at: number | null;
}

export interface PriceRow {
  ticker: string;
  ref_price: string | null;
  multiplier: string | null;
  source: string | null;
  updated_at: number | null;
  age_sec: number | null;
  token_paused: number;
  halted: number;
  halt_reason: string | null;
}

export interface AuthNonceRow {
  nonce: string;
  address: string;
  created_at: number;
  used: number;
}

export interface SubscriptionRow {
  owner: string;
  tx_hash: string;
  paid_usdg: string;
  starts_at: number;
  expires_at: number;
  created_at: number;
}

export class Database {
  readonly db: D1Database;

  constructor(db: D1Database) {
    this.db = db;
  }

  // --- users ---------------------------------------------------------------
  async upsertUser(address: Address, now: number): Promise<void> {
    await this.db
      .prepare("INSERT INTO users (address, created_at) VALUES (?1, ?2) ON CONFLICT(address) DO NOTHING")
      .bind(address, now)
      .run();
  }

  getUser(address: Address): Promise<UserRow | null> {
    return this.db.prepare("SELECT * FROM users WHERE address = ?1").bind(address).first<UserRow>();
  }

  async setAttestation(address: Address, now: number): Promise<void> {
    await this.db
      .prepare(
        "INSERT INTO users (address, created_at, attested_non_us, attested_at) VALUES (?1, ?2, 1, ?2) " +
          "ON CONFLICT(address) DO UPDATE SET attested_non_us = 1, attested_at = ?2",
      )
      .bind(address, now)
      .run();
  }

  // --- auth nonces ---------------------------------------------------------
  async insertNonce(nonce: string, address: Address, now: number): Promise<void> {
    await this.db
      .prepare("INSERT INTO auth_nonces (nonce, address, created_at, used) VALUES (?1, ?2, ?3, 0)")
      .bind(nonce, address, now)
      .run();
  }

  getNonce(nonce: string): Promise<AuthNonceRow | null> {
    return this.db.prepare("SELECT * FROM auth_nonces WHERE nonce = ?1").bind(nonce).first<AuthNonceRow>();
  }

  /** Atomic single use: false when another request consumed the nonce first. */
  async consumeNonce(nonce: string): Promise<boolean> {
    const result = await this.db.prepare("UPDATE auth_nonces SET used = 1 WHERE nonce = ?1 AND used = 0").bind(nonce).run();
    return result.meta.changes === 1;
  }

  async insertSession(id: string, address: Address, now: number, expiresAt: number): Promise<void> {
    await this.db
      .prepare("INSERT INTO sessions (id, address, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)")
      .bind(id, address, now, expiresAt)
      .run();
  }

  // --- mandates ------------------------------------------------------------
  async insertMandate(row: MandateRow): Promise<void> {
    await this.db
      .prepare(
        "INSERT INTO mandates (id, owner, ticker, side, qty_raw, min_fill_pct, target_price, reserve_enc, expires_at, style, status, negotiation_id, created_at) " +
          "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
      )
      .bind(
        row.id,
        row.owner,
        row.ticker,
        row.side,
        row.qty_raw,
        row.min_fill_pct,
        row.target_price,
        row.reserve_enc,
        row.expires_at,
        row.style,
        row.status,
        row.negotiation_id,
        row.created_at,
      )
      .run();
  }

  getMandate(id: string): Promise<MandateRow | null> {
    return this.db.prepare("SELECT * FROM mandates WHERE id = ?1").bind(id).first<MandateRow>();
  }

  async listMandatesByOwner(owner: Address, limit = 100): Promise<MandateRow[]> {
    const result = await this.db
      .prepare("SELECT * FROM mandates WHERE owner = ?1 ORDER BY created_at DESC LIMIT ?2")
      .bind(owner, limit)
      .all<MandateRow>();
    return result.results;
  }

  async countActiveMandates(owner: Address, now = Math.floor(Date.now() / 1000)): Promise<number> {
    const row = await this.db
      .prepare("SELECT COUNT(*) AS n FROM mandates WHERE owner = ?1 AND status IN ('open','negotiating') AND (expires_at IS NULL OR expires_at > ?2)")
      .bind(owner, now)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  async countMandatesCreatedSince(owner: Address, since: number): Promise<number> {
    const row = await this.db
      .prepare("SELECT COUNT(*) AS n FROM mandates WHERE owner = ?1 AND created_at > ?2")
      .bind(owner, since)
      .first<{ n: number }>();
    return row?.n ?? 0;
  }

  async getActiveSubscription(owner: Address, now: number): Promise<SubscriptionRow | null> {
    return this.db
      .prepare("SELECT * FROM subscriptions WHERE owner = ?1 AND expires_at > ?2 ORDER BY expires_at DESC LIMIT 1")
      .bind(owner, now)
      .first<SubscriptionRow>();
  }

  async getSubscriptionByTxHash(txHash: string): Promise<SubscriptionRow | null> {
    return this.db.prepare("SELECT * FROM subscriptions WHERE tx_hash = ?1").bind(txHash.toLowerCase()).first<SubscriptionRow>();
  }

  async insertSubscription(row: SubscriptionRow): Promise<void> {
    await this.db
      .prepare("INSERT INTO subscriptions (owner, tx_hash, paid_usdg, starts_at, expires_at, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6)")
      .bind(row.owner, row.tx_hash.toLowerCase(), row.paid_usdg, row.starts_at, row.expires_at, row.created_at)
      .run();
  }

  async updateMandateStatus(id: string, status: string, negotiationId?: string | null): Promise<void> {
    if (negotiationId === undefined) {
      await this.db.prepare("UPDATE mandates SET status = ?2 WHERE id = ?1").bind(id, status).run();
      return;
    }
    await this.db.prepare("UPDATE mandates SET status = ?2, negotiation_id = ?3 WHERE id = ?1").bind(id, status, negotiationId).run();
  }

  async updateMandateQuantity(id: string, qtyRaw: string): Promise<void> {
    await this.db.prepare("UPDATE mandates SET qty_raw = ?2 WHERE id = ?1").bind(id, qtyRaw).run();
  }

  // --- negotiations --------------------------------------------------------
  async insertNegotiation(row: NegotiationRow): Promise<void> {
    await this.db
      .prepare(
        "INSERT OR IGNORE INTO negotiations (id, buyer, seller, ticker, buyer_mandate, seller_mandate, status, last_price, ref_price, ref_age_sec, turn, deal_id, created_at) " +
          "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13)",
      )
      .bind(
        row.id,
        row.buyer,
        row.seller,
        row.ticker,
        row.buyer_mandate,
        row.seller_mandate,
        row.status,
        row.last_price,
        row.ref_price,
        row.ref_age_sec,
        row.turn,
        row.deal_id,
        row.created_at,
      )
      .run();
  }

  getNegotiation(id: string): Promise<NegotiationRow | null> {
    return this.db.prepare("SELECT * FROM negotiations WHERE id = ?1").bind(id).first<NegotiationRow>();
  }

  async updateNegotiation(
    id: string,
    fields: {
      status?: string;
      last_price?: string | null;
      ref_price?: string | null;
      ref_age_sec?: number | null;
      turn?: number;
      deal_id?: string | null;
      ended_reason?: string | null;
      ended_at?: number | null;
    },
  ): Promise<void> {
    const sets: string[] = [];
    const values: unknown[] = [];
    const push = (column: string, value: unknown): void => {
      values.push(value);
      sets.push(`${column} = ?${values.length}`);
    };
    if (fields.status !== undefined) push("status", fields.status);
    if (fields.last_price !== undefined) push("last_price", fields.last_price);
    if (fields.ref_price !== undefined) push("ref_price", fields.ref_price);
    if (fields.ref_age_sec !== undefined) push("ref_age_sec", fields.ref_age_sec);
    if (fields.turn !== undefined) push("turn", fields.turn);
    if (fields.deal_id !== undefined) push("deal_id", fields.deal_id);
    if (fields.ended_reason !== undefined) push("ended_reason", fields.ended_reason);
    if (fields.ended_at !== undefined) push("ended_at", fields.ended_at);
    if (sets.length === 0) return;
    values.push(id);
    await this.db.prepare(`UPDATE negotiations SET ${sets.join(", ")} WHERE id = ?${values.length}`).bind(...values).run();
  }

  // --- offers --------------------------------------------------------------
  async insertOffer(row: OfferRow): Promise<void> {
    await this.db
      .prepare(
        "INSERT OR REPLACE INTO offers (negotiation_id, turn, side, action, price, message, source, valid, reason, created_at) " +
          "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10)",
      )
      .bind(
        row.negotiation_id,
        row.turn,
        row.side,
        row.action,
        row.price,
        row.message,
        row.source,
        row.valid,
        row.reason,
        row.created_at,
      )
      .run();
  }

  async listOffers(negotiationId: string): Promise<OfferRow[]> {
    const result = await this.db
      .prepare("SELECT * FROM offers WHERE negotiation_id = ?1 ORDER BY turn ASC")
      .bind(negotiationId)
      .all<OfferRow>();
    return result.results;
  }

  // --- deals ---------------------------------------------------------------
  async insertDeal(row: DealRow): Promise<void> {
    await this.db
      .prepare(
        "INSERT OR IGNORE INTO deals (deal_id, buyer, seller, token, ticker, raw_amount, multiplier, price_usdg, usdg_amount, fee_bps_each, deadline, status, formed_at, payments) " +
          "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14)",
      )
      .bind(
        row.deal_id,
        row.buyer,
        row.seller,
        row.token,
        row.ticker,
        row.raw_amount,
        row.multiplier,
        row.price_usdg,
        row.usdg_amount,
        row.fee_bps_each,
        row.deadline,
        row.status,
        row.formed_at,
        row.payments,
      )
      .run();
  }

  getDeal(dealId: string): Promise<DealRow | null> {
    return this.db.prepare("SELECT * FROM deals WHERE deal_id = ?1").bind(dealId).first<DealRow>();
  }

  getDealByNegotiation(negotiationId: string): Promise<DealRow | null> {
    return this.db
      .prepare(
        "SELECT d.* FROM deals d JOIN negotiations n ON n.deal_id = d.deal_id WHERE n.id = ?1",
      )
      .bind(negotiationId)
      .first<DealRow>();
  }

  getNegotiationByDealId(dealId: string): Promise<NegotiationRow | null> {
    return this.db.prepare("SELECT * FROM negotiations WHERE deal_id = ?1").bind(dealId).first<NegotiationRow>();
  }

  async setDealSignature(dealId: string, role: "buyer" | "seller" | "house", signature: string): Promise<void> {
    const column = role === "buyer" ? "buyer_sig" : role === "seller" ? "seller_sig" : "house_sig";
    await this.db.prepare(`UPDATE deals SET ${column} = ?2 WHERE deal_id = ?1`).bind(dealId, signature).run();
  }

  async setDealStatus(dealId: string, status: string): Promise<void> {
    await this.db.prepare("UPDATE deals SET status = ?2 WHERE deal_id = ?1").bind(dealId, status).run();
  }

  /** Merge one side's authorization in SQL, so two signers at once cannot erase each other. */
  async setDealPayment(dealId: string, role: "buyer" | "seller", paymentJson: string): Promise<void> {
    await this.db
      .prepare("UPDATE deals SET payments = json_set(COALESCE(payments, '{}'), '$.' || ?2, json(?3)) WHERE deal_id = ?1")
      .bind(dealId, role, paymentJson)
      .run();
  }

  async markDealSettled(dealId: string, txHash: string, block: number, feeTotal: string | null, settledAt: number): Promise<void> {
    await this.db
      .prepare(
        "UPDATE deals SET status = 'settled', tx_hash = ?2, \"block\" = ?3, fee_total = ?4, settled_at = ?5 WHERE deal_id = ?1",
      )
      .bind(dealId, txHash, block, feeTotal, settledAt)
      .run();
  }

  async markDealCancelled(dealId: string): Promise<void> {
    await this.db.prepare("UPDATE deals SET status = 'cancelled' WHERE deal_id = ?1").bind(dealId).run();
  }

  async listSettledDeals(limit = 50, offset = 0): Promise<DealRow[]> {
    const result = await this.db
      .prepare("SELECT * FROM deals WHERE status = 'settled' ORDER BY settled_at DESC LIMIT ?1 OFFSET ?2")
      .bind(limit, offset)
      .all<DealRow>();
    return result.results;
  }

  async listDealsPastDeadline(now: number, limit: number): Promise<DealRow[]> {
    const result = await this.db
      .prepare(
        "SELECT * FROM deals WHERE status IN ('awaiting_signatures','awaiting_settlement') AND deadline < ?1 ORDER BY deadline DESC LIMIT ?2",
      )
      .bind(now, limit)
      .all<DealRow>();
    return result.results;
  }

  // --- prices --------------------------------------------------------------
  async getPrice(ticker: string): Promise<PriceRow | null> {
    return this.db.prepare("SELECT * FROM prices WHERE ticker = ?1").bind(ticker).first<PriceRow>();
  }

  async listPrices(): Promise<PriceRow[]> {
    const result = await this.db.prepare("SELECT * FROM prices ORDER BY ticker ASC").all<PriceRow>();
    return result.results;
  }

  async upsertPrice(row: PriceRow): Promise<void> {
    await this.db
      .prepare(
        "INSERT INTO prices (ticker, ref_price, multiplier, source, updated_at, age_sec, token_paused, halted, halt_reason) " +
          "VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9) " +
          "ON CONFLICT(ticker) DO UPDATE SET ref_price=?2, multiplier=?3, source=?4, updated_at=?5, age_sec=?6, token_paused=?7, halted=?8, halt_reason=?9",
      )
      .bind(
        row.ticker,
        row.ref_price,
        row.multiplier,
        row.source,
        row.updated_at,
        row.age_sec,
        row.token_paused,
        row.halted,
        row.halt_reason,
      )
      .run();
  }

  // --- price history (tickers without an on-chain feed) ---------------------
  async recordPricePoint(ticker: string, at: number, price: string): Promise<void> {
    await this.db
      .prepare("INSERT INTO price_points (ticker, at, price) VALUES (?1, ?2, ?3) ON CONFLICT(ticker, at) DO UPDATE SET price=?3")
      .bind(ticker, at, price)
      .run();
  }

  async listPricePoints(ticker: string, since: number): Promise<Array<{ at: number; price: string }>> {
    const result = await this.db
      .prepare("SELECT at, price FROM price_points WHERE ticker = ?1 AND at >= ?2 ORDER BY at")
      .bind(ticker, since)
      .all<{ at: number; price: string }>();
    return result.results ?? [];
  }

  // --- indexer state -------------------------------------------------------
  async getState(key: string): Promise<string | null> {
    const row = await this.db
      .prepare("SELECT value FROM indexer_state WHERE key = ?1")
      .bind(key)
      .first<{ value: string }>();
    return row?.value ?? null;
  }

  async setState(key: string, value: string): Promise<void> {
    await this.db
      .prepare(
        "INSERT INTO indexer_state (key, value) VALUES (?1, ?2) ON CONFLICT(key) DO UPDATE SET value = ?2",
      )
      .bind(key, value)
      .run();
  }
}

export function database(db: D1Database): Database {
  return new Database(db);
}
