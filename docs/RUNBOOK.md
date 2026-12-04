# Runbook — satu deployment aktif (Robinhood Chain testnet 46630)

Satu jaringan aktif, dikonfigurasi di `config/chain.json`. Pindah jaringan nanti = ubah file itu.
Langkah bertanda `[OWNER]` butuh tindakan/rahasia milik pemilik; sisanya sudah dieksekusi.
Pola mengikuti BELL: env-loader + runner `forge script` (simulasi default, `--broadcast` eksplisit).

## 0. Prasyarat
- Akses jaringan ke Robinhood Sepolia RPC (`robinhood-sepolia-rpc.publicnode.com`) dan Cloudflare Workers.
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
URL: `https://api.taojia.asifaq.com` (`https://taojia.asysyifaq25.workers.dev` juga aktif) · `SIWE_DOMAIN=taojia.asifaq.com`.

## 4. Web kanonik (`taojia-web`)
`deploy-web.mjs` membaca `config/chain.json` lalu build + deploy:
```
node scripts/deploy/deploy-web.mjs
```
URL: `https://taojia.asifaq.com` (`https://taojia-web.asysyifaq25.workers.dev` juga aktif).

## 5. Auto-deploy `[OWNER]`
Push ke `main` memicu `.github/workflows/deploy.yml` (verify selalu jalan; deploy hanya jika
Actions secrets tersedia). Tambahkan di **Settings → Secrets and variables → Actions**:
- Secret `CLOUDFLARE_API_TOKEN`
- Secret `CLOUDFLARE_ACCOUNT_ID`

Selama rahasia ini belum ada, job deploy di-skip otomatis (verifikasi tetap hijau). Jangan menyalin
token dari proyek lain atau menaruh nilai rahasia di repo/chat.

## 6. Uji alur penuh di browser
1. Buka web → connect wallet → ganti jaringan ke chainId aktif (46630).
2. Login SIWE, centang atestasi non-US-person.
3. Buat mandat (reserve rahasia), tunggu pencocokan; lawan bisa agent rumah.
4. Tandatangani `Deal` EIP-712 + permit/3009 di halaman Persetujuan.
5. Kirim `settle()` dari wallet → cek di explorer.

> E2E produksi memakai injected test wallet dan sudah mengirim settlement testnet dari UI.
> Bukti dan hasil terakhir ada di `docs/VERIFICATION.md` §17. Untuk mengulang browser run:
> `node scripts/e2e/browser-negotiation.mjs` (butuh wallet testnet lokal yang di-ignore).

## 7. RPC testnet
Web dan Worker memakai `https://robinhood-sepolia-rpc.publicnode.com`. Config ini sudah
divalidasi dengan `pnpm check:config` (61 pemeriksaan onchain). Bila endpoint berubah,
ubah `config/chain.json` dan konfigurasi RPC Worker, lalu build/deploy web dan Worker testnet.

## 8. Seed ulang harga mock (opsional)
Bila `updated_at` harga jadi tua (>24 jam):
```
cd apps/worker && wrangler d1 execute taojia-testnet --remote --config wrangler.toml --file seed/testnet-prices.sql
```

## 9. Rollback
- Worker: `wrangler rollback --name taojia` / `--name taojia-web`.
- Kontrak: `setPaused(true)` oleh admin (di jaringan ini admin = deployer).
