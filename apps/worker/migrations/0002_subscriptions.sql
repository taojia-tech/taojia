-- USDG-paid premium access. A transaction hash can activate only one account.
CREATE TABLE IF NOT EXISTS subscriptions (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  owner       TEXT NOT NULL,
  tx_hash     TEXT NOT NULL UNIQUE,
  paid_usdg   TEXT NOT NULL,
  starts_at   INTEGER NOT NULL,
  expires_at  INTEGER NOT NULL,
  created_at  INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_subscriptions_owner_expiry ON subscriptions (owner, expires_at DESC);
