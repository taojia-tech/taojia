INSERT INTO indexer_state (key, value) VALUES ('last_block', '160292900')
  ON CONFLICT(key) DO UPDATE SET value = excluded.value;
