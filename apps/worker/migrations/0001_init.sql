-- Taojia D1 schema (Plan section 8). Migration 0001.
-- Reserve is NEVER stored in plaintext: `mandates.reserve_enc` is AES-GCM ciphertext.
-- Amounts are stored as decimal strings (SQLite INTEGER is 64-bit signed; raw uint256
-- amounts and 6dp micro prices need more range than that, so TEXT is used).

CREATE TABLE IF NOT EXISTS users (
  address         TEXT PRIMARY KEY,          -- checksummed EVM address
  created_at      INTEGER NOT NULL,
  attested_non_us INTEGER NOT NULL DEFAULT 0,
  attested_at     INTEGER
);

CREATE TABLE IF NOT EXISTS mandates (
  id             TEXT PRIMARY KEY,
  owner          TEXT NOT NULL,
  ticker         TEXT NOT NULL,
  side           TEXT NOT NULL CHECK (side IN ('buyer','seller')),
  qty_raw        TEXT NOT NULL,              -- uint256 base units (18dp token decimals)
  min_fill_pct   INTEGER NOT NULL DEFAULT 50,
  target_price   TEXT,                        -- optional public target, 6dp USDG/share
  reserve_enc    TEXT NOT NULL,               -- AES-GCM ciphertext, never logged
  expires_at     INTEGER,
  style          TEXT,
  status         TEXT NOT NULL,               -- open | negotiating | filled | cancelled | expired
  negotiation_id TEXT,
  created_at     INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_mandates_owner ON mandates (owner);
CREATE INDEX IF NOT EXISTS idx_mandates_ticker_status ON mandates (ticker, status);

CREATE TABLE IF NOT EXISTS negotiations (
  id            TEXT PRIMARY KEY,
  buyer         TEXT NOT NULL,
  seller        TEXT NOT NULL,
  ticker        TEXT NOT NULL,
  buyer_mandate TEXT,
  seller_mandate TEXT,
  status        TEXT NOT NULL,                -- active | awaiting_signatures | awaiting_settlement | settled | failed | cancelled
  last_price    TEXT,
  ref_price     TEXT,
  ref_age_sec   INTEGER,
  turn          INTEGER NOT NULL DEFAULT 0,
  deal_id       TEXT,
  ended_reason  TEXT,
  created_at    INTEGER NOT NULL,
  ended_at      INTEGER
);
CREATE INDEX IF NOT EXISTS idx_negotiations_buyer ON negotiations (buyer);
CREATE INDEX IF NOT EXISTS idx_negotiations_seller ON negotiations (seller);

CREATE TABLE IF NOT EXISTS offers (
  negotiation_id TEXT NOT NULL,
  turn           INTEGER NOT NULL,
  side           TEXT NOT NULL,
  action         TEXT NOT NULL,
  price          TEXT,
  message        TEXT,
  source         TEXT,                        -- llm | code | house
  valid          INTEGER NOT NULL,
  reason         TEXT,
  created_at     INTEGER NOT NULL,
  PRIMARY KEY (negotiation_id, turn)
);

CREATE TABLE IF NOT EXISTS deals (
  deal_id        TEXT PRIMARY KEY,            -- EIP-712 bytes32 deal id
  tx_hash        TEXT,
  block          INTEGER,
  buyer          TEXT NOT NULL,
  seller         TEXT NOT NULL,
  token          TEXT NOT NULL,
  ticker         TEXT,
  raw_amount     TEXT NOT NULL,
  multiplier     TEXT NOT NULL,
  price_usdg     TEXT NOT NULL,
  usdg_amount    TEXT NOT NULL,
  fee_bps_each   INTEGER NOT NULL,
  fee_total      TEXT,
  deadline       INTEGER NOT NULL,
  status         TEXT NOT NULL,               -- awaiting_signatures | awaiting_settlement | settled | cancelled | expired
  buyer_sig      TEXT,
  seller_sig     TEXT,
  house_sig      TEXT,
  payments       TEXT,
  formed_at      INTEGER,
  settled_at     INTEGER
);
CREATE INDEX IF NOT EXISTS idx_deals_status ON deals (status);

CREATE TABLE IF NOT EXISTS prices (
  ticker        TEXT PRIMARY KEY,
  ref_price     TEXT,                          -- 6dp USDG per raw share
  multiplier    TEXT,                          -- uint256 1e18
  source        TEXT,                          -- chainlink | robinhoodApi
  updated_at    INTEGER,
  age_sec       INTEGER,
  token_paused  INTEGER NOT NULL DEFAULT 0,
  halted        INTEGER NOT NULL DEFAULT 0,
  halt_reason   TEXT
);

CREATE TABLE IF NOT EXISTS indexer_state (
  key   TEXT PRIMARY KEY,
  value TEXT
);

CREATE TABLE IF NOT EXISTS auth_nonces (
  nonce      TEXT PRIMARY KEY,
  address    TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  used       INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS sessions (
  id         TEXT PRIMARY KEY,
  address    TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
