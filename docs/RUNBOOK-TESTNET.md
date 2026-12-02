# Runbook — Testnet (Robinhood Chain 46630)

Semua langkah di bawah **sudah dieksekusi** pada 2 Des 2026 kecuali yang ditandai `[OWNER]`.
Pola mengikuti BELL: env-loader + runner `forge script` (simulasi default, `--broadcast` eksplisit).

## 0. Prasyarat
- VPN aktif (DNS ISP memblok `rpc.testnet.chain.robinhood.com` dan `*.workers.dev`).
- `pnpm install` (Node 24, pnpm 9.15), `forge` via `@foundry-rs/forge-win32-amd64`.
- `wrangler login` (akun Cloudflare pemilik).

## 1. Wallet testnet (sudah digenerate)
`contracts/.secrets/wallets.json` (git-ignored):
| Nama | Alamat |
|---|---|
| testnetDeployer | `0xc97ADA1cB279724dA61BF51419CD1F8E34145D39` |
| testnetHouse | `0x10179151638989F21a416C042fcb37DEB5694abd` |
| testnetTreasury | `0xD552ee236c891D25b265C9D056100fD7ae2EbDEb` |

Faucet ETH dikirim ke **testnetDeployer** (0.01 ETH cukup; biaya deploy ~0.0011 ETH).

## 2. Deploy kontrak + mock (sudah selesai)
```
pnpm run deploy:settlement:testnet              # simulasi
pnpm run deploy:settlement:testnet:broadcast    # kirim
```
Hasil: `evidence/deploy/testnet-46630-settlement.json`
- Settlement proxy `0xe628ebc6180e136e36d812575f2ffc46e2ccffdd`
- MockUSDG `0x86d3d67889905aebc137c758cdf8474a8546f636`
- 11 mock stock `tAAPL…tANT` (lihat manifest)

Verifikasi onchain:
```
node scripts/verify-testnet-deploy.mjs
```

## 3. E2E settle (sudah selesai)
```
node scripts/e2e/testnet-deal.mjs
```
Bukti: `evidence/e2e/testnet-deal.json` — semua delta saldo tepat, residual 0, gas **231.734**.

## 3b. Deal lawan agent rumah
```
node scripts/e2e/testnet-negotiation.mjs --house
```
Sisi jual = wallet `HOUSE_PRIVATE_KEY`. Notional wajib ≤ `maxDealUsd` (100 USD): 1 share AAPL (~351) ditolak `DealTooLarge`, jadi pakai 0.2 share (~70). House hanya menandatangani; buyer mengirim `settle()`. Bukti: `evidence/e2e/testnet-negotiation-house.json`.

## 4. Worker testnet (sudah selesai)
- D1: `taojia-testnet` (`9708146c-ddf8-417b-899e-6fe72fc20c55`), migrasi diterapkan.
- Deploy (swap config otomatis + restore):
```
node scripts/deploy/deploy-worker-testnet.mjs
```
- Secrets (sudah di-push dari `apps/worker/.dev.vars`):
```
cd apps/worker
wrangler secret bulk .dev.vars --name taojia-testnet
```
- Harga mock (tidak ada Chainlink di testnet):
```
wrangler d1 execute taojia-testnet --remote --config wrangler.testnet.toml --file seed/testnet-prices.sql
```
- URL: `https://taojia-testnet.asysyifaq25.workers.dev`

## 5. Web testnet (sudah selesai)
Build dengan env testnet, lalu deploy Worker terpisah:
```
cd apps/web
$env:NEXT_PUBLIC_API_BASE="https://taojia-testnet.asysyifaq25.workers.dev"
$env:NEXT_PUBLIC_CHAIN_ID="46630"
$env:NEXT_PUBLIC_RPC_URL="https://rpc.testnet.chain.robinhood.com"
$env:NEXT_PUBLIC_EXPLORER="https://explorer.testnet.chain.robinhood.com"
$env:NEXT_PUBLIC_USDG_ADDRESS="0x86d3d67889905aebc137c758cdf8474a8546f636"
$env:NEXT_PUBLIC_REGISTRY="0xe628ebc6180e136e36d812575f2ffc46e2ccffdd"
$env:NEXT_PUBLIC_TOKENS_JSON='<11 mock tokens JSON>'
pnpm exec opennextjs-cloudflare build
pnpm exec wrangler deploy --config wrangler.testnet.jsonc
```
- URL: `https://taojia-web-testnet.asysyifaq25.workers.dev`
- CORS/SIWE: `SIWE_DOMAIN` di worker testnet = `taojia-web-testnet.asysyifaq25.workers.dev`.

## 6. Uji alur penuh di browser `[OWNER]`
Butuh wallet (MetaMask) berisi key testnetDeployer/house dan saldo mock:
1. Buka web testnet → connect wallet → ganti jaringan ke chain 46630 (tombol ganti jaringan).
2. Login SIWE, centang atestasi non-US-person.
3. Buat mandat (reserve rahasia), tunggu pencocokan; house agent = lawan.
4. Tandatangani `Deal` EIP-712 + permit/3009 di halaman Persetujuan.
5. Kirim `settle()` dari wallet → cek di explorer testnet.

> Catatan: langkah 6 tidak diotomatisasi (butuh tanda tangan wallet manusia). Jalur kontraknya
> sudah dibuktikan oleh `scripts/e2e/testnet-deal.mjs`.

## 7. Seed ulang harga mock (opsional)
Harga mock perlu di-seed ulang bila `updated_at` jadi tua (>24 jam):
```
cd apps/worker
wrangler d1 execute taojia-testnet --remote --config wrangler.testnet.toml --file seed/testnet-prices.sql
```

## 8. Rollback
- Worker: `wrangler rollback --name taojia-testnet` / `--name taojia-web-testnet`.
- Kontrak: `setPaused(true)` oleh admin (di testnet admin = deployer).

## 9. Elysium testnet (99801, 3 Des 2026)
```
# deploy mocks + settlement (dry-run default)
node scripts/deploy/deploy-elysium.mjs
node scripts/deploy/deploy-elysium.mjs --broadcast

# worker + D1 + secrets + seed harga mock
node scripts/deploy/deploy-worker-elysium.mjs
cd apps/worker && wrangler secret bulk .dev.vars --name taojia-elysium
wrangler d1 execute taojia-elysium --remote --config wrangler.elysium.toml --file seed/testnet-prices.sql

# E2E (kontrak + negosiasi + house)
$env:TAOJIA_RPC="https://testnet-rpc.elysium.kinetiq.xyz"; $env:TAOJIA_CHAIN_ID="99801"; $env:TAOJIA_MANIFEST="evidence/deploy/elysium-99801-settlement.json"
node scripts/e2e/testnet-deal.mjs
$env:TAOJIA_API="https://taojia-elysium.asysyifaq25.workers.dev"
node scripts/e2e/testnet-negotiation.mjs
node scripts/e2e/testnet-negotiation.mjs --house
```
Web: build dengan `NEXT_PUBLIC_CHAIN_ID=99801`, RPC Elysium, USDG mock, `NEXT_PUBLIC_REGISTRY`=proxy, `NEXT_PUBLIC_TOKENS_JSON` mock; deploy `wrangler deploy --config wrangler.elysium.jsonc`.