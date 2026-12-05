# Taojia — Elysium Implementation Plan

Dec 3, 2026. Migrasi dari Robinhood Chain ke **Elysium testnet** (Kinetiq Arbitrum Orbit L2 di Hyperliquid), **chain 99801**, gas **HYPE**. Kontrak dan settlement atomik sama; Stock Token & USDG memakai mock (tidak ada Chainlink di Elysium).

## Fakta terverifikasi
- chainId **99801**, RPC `https://testnet-rpc.elysium.kinetiq.xyz`, gas **HYPE**.
- Cancun (TSTORE/MCOPY) + Permit2 / CREATE2 / Multicall3 kanonik ada (profil `elysium_testnet` di BELL).
- Dana deploy: 0.02 HYPE dari key `LP_TEST_PRIVATE_KEY` BELL (`0xf378…`) ke deployer Taojia `0xc97ADA1cB279724dA61BF51419CD1F8E34145D39` (tx `0xb5d402c8…`).
- Tidak ada Chainlink → harga di-seed ke D1 (`source=mock`).

## Langkah
1. **Kontrak** — deploy MockUSDG + 11 MockStockToken + `TaojiaSettlement` (admin = deployer testnet), allowlist 11/11, mint ke deployer & house. Manifest `evidence/deploy/elysium-99801-settlement.json`. (script `DeployTaojiaTestnet.s.sol` diizinkan untuk 99801)
2. **E2E settle** — buyer/seller testnet, `settle()` on-chain, cek delta saldo.
3. **Worker** — `taojia-elysium` + D1 `taojia-elysium` + secret + seed harga mock; `GEOFENCE_DISABLED=true`.
4. **Web** — `taojia-web-elysium` (env `NEXT_PUBLIC_CHAIN_ID=99801`, RPC Elysium, USDG mock, `REGISTRY`=proxy, `TOKENS_JSON` mock).
5. **Negosiasi E2E** — SIWE → 2 mandat → agent → tanda tangan → settle (dan mode `--house`).
6. **Docs + evidence**.

## Definisi selesai
- Deploy sukses + verifikasi (allowlist 11/11, saldo mock).
- E2E `settle()` delta tepat & residual 0.
- Worker/web live di Elysium, `/tokens` chainId 99801 dengan harga mock.
- Negosiasi + deal lawan house sukses di Elysium.
- `docs/` diperbarui (runbook + deployments).

## Catatan
- Fork/opcode: gunakan `evm_version = cancun` (Elysium mendukung).
- Gas: ukur `settle()` di Elysium (HYPE) dan catat.
- Mainnet Elysium di luar scope; ini testnet.

## Status implementasi (3 Des 2026) — SELESAI
- **Kontrak** (99801): proxy `0x446b05957a5f59152414ef9cb4ea40bc9b11dc58`, impl `0xfee52a2d486f7f99ab8c417bf1faff339a18b335`, MockUSDG `0xce82b6116ac7e2cef5c73c9e551f8848530c6908`, 11 mock stock. Manifest `evidence/deploy/elysium-99801-settlement.json`.
- **E2E settle** langsung: tx `0xb4f64c28…98b1`, gas **231.734**, delta tepat, residual 0 (`evidence/e2e/elysium-deal.json`).
- **Worker**: `https://taojia-elysium.asysyifaq25.workers.dev` (D1 `taojia-elysium`, harga mock di-seed, `/tokens` chainId 99801).
- **Web**: `https://taojia-web-elysium.asysyifaq25.workers.dev`.
- **Negosiasi E2E**: deal `0x38aa700e…`, settle `0x9cce301d…`, gas **231.746**; **house**: settle `0xc42270fe…`, gas **197.570** (`evidence/e2e/negotiation-human-99801.json`, `negotiation-house-99801.json`).
- Gas HYPE: deploy ~0.0018 HYPE dari 0.02 yang di-TF dari key BELL `LP_TEST_PRIVATE_KEY`.