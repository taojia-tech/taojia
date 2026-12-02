-- Seed mock reference prices for the testnet worker (no Chainlink feeds on 46630).
-- ref_price is USDG per base share in micro units (6 decimals). multiplier is 18dp.
DELETE FROM prices;
INSERT INTO prices (ticker, ref_price, multiplier, source, updated_at, age_sec, token_paused, halted, halt_reason) VALUES
  ('AAPL',  '351460000', '1000000000000000000', 'mock', strftime('%s','now'), 0, 0, 0, NULL),
  ('NVDA',  '153990000', '1000000000000000000', 'mock', strftime('%s','now'), 0, 0, 0, NULL),
  ('TSLA',  '418690000', '1000000000000000000', 'mock', strftime('%s','now'), 0, 0, 0, NULL),
  ('SPY',   '738550000', '1000000000000000000', 'mock', strftime('%s','now'), 0, 0, 0, NULL),
  ('QQQ',   '665000000', '1000000000000000000', 'mock', strftime('%s','now'), 0, 0, 0, NULL),
  ('MSFT',  '477070000', '1000000000000000000', 'mock', strftime('%s','now'), 0, 0, 0, NULL),
  ('GOOGL', '294740000', '1000000000000000000', 'mock', strftime('%s','now'), 0, 0, 0, NULL),
  ('AMZN',  '262340000', '1000000000000000000', 'mock', strftime('%s','now'), 0, 0, 0, NULL),
  ('META',  '641340000', '1000000000000000000', 'mock', strftime('%s','now'), 0, 0, 0, NULL),
  ('SPCX',  '135210000', '1000000000000000000', 'mock', strftime('%s','now'), 0, 0, 0, NULL),
  ('ANT',   '107380000', '1000000000000000000', 'mock', strftime('%s','now'), 0, 0, 0, NULL);