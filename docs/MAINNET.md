# Runbook mainnet — Robinhood Chain 4663

Status per 7 Des 2026: **Safe, kontrak, Worker, dan web sudah live di mainnet (https://taojia.asifaq.com). Source kontrak sudah terverifikasi di Blockscout (8 Des 2026). Tersisa: deal pertama dari dua wallet.** Testnet tetap jalan terpisah.

## Yang disiapkan owner
| Kebutuhan | Keterangan |
|---|---|
| 3 alamat owner Safe | Wallet berbeda, sebaiknya salah satunya hardware wallet. Threshold 2 |
| Alamat treasury | Penerima fee; bukan wallet deployer |
| Wallet deployer baru | Private key hanya ditulis ke `contracts/.env` di mesin owner |
| ETH di chain 4663 | **0,002 ETH** ke deployer sudah longgar (simulasi deploy: ~0,00035 ETH termasuk buffer gas 3x, ditambah pembuatan Safe) |
| Untuk deal pertama | Dua wallet: pembeli dengan beberapa USDG + sedikit ETH gas, penjual dengan sedikit Stock Token |
| Gemini | Key dari project Google berbeda bila ingin kuota lebih |

## Konfigurasi (`contracts/.env`)
```
RH_MAINNET_RPC_PRIMARY=https://robinhood-rpc.publicnode.com
RH_MAINNET_DEPLOYER_PRIVATE_KEY=
TAOJIA_SAFE_OWNERS=0x...,0x...,0x...
TAOJIA_ADMIN_SAFE=            # diisi setelah langkah 2
TAOJIA_TREASURY=
TAOJIA_USDG=0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168
```
RPC resmi `rpc.mainnet.chain.robinhood.com` gagal dari jaringan owner; RPC publik dibatasi rate-nya. Untuk pengguna ramai, pakai RPC berbayar.

## Urutan
1. **Pemeriksaan tanpa gas**
   ```
   pnpm run check:all
   pnpm run mainnet:readiness
   node scripts/checks/check-config.mjs --mainnet
   pnpm run mainnet:fork-test
   ```
2. **Safe 2-of-3**: `pnpm run mainnet:safe` (simulasi), lalu `pnpm run mainnet:safe -- --broadcast`. Tulis alamatnya ke `TAOJIA_ADMIN_SAFE`. Buka Safe tersebut di https://app.safe.global dan pastikan para owner bisa membuat transaksi **sebelum** lanjut.
3. **Contract**: `pnpm run deploy:settlement:mainnet` (simulasi + preflight), lalu `pnpm run deploy:settlement:mainnet:broadcast`. Initializer langsung meng-allowlist 11 token. Runner menulis alamat ke `config/chain.mainnet.json`.
4. **Verifikasi**: `pnpm run mainnet:verify` harus semua PASS. Publikasikan source: `pnpm run mainnet:verify-source` (pratinjau), lalu tambah `-- --submit`; bila explorer menolak (403 dari sebagian jaringan), kirim ke Sourcify (`forge verify-contract ... --verifier sourcify`, argumen lain sama seperti pratinjau); Blockscout membacanya dari sana. Commit `config/chain.mainnet.json`.
5. **Worker**: secret mainnet sudah/atau dibuat dengan `pnpm run mainnet:secrets` (`apps/worker/.dev.vars.mainnet`, git-ignored, cadangkan; kehilangan `RESERVE_ENC_KEY` membuat reserve tersimpan tak terbaca).
   ```
   pnpm run deploy:worker:mainnet
   cd apps/worker && pnpm exec wrangler secret bulk .dev.vars.mainnet --config wrangler.mainnet.toml
   ```
6. **Web**: `pnpm run deploy:web:mainnet`.
7. **Smoke**: `https://api.taojia.asifaq.com/health`, lalu `/tokens` (cron harga berjalan sekitar 1 menit setelah request pertama): 11 ticker, `priceSource` chainlink/robinhoodApi, tidak ada `mock`. Cek apakah ANT mendapat harga dari Worker.
8. **Deal pertama kecil** dari dua wallet owner (beberapa USDG). Pastikan `settle()` sukses, saldo contract nol, deal muncul di `/history`. Baru buka ke pengguna lain.

CI **tidak** men-deploy mainnet.

## Darurat
| Kejadian | Tindakan |
|---|---|
| Bug contract / aktivitas aneh | Safe: `setPaused(true)` pada proxy (Transaction Builder). `cancel` tetap bisa |
| Token bermasalah | Safe: `setTokenAllowed(token,false)` |
| Bug Worker/web | `wrangler rollback --name taojia-mainnet` / `--name taojia-web-mainnet` |
| Kunci deployer bocor | Tidak punya hak admin; pindahkan sisa ETH |

## Penjagaan bawaan profil mainnet
Pemblokiran negara/IP dihapus sepenuhnya dari kode atas instruksi pemilik (tidak ada negara yang diblokir di tepi); atestasi mandiri non-US tetap diwajibkan sebelum membuat mandat. Atestasi bukan deteksi lokasi atau verifikasi identitas. Worker menolak melayani bila chain atau alamat contract tidak cocok; house desk jalan hanya bila secret `HOUSE_PRIVATE_KEY` diisi, sebatas isi wallet itu (matikan dengan `HOUSE_ENABLED=false`); batas mandat baru per 24 jam (free 20, premium 100); cap 1.000 USDG per deal; banner "belum diaudit eksternal".

**Konflik yang belum terselesaikan:** penghapusan geoblok ini menggantikan pembatasan wilayah di Brief/Plan awal, sementara ketentuan resmi penerbit Stock Token melarang penawaran atau penjualan kepada/untuk U.S. persons dan membatasi yurisdiksi lain. Jangan anggap konfigurasi terbuka ini sebagai kepastian kelayakan legal; minta tinjauan penasihat hukum sebelum Worker mainnet dideploy. [Ketentuan resmi Stock Tokens](https://docs.robinhood.com/chain/stock-tokens/).

## Risiko yang masih diterima (belum dihilangkan)
- Tidak ada audit eksternal; upgrade oleh Safe tanpa timelock (keputusan owner).
- Operator bisa membaca reserve. Regulasi (OJK, pembatasan penerbit) tanpa konsultasi hukum.
- Kuota Gemini free tier kecil; saat habis, agent memakai kurva kode. Teks negosiasi (tanpa reserve) dikirim ke Google.
- Hanya wallet EOA: server memverifikasi tanda tangan EOA saja, walau contract mendukung ERC-1271.
- Harga ANT dari Worker produksi, kecukupan free tier Cloudflare, dan limit RPC publik baru terbukti setelah live.
- Feed berumur lebih dari 24 jam menghentikan mandat baru dan negosiasi ticker itu (umumnya akhir pekan).
- Harga acuan 10 saham = tengah bid/ask `api.robinhood.com/rhj/prices/{symbol}` (diubah 7 Des 2026; brief memakai Chainlink saja). Chainlink tetap jadi cadangan (quote gagal, lebih tua dari 5 menit, atau spread di atas 2%) dan penjaga: semua syarat berhenti lama berlaku, ditambah `TradingHalt` dan `PriceDivergence` (selisih di atas 3%). Quote Robinhood tidak bisa diverifikasi onchain.
- Belum ada alarm/monitoring eksternal.
