# Deployments

## Mainnet — Robinhood Chain 4663
| Item | Nilai | Status |
|---|---|---|
| Settlement proxy (UUPS) | — | **belum** (butuh wallet/`TAOJIA_ADMIN_SAFE`/ETH milik owner) |
| Worker | `https://taojia.asysyifaq25.workers.dev` | deployed (dengan config mainnet) |
| Web | `https://taojia-web.asysyifaq25.workers.dev` | deployed (build mainnet) |
| D1 | `taojia` (`4f4ca95c-6557-42e3-904c-714aa5cd67e7`) | migrasi ✅ |
| Cron | `* * * * *` (harga tiap menit, indexer tiap 5 menit) | ✅ (native cron) |

## Testnet — Robinhood Chain 46630 (final, 2 Des 2026)
| Item | Nilai |
|---|---|
| Settlement proxy | `0xe628ebc6180e136e36d812575f2ffc46e2ccffdd` |
| Implementation | `0x8d825663b546ad78bdf0bcf96bb7a9020df8968c` |
| MockUSDG (6dp) | `0x86d3d67889905aebc137c758cdf8474a8546f636` |
| Mock stocks | tAAPL `0x2340…d9c7` · tNVDA `0xbe1f…9561` · tTSLA `0x647a…1ea4` · tSPY `0xb84a…137b` · tQQQ `0xac9c…c66f` · tMSFT `0xbf7c…040d` · tGOOGL `0x5ea5…63ce` · tAMZN `0xe0a9…c8c8` · tMETA `0x4a97…752a` · tSPCX `0x5729…e5a` · tANT `0xa9ec…53ec` |
| Admin | testnetDeployer (testnet); allowlist 11/11 |
| Worker | `https://taojia-testnet.asysyifaq25.workers.dev` |
| Web | `https://taojia-web-testnet.asysyifaq25.workers.dev` |
| D1 | `taojia-testnet` (`9708146c-ddf8-417b-899e-6fe72fc20c55`) |
| Secrets | SESSION_SECRET, RESERVE_ENC_KEY, HOUSE_PRIVATE_KEY, GEMINI_KEYS ✅ |
| Price | mock di-seed ke D1 (`source=mock`) |

Manifest otoritatif: `evidence/deploy/testnet-46630-settlement.json`.
Wallet testnet: lihat `docs/RUNBOOK-TESTNET.md` (private key hanya di `contracts/.secrets/wallets.json`).

## Catatan
- Cron trigger akun sudah 5/5 → Taojia mainnet pakai 1 slot (hasil merge cron `keuangan-bot`); worker testnet **tanpa cron** (harga di-seed).
- `SETTLEMENT_ADDRESS` worker mainnet masih placeholder sampai deploy mainnet.

## Elysium Testnet — 99801 (3 Des 2026)
| Item | Nilai |
|---|---|
| Settlement proxy | `0x446b05957a5f59152414ef9cb4ea40bc9b11dc58` |
| Implementation | `0xfee52a2d486f7f99ab8c417bf1faff339a18b335` |
| MockUSDG (6dp) | `0xce82b6116ac7e2cef5c73c9e551f8848530c6908` |
| Mock stocks | 11 (tAAPL…tANT), lihat `evidence/deploy/elysium-99801-settlement.json` |
| Worker | `https://taojia-elysium.asysyifaq25.workers.dev` |
| Web | `https://taojia-web-elysium.asysyifaq25.workers.dev` |
| D1 | `taojia-elysium` (`0e4b144f-03e2-4092-8066-7e4d5849e16c`) |
| RPC / gas | `https://testnet-rpc.elysium.kinetiq.xyz` / HYPE |
| Bukti | `evidence/e2e/elysium-deal.json`, `negotiation-human-99801.json`, `negotiation-house-99801.json` |