-- Sampled reference prices for tickers without an on-chain feed (candle history).
CREATE TABLE IF NOT EXISTS price_points (
  ticker TEXT    NOT NULL,
  at     INTEGER NOT NULL,
  price  TEXT    NOT NULL,                      -- 6dp USDG per raw share
  PRIMARY KEY (ticker, at)
);
