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
node scripts/verify/verify-testnet-deploy.mjs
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
URL: `https://api-testnet.taojia.asifaq.com` (`https://taojia.asysyifaq25.workers.dev` juga aktif) · `SIWE_DOMAIN=testnet.taojia.asifaq.com`.

## 4. Web kanonik (`taojia-web`)
`deploy-web.mjs` membaca `config/chain.json` lalu build + deploy:
```
node scripts/deploy/deploy-web.mjs
```
URL: `https://testnet.taojia.asifaq.com` (`https://taojia-web.asysyifaq25.workers.dev` juga aktif).

## 5. Auto-deploy `[OWNER]`
Push ke `main` memicu `.github/workflows/deploy.yml` (verify selalu jalan; deploy hanya jika
Actions secrets tersedia). Tambahkan di **Settings → Secrets and variables → Actions**:
- Secret `CLOUDFLARE_API_TOKEN`
- Secret `CLOUDFLARE_ACCOUNT_ID`

Selama rahasia ini belum ada, job deploy di-skip otomatis (verifikasi tetap hijau). Jangan menyalin
token dari proyek lain atau menaruh nilai rahasia di repo/chat.

## 6. Uji alur penuh di browser (sendirian, lawan house)
1. Ambil ETH testnet untuk gas di https://faucet.testnet.chain.robinhood.com/.
2. Buka https://testnet.taojia.asifaq.com/settings → connect wallet (chain 46630) → Sign in → atestasi non-US.
3. Di panel **Testnet faucet**: mint USDG (untuk beli) atau stock token (untuk jual).
4. New mandate: ticker selain ANT, ukuran ≤ 100 USDG (mis. 0.2 share), reserve sedikit di atas referensi (beli) atau di bawahnya (jual).
5. Buka transkrip, tunggu deal (sekitar 1 menit), buka Approval → Sign deal → Send settle() dalam 15 menit.

Otomatis dengan wallet baru (deployer hanya menalangi sedikit gas):
```
node scripts/e2e/house-solo.mjs     # API + on-chain, dua arah
node scripts/e2e/browser-solo.mjs   # UI live di Chromium headless
```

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
