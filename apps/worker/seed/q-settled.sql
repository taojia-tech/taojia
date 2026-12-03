SELECT deal_id, status, "block" AS blk, tx_hash FROM deals WHERE status = 'settled' ORDER BY settled_at DESC LIMIT 5;
