# Verification & Evidence

Setiap klaim harus punya bukti. Ini indeks bukti yang tersimpan di repo.

## 1. Verifikasi onchain (Plan §13 item 1–5) — `evidence/item-0*.json`
| # | Klaim | Hasil | Bukti |
|---|---|---|---|
| 1 | Opcode Cancun di 4663 & 46630 | PUSH0/MCOPY/TSTORE/TLOAD/BLOBHASH jalan | `evidence/item-01-cancun-opcodes.json` |
| 2 | Skala `uiMultiplier` = 1e18 | `balanceOfUI = balanceOf × mult ÷ 1e18` | `evidence/item-02-uimultiplier-scale.json` |
| 3 | Domain EIP-712 token & USDG | permit AAPL + USDG "Global Dollar"/"1" cocok | `evidence/item-03-eip712-domains.json` |
| 4 | Safe & CREATE2 di 4663 | Safe v1.3.0/v1.4.1 + factory + CREATE2 ada | `evidence/item-04-safe-create2.json` |
| 5 | RPC testnet 46630 | chainId 46630, gas 0.01 gwei | `evidence/item-05-testnet-rpc.json` |

Konfigurasi vs chain: `evidence/check-config.json` (63 cek).

## 2. Test vektor EIP-712
`evidence/deal-vectors.json` — 5 digest; diuji silang di JS (`packages/protocol/test`) **dan** di Solidity (`contracts/test/DealVectors.t.sol`).

## 3. Tes per lapisan
| Lapisan | Perintah | Hasil |
|---|---|---|
| protocol + engine + env-loader | `pnpm test` | 18 lolos |
| contracts | `pnpm contracts:test` | **61 lolos** (coverage `TaojiaSettlement`: 100% baris / 89.5% cabang) |
| worker | `pnpm worker:test` | **52 lolos** + `tsc` bersih |
| web | `pnpm web:typecheck` / build | bersih |
| gate | `pnpm check` | secrets + syntax hijau |

## 4. Deploy testnet
`node scripts/verify-testnet-deploy.mjs`:
- admin/treasury/usdg sesuai, `paused=false`
- **allowlist 11/11**
- USDG + stock mock ter-mint ke deployer & house
Bukti: `evidence/deploy/testnet-46630-settlement.json`.

## 5. E2E settle onchain
`node scripts/e2e/testnet-deal.mjs`:
- tx `0xc163320426fd8da565c32d6b332156b8be8f6b1db70cf885f7da335521cbacc8`
- buyer −100.15 USDG, seller +99.85, treasury +0.30, stock ±1, residual 0
- gas **231.734**
Bukti: `evidence/e2e/testnet-deal.json`.

## 6. Smoke test aplikasi testnet
- Worker: `/health` ok, `/tokens` → chainId 46630, 11 token, harga mock (AAPL 351.46), `/house` ok, `/auth/nonce` ok.
- Web: `/`, `/mandates`, `/labs` → 200; marker testnet (46630/alamat mock) ter-bake; CORS+credentials dari origin web lolos.

## 7. Yang belum dibuktikan (jujur)
- Alur UI penuh (sign EIP-712 + kirim `settle()` dari wallet) belum diotomatisasi — butuh wallet manusia.
- Item 6 (harga feed ÷ multiplier vs pasar), item 10 (gas mainnet), item 11 (upgrade UUPS di chain), item 12 (permit/3009 mainnet), item 13/18/19/20 masih terbuka sesuai Plan §13.

## 8. Gemini (item 7/8)
- `GET /v1beta/models` dengan 2 key berhasil; **`gemini-4-hydrogen` ada** dan mendukung `generateContent`.
- **Free tier `gemini-4-hydrogen` = 20 request/hari**; kuota sudah habis (retry ~17 jam) → `evidence/gemini-structured-gemini-4-hydrogen.json`.
- Dua key tampak dari **satu Google Cloud project** (kuota per project, bukan per key).
- Mekanisme structured output (schema Offer) **terbukti** dengan `gemini-3.5-flash-lite`: **2/2 valid**, `finishReason=STOP` → `evidence/gemini-structured-gemini-3.5-flash-lite.json`.
- `gemini-2.5-flash` sudah pensiun (404, disarankan `gemini-3.5-flash-lite`).
- Fallback yang sudah ada: saat 429/503, worker memakai kurva konsesi kode (negosiasi tetap jalan).
- Tindakan: isi key dari **project Google berbeda** untuk menambah kuota; pertimbangkan `gemini-3.5-flash-lite` sebagai cadangan (perlu persetujuan pemilik).
- **Fallback dipasang**: worker mencoba `gemini-4-hydrogen` → `gemini-3.5-flash-lite` (`GEMINI_FALLBACK_MODEL`) → kurva kode. Payload memakai `responseMimeType` + `responseSchema`. Unit test fallback + payload lolos (total **55 tes worker**).

## 9. Negosiasi end-to-end via API (testnet, 2 Des 2026)
`node scripts/e2e/testnet-negotiation.mjs` — SIWE buyer+seller → 2 mandat → agent negosiasi (LLM) → 2× tanda tangan EIP-712 via API → `settle()` on-chain.
- Deal `0x1cebae6f…f8721`, tx `0x1a7bff01…e2606`, status success, 5 giliran tawaran.
- Delta: buyer **−351.84698 USDG**, seller **+350.79302**, treasury **+1.05396** (2×fee), stock **±1**, residual kontrak 0.
- Bukti: `evidence/e2e/testnet-negotiation.json`.
- Bug yang ditemukan & diperbaiki di jalan: (1) reserve disimpan desimal lalu dibaca `BigInt()` (jadi 355 micro, bukan 355 USDG) → sekarang disimpan sebagai micro; (2) kurva kode membuka di tepi ±15% (terlalu jauh, kena side_limit) → sekarang membuka di harga acuan; (3) prompt LLM diberi panduan buka dekat acuan + konversi ≥40% per giliran + **target sendiri** (dengan guard target ≠ reserve); (4) seller tidak boleh memakai wallet agent rumah (memicu `House:DealTooLarge`).

