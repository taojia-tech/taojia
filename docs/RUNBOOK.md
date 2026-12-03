# Runbook — satu deployment aktif (Robinhood Chain testnet 46630)

Satu jaringan aktif, dikonfigurasi di `config/chain.json`. Pindah jaringan nanti = ubah file itu.
Langkah bertanda `[OWNER]` butuh tindakan/rahasia milik pemilik; sisanya sudah dieksekusi.
Pola mengikuti BELL: env-loader + runner `forge script` (simulasi default, `--broadcast` eksplisit).

## 0. Prasyarat
- VPN aktif (DNS ISP memblok `rpc.testnet.chain.robinhood.com` dan `*.workers.dev`).
- `pnpm install` (Node 24, pnpm 9.15), `forge` via `@foundry-rs/forge-win32-amd64`.
- `wrangler login` (akun Cloudflare pemilik).

## 1. Wallet `[OWNER]`
`contracts/.secrets/wallets.json` (git-ignored) berisi `testnetDeployer`, `testnetHouse`, `testnetTreasury`.
Faucet ETH dikirim ke deployer (0.01 ETH cukup; biaya deploy ~0.0011 ETH).

## 2. Kontrak + mock (manual, sudah selesai)
```
pnpm run deploy:settlement:testnet              # simulasi
pnpm run deploy:settlement:testnet:broadcast    # kirim
node scripts/verify-testnet-deploy.mjs
```
Hasil di `evidence/deploy/testnet-46630-settlement.json`: settlement proxy
`0xe628ebc6180e136e36d812575f2ffc46e2ccffdd`, MockUSDG `0x86d3d67889905aebc137c758cdf8474a8546f636`, 11 mock stock `tAAPL…tANT`.

## 3. Worker API kanonik (`taojia`)
D1: `taojia-testnet` (`9708146c-ddf8-417b-899e-6fe72fc20c55`).
```
node scripts/deploy/deploy-worker.mjs
# secrets (dari apps/worker/.dev.vars, git-ignored)
cd apps/worker && wrangler secret bulk .dev.vars --name taojia
# harga mock (tidak ada Chainlink di jaringan ini)
wrangler d1 execute taojia-testnet --remote --config wrangler.toml --file seed/testnet-prices.sql
```
URL: `https://taojia.asysyifaq25.workers.dev` · `SIWE_DOMAIN=taojia-web.asysyifaq25.workers.dev`.

## 4. Web kanonik (`taojia-web`)
`deploy-web.mjs` membaca `config/chain.json` lalu build + deploy:
```
node scripts/deploy/deploy-web.mjs
```
URL: `https://taojia-web.asysyifaq25.workers.dev`.

## 5. Auto-deploy `[OWNER]`
Push ke `main` memicu `.github/workflows/deploy.yml` (verify selalu jalan; deploy hanya jika
Actions secrets tersedia). Tambahkan di **Settings → Secrets and variables → Actions**:
- Secret `CLOUDFLARE_API_TOKEN`
- Secret `CLOUDFLARE_ACCOUNT_ID`

Selama rahasia ini belum ada, job deploy di-skip otomatis (verifikasi tetap hijau). Jangan menyalin
token dari proyek lain atau menaruh nilai rahasia di repo/chat.

## 6. Uji alur penuh di browser `[OWNER]`
1. Buka web → connect wallet → ganti jaringan ke chainId aktif (46630).
2. Login SIWE, centang atestasi non-US-person.
3. Buat mandat (reserve rahasia), tunggu pencocokan; lawan bisa agent rumah.
4. Tandatangani `Deal` EIP-712 + permit/3009 di halaman Persetujuan.
5. Kirim `settle()` dari wallet → cek di explorer.

> Langkah ini tidak diotomatisasi (butuh tanda tangan wallet manusia); jalur kontraknya sudah
> dibuktikan `scripts/e2e/testnet-deal.mjs` dan `scripts/e2e/testnet-negotiation.mjs`.

## 7. Seed ulang harga mock (opsional)
Bila `updated_at` harga jadi tua (>24 jam):
```
cd apps/worker && wrangler d1 execute taojia-testnet --remote --config wrangler.toml --file seed/testnet-prices.sql
```

## 8. Rollback
- Worker: `wrangler rollback --name taojia` / `--name taojia-web`.
- Kontrak: `setPaused(true)` oleh admin (di jaringan ini admin = deployer).
