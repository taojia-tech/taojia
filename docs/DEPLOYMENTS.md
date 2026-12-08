# Deployments

## Deployment aktif (kanonik)

Satu jaringan aktif: **Robinhood Chain testnet, chainId 46630**.
Sumber konfigurasi tunggal: `config/chain.json` (generik — pindah jaringan = ubah file ini, bukan ganti nama Worker).
Kontrak deploy tetap **manual**; kode (Worker + web) deploy otomatis dari push ke `main` (lihat `.github/workflows/deploy.yml`).

| Item | Nilai |
|---|---|
| API Worker | `taojia` → `https://taojia.asysyifaq25.workers.dev` |
| Web Worker | `taojia-web` → `https://taojia-web.asysyifaq25.workers.dev` |
| D1 | `taojia-testnet` (`9708146c-ddf8-417b-899e-6fe72fc20c55`) |
| Kontrak | Settlement proxy `0xe628ebc6180e136e36d812575f2ffc46e2ccffdd` (impl V2 `0x2e8189eec081a5b7f3c0fbc490e7f27ceba75066`) |
| USDG (mock, 6dp) | `0x86d3d67889905aebc137c758cdf8474a8546f636` |
| Mock stocks | tAAPL `0x2340…d9c7` · tNVDA `0xbe1f…9561` · tTSLA `0x647a…1ea4` · tSPY `0xb84a…137b` · tQQQ `0xac9c…c66f` · tMSFT `0xbf7c…040d` · tGOOGL `0x5ea5…63ce` · tAMZN `0xe0a9…c8c8` · tMETA `0x4a97…752a` · tSPCX `0x5729…e5a` · tANT `0xa9ec…53ec` |
| Admin | testnetDeployer (`0xc97ADA1cB279724dA61BF51419CD1F8E34145D39`); allowlist 11/11 |
| Harga | di-seed ke D1 (`source=mock`); tidak ada Chainlink di jaringan ini |
| Secrets Worker | SESSION_SECRET, RESERVE_ENC_KEY, HOUSE_PRIVATE_KEY, GEMINI_KEYS ✅ |
| RPC testnet | `https://robinhood-sepolia-rpc.publicnode.com` (61 kontrak/token checks pass) |
| Latest Worker version | `64f9190e-cbc0-4118-a7a3-e803b99cb481` (deploy manual 5 Des) |
| Latest web version | `3cab22b9-04db-4334-b623-ce55f5875242` (deploy manual 5 Des) |

Manifest otoritatif: `evidence/deploy/testnet-46630-settlement.json`.
Wallet & langkah operator: `docs/RUNBOOK.md`.
E2E live browser and settlement proof: `docs/VERIFICATION.md` §17.

## Deploy

Kontrak (manual, dry-run default; profil harus cocok dengan chainId di `config/chain.json`):
```
pnpm run deploy:settlement:testnet              # simulasi
pnpm run deploy:settlement:testnet:broadcast    # kirim
```

Kode (atau otomatis via CI pada push ke `main`):
```
node scripts/deploy/deploy-worker.mjs   # deploy Worker API kanonik
node scripts/deploy/deploy-web.mjs      # build + deploy web kanonik
```

Testnet adalah demo terbuka tanpa pembatasan negara dan tanpa atestasi non-US (`ATTESTATION_REQUIRED = "false"` di `apps/worker/wrangler.toml`). Atas instruksi pemilik, seluruh geoblok IP dan daftar pemblokiran negara dihapus dari kode untuk semua profil (tidak ada negara mana pun yang diblokir); atestasi mandiri non-US tetap aktif pada profil mainnet. Perubahan ini menggantikan mitigasi wilayah di Brief/Plan awal dan bukan validasi legalitas penawaran ke semua negara.

## Mainnet (live, domain utama)
CI (`.github/workflows/deploy.yml`) men-deploy Worker dan web mainnet, termasuk migrasi D1, pada setiap push ke `main` yang lolos verifikasi; kontrak tidak di-deploy oleh CI. Testnet tidak lagi di-deploy otomatis.

Web https://taojia.asifaq.com dan API https://api.taojia.asifaq.com sejak 7 Des 2026. Testnet pindah ke https://testnet.taojia.asifaq.com dan https://api-testnet.taojia.asifaq.com (SIWE_DOMAIN `testnet.taojia.asifaq.com`).
Chain 4663. Kontrak di-deploy 7 Des 2026 dan lolos `pnpm run mainnet:verify` (bukti: `evidence/deploy/mainnet-4663-settlement.json`, `evidence/deploy/mainnet-4663-verify.json`).

| Komponen | Alamat |
|---|---|
| Settlement (proxy) | `0xdb329cdbe1ff53665310f31fc2da242a7b373b1d` |
| Implementation | `0x08fa30b764c530dbd356c97b1ae140cfcb24d979` |
| Admin (Safe 2-of-3) | `0xd12EF276d817004C35ABd3f080d5B611eB9854BC` |
| USDG | `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168` |

Worker `taojia-mainnet` (https://api.taojia.asifaq.com, D1 `taojia-mainnet`) dan web `taojia-web-mainnet` (https://taojia.asifaq.com) di-deploy 7 Des 2026. `/tokens` menampilkan 11 ticker dengan harga chainlink atau robinhoodApi, tanpa mock. House desk menunggu secret `HOUSE_PRIVATE_KEY` (belum diisi per 8 Des 2026). Source settlement (implementation dan proxy) terverifikasi exact match di Blockscout sejak 8 Des 2026, lewat Sourcify (API Blockscout menolak kiriman otomatis).

## Arsip (non-aktif)

Worker dan web untuk profil `*-testnet` dan `*-elysium` sudah **dihapus**. Database D1 `taojia`
(`4f4ca95c-6557-42e3-904c-714aa5cd67e7`) dan `taojia-elysium`
(`0e4b144f-03e2-4092-8066-7e4d5849e16c`) disimpan sebagai backup, tidak dipakai.

Riwayat lengkap per jaringan ada di `docs/VERIFICATION.md` dan `evidence/`.