## 10. Deal lawan agent rumah (testnet, 2 Des 2026)
`node scripts/e2e/testnet-negotiation.mjs --house` — sisi jual = wallet `HOUSE_PRIVATE_KEY`.
- Deal `0x1a769fcc…ec24c`, tx `0xd252196b…43ac`, status success, 2 giliran.
- Notional 0.2 share ≈ **70.3 USD** (≤ `maxDealUsd` 100; 1 share ditolak `DealTooLarge`).
- House memakai kurva konsesi kode (Plan §9) **setelah** guard DO lolos (ticker/halt/market/inventory/stop-loss). House hanya menandatangani; settle dikirim buyer.
- Delta: buyer **−70.367893 USDG**, seller **+70.157107**, treasury **+0.210786**, stock **±0.2**, residual 0.
- Bukti: `evidence/e2e/testnet-negotiation-house.json`.

## 11. Getter `oraclePaused` (item 18, selesai)
`node scripts/probe-oracle-paused.mjs` — `oraclePaused()` ada di token AAPL (selector `0x7706ba52`, `false`); `paused()` juga `false`. Cron harga sekarang membaca `oraclePaused()` dan menandai ticker `halted` dengan alasan `OraclePaused` (unit test 57 lolos). Bukti: `evidence/item-18-oracle-paused.json`.

## 12. Fungsi admin token (item 15, selesai)
`node scripts/probe-admin-selectors.mjs` — scan bytecode implementasi `0xb35490d6…5ae2` (11.614 byte) untuk PUSH4 selector. Terbukti ada: `pause()`, `unpause()`, `adminBurn(address,uint256)`, `mint(address,uint256)`, `burn(address,uint256)`, `updateMultiplier(uint256)`, `pauseOracle()`, `unpauseOracle()`; getter `tokenPaused()`, `oraclePaused()`, `uiMultiplier()`, `newUIMultiplier()`, `balanceOfUI(address)`, `totalSupplyUI()`. `upgradeTo` **tidak** ada di impl — upgrade lewat beacon (konsisten dengan struktur proxy). Bukti: `evidence/item-15-admin-functions.json`.

## 13. Sequencer Uptime Feed (item 13)
Tidak dipublikasikan: Chainlink tak lagi menambah L2 Sequencer Uptime Feed, Robinhood tidak ada di daftar resmi, dan `feeds-robinhood-mainnet.json` tidak memuat entri sequencer. Sesuai Plan item 13 ("lewati sampai terbaca"), feed ini dilewati; worker tetap memakai `oraclePaused()` (item 18) + staleness 24 jam. Bukti: `evidence/item-13-sequencer.json`.

## 14. Upgrade UUPS di testnet (item 11)
`node scripts/e2e/testnet-upgrade.mjs` — deploy `TaojiaSettlementV2` lalu `upgradeToAndCall` pada proxy dari admin (deployer).
- Upgrade **sukses**: impl `0x2e81…5066`, `version()=2`, `newField=42`, admin/treasury/usdg/allowlist **utuh**.
- Rollback `upgradeTo(impl asli)` **revert** (empty reason) — dicatat; proxy tetap di V2 (superset V1).
- Bukti: `evidence/item-11-uups-upgrade.json`. Manifest testnet diperbarui ke impl V2.

## 15. Elysium testnet (99801, 3 Des 2026)
Migrasi ke Elysium (Kinetiq Orbit L2 di Hyperliquid), gas HYPE.
- Deploy mocks + settlement: proxy `0x446b05957a5f59152414ef9cb4ea40bc9b11dc58`, USDG `0xce82b6116ac7e2cef5c73c9e551f8848530c6908`, 11 mock stock.
- E2E settle langsung: tx `0xb4f64c28…98b1`, gas 231.734, delta tepat (`evidence/e2e/elysium-deal.json`).
- Worker `taojia-elysium` (chainId 99801, harga mock) + web `taojia-web-elysium`.
- Negosiasi E2E: deal `0x38aa700e…`, settle `0x9cce301d…`, gas 231.746; house: settle `0xc42270fe…`, gas 197.570 (`evidence/e2e/negotiation-human-99801.json`, `negotiation-house-99801.json`).
- Dana: 0.02 HYPE dari key BELL `LP_TEST_PRIVATE_KEY` → deployer Taojia (`0xb5d402c8…`).

## 16. Yang dikejar setelah audit (3 Des 2026)
| Item | Hasil | Bukti |
|---|---|---|
| Indexer nyata di testnet | Scheduler DO mode `indexer` (tanpa cron trigger) menandai deal `settled` + tx hash; bug kolom `block` (keyword SQLite) diperbaiki | D1 `deals` (1 settled), `indexer_state.last_block` |
| Agent rumah 1 hari | Simulasi hari: inventory terlacak, cap 300 USD/ticker, stop-loss 20 USD memblokir quote berikutnya | `apps/worker/test/house-day.test.ts` (61 tes worker) |
| Tiruan ANT (item 16) | API 205 entri memuat ANT resmi ACTIVE; kedua tiruan tidak ada di daftar | `evidence/item-16-ant-lookalikes.json` |
| Panggilan LLM (item 17) | **~3 panggilan/negosiasi** (median 3, maks 5), bukan 12 | `evidence/item-17-llm-calls.json` |
| E2E browser headless | 8 halaman dirender + wallet disuntik + API reachable | `evidence/e2e/browser-ui.json` |