# Verification & Evidence

Setiap klaim harus punya bukti. Ini indeks bukti yang tersimpan di repo.

## 1. Verifikasi onchain (Plan §13 item 1–5) — `evidence/onchain/item-0*.json`
| # | Klaim | Hasil | Bukti |
|---|---|---|---|
| 1 | Opcode Cancun di 4663 & 46630 | PUSH0/MCOPY/TSTORE/TLOAD/BLOBHASH jalan | `evidence/onchain/item-01-cancun-opcodes.json` |
| 2 | Skala `uiMultiplier` = 1e18 | `balanceOfUI = balanceOf × mult ÷ 1e18` | `evidence/onchain/item-02-uimultiplier-scale.json` |
| 3 | Domain EIP-712 token & USDG | permit AAPL + USDG "Global Dollar"/"1" cocok | `evidence/onchain/item-03-eip712-domains.json` |
| 4 | Safe & CREATE2 di 4663 | Safe v1.3.0/v1.4.1 + factory + CREATE2 ada | `evidence/onchain/item-04-safe-create2.json` |
| 5 | RPC testnet 46630 | chainId 46630, gas 0.01 gwei | `evidence/onchain/item-05-testnet-rpc.json` |

Konfigurasi vs chain: `evidence/testnet/check-config.json` (61 cek; Robinhood Sepolia RPC aktif).

## 2. Test vektor EIP-712
`evidence/deal-vectors.json` — 5 digest; diuji silang di JS (`packages/protocol/test`) **dan** di Solidity (`contracts/test/DealVectors.t.sol`).

## 3. Tes per lapisan
| Lapisan | Perintah | Hasil |
|---|---|---|
| protocol + engine + env-loader | `pnpm test` | 19 lolos |
| contracts | `pnpm contracts:test` | **61 lolos** (coverage `TaojiaSettlement`: 100% baris / 89.5% cabang) |
| worker | `pnpm worker:test` | **77 lolos** + `tsc` bersih |
| web | `pnpm web:test`, `pnpm web:typecheck`, production build | **5 lolos**, typecheck/build bersih |
| gate | `pnpm check` | secrets + syntax hijau |

## 4. Deploy testnet
`node scripts/verify/verify-testnet-deploy.mjs`:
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

## 7. Batas pengujian
- Alur UI settlement sudah dibuktikan dengan injected test wallet di §17; ini bukan pengujian wallet ekstensi pengguna sungguhan.
- Mock prices/tokens hanya membuktikan jalur testnet; tidak membuktikan feed pasar atau harga mainnet.
- Gas, USDG, permit/EIP-3009, issuer tokens, dan geofence mainnet belum dibuktikan; mainnet tetap fase terpisah.

## 8. Gemini (item 7/8)
- `GET /v1beta/models` dengan 2 key berhasil; **`gemini-4-hydrogen` ada** dan mendukung `generateContent`.
- **Free tier `gemini-4-hydrogen` = 20 request/hari**; kuota sudah habis (retry ~17 jam) → `evidence/gemini/gemini-structured-gemini-4-hydrogen.json`.
- Dua key tampak dari **satu Google Cloud project** (kuota per project, bukan per key).
- Mekanisme structured output (schema Offer) **terbukti** dengan `gemini-3.5-flash-lite`: **2/2 valid**, `finishReason=STOP` → `evidence/gemini/gemini-structured-gemini-3.5-flash-lite.json`.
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
`node scripts/verify/probe-oracle-paused.mjs` — `oraclePaused()` ada di token AAPL (selector `0x7706ba52`, `false`); `paused()` juga `false`. Cron harga sekarang membaca `oraclePaused()` dan menandai ticker `halted` dengan alasan `OraclePaused` (unit test 57 lolos). Bukti: `evidence/onchain/item-18-oracle-paused.json`.

## 12. Fungsi admin token (item 15, selesai)
`node scripts/verify/probe-admin-selectors.mjs` — scan bytecode implementasi `0xb35490d6…5ae2` (11.614 byte) untuk PUSH4 selector. Terbukti ada: `pause()`, `unpause()`, `adminBurn(address,uint256)`, `mint(address,uint256)`, `burn(address,uint256)`, `updateMultiplier(uint256)`, `pauseOracle()`, `unpauseOracle()`; getter `tokenPaused()`, `oraclePaused()`, `uiMultiplier()`, `newUIMultiplier()`, `balanceOfUI(address)`, `totalSupplyUI()`. `upgradeTo` **tidak** ada di impl — upgrade lewat beacon (konsisten dengan struktur proxy). Bukti: `evidence/onchain/item-15-admin-functions.json`.

## 13. Sequencer Uptime Feed (item 13)
Tidak dipublikasikan: Chainlink tak lagi menambah L2 Sequencer Uptime Feed, Robinhood tidak ada di daftar resmi, dan `feeds-robinhood-mainnet.json` tidak memuat entri sequencer. Sesuai Plan item 13 ("lewati sampai terbaca"), feed ini dilewati; worker tetap memakai `oraclePaused()` (item 18) + staleness 24 jam. Bukti: `evidence/onchain/item-13-sequencer.json`.

## 14. Upgrade UUPS di testnet (item 11)
`node scripts/e2e/testnet-upgrade.mjs` — deploy `TaojiaSettlementV2` lalu `upgradeToAndCall` pada proxy dari admin (deployer).
- Upgrade **sukses**: impl `0x2e81…5066`, `version()=2`, `newField=42`, admin/treasury/usdg/allowlist **utuh**.
- Rollback `upgradeTo(impl asli)` **revert** (empty reason) — dicatat; proxy tetap di V2 (superset V1).
- Bukti: `evidence/onchain/item-11-uups-upgrade.json`. Manifest testnet diperbarui ke impl V2.

## 15. Elysium testnet (99801, 3 Des 2026)
Migrasi ke Elysium (Kinetiq Orbit L2 di Hyperliquid), gas HYPE.
- Deploy mocks + settlement: proxy `0x446b05957a5f59152414ef9cb4ea40bc9b11dc58`, USDG `0xce82b6116ac7e2cef5c73c9e551f8848530c6908`, 11 mock stock.
- E2E settle langsung: tx `0xb4f64c28…98b1`, gas 231.734, delta tepat (`evidence/archive/elysium/elysium-deal.json`).
- Worker `taojia-elysium` (chainId 99801, harga mock) + web `taojia-web-elysium`.
- Negosiasi E2E: deal `0x38aa700e…`, settle `0x9cce301d…`, gas 231.746; house: settle `0xc42270fe…`, gas 197.570 (`evidence/archive/elysium/negotiation-human-99801.json`, `negotiation-house-99801.json`).
- Dana: 0.02 HYPE dari key BELL `LP_TEST_PRIVATE_KEY` → deployer Taojia (`0xb5d402c8…`).

## 16. Yang dikejar setelah audit (3 Des 2026)
| Item | Hasil | Bukti |
|---|---|---|
| Indexer nyata di testnet | Scheduler DO mode `indexer` (tanpa cron trigger) menandai deal `settled` + tx hash; bug kolom `block` (keyword SQLite) diperbaiki | D1 `deals` (1 settled), `indexer_state.last_block` |
| Agent rumah 1 hari | Simulasi hari: inventory terlacak, cap 300 USD/ticker, stop-loss 20 USD memblokir quote berikutnya | `apps/worker/test/house-day.test.ts` (61 tes worker) |
| Tiruan ANT (item 16) | API 205 entri memuat ANT resmi ACTIVE; kedua tiruan tidak ada di daftar | `evidence/onchain/item-16-ant-lookalikes.json` |
| Panggilan LLM (item 17) | **~3 panggilan/negosiasi** (median 3, maks 5), bukan 12 | `evidence/onchain/item-17-llm-calls.json` |
| E2E browser headless | 30/30 langkah, wallet disuntik, API/RPC reachable | `evidence/e2e/browser-ui.json` |

## 17. Finalisasi live testnet (4 Des 2026)
- Web production: `https://testnet.taojia.asifaq.com`; API: `https://api-testnet.taojia.asifaq.com`; Robinhood Chain testnet **46630**.
- Cloudflare versions from the successful GitHub Actions deployment: Worker `c36b3732-2847-4f9c-85a6-ceade9684f67`; web `b09afa2e-8cee-4b9c-abf5-c101653b7afb`.
- Live browser E2E **30/30**: landing/testnet disclosure, ticker + mandate UI, injected wallet connect + SIWE, approval package, indexed settlement, stale guard suppression, confirmation/rail spacing, premium, actual house AAPL inventory rendered, history, all desktop routes HTTP 200 and five mobile routes at 390 px without horizontal overflow. Evidence: `evidence/e2e/browser-ui.json` and screenshots under `evidence/e2e/`.
- UI-originated `settle()` confirmed onchain: deal `0xc181194b3aeff434317e7dcbf9ac187d4d8c3d551e60e575079450dca6a8924c`, tx `0xc42eff691392abc5f42ca74ff4c826fa2bd273a89d37a558d56e064ee661282a`, block `160961090`, gas `197558`. Buyer paid `351.463906` USDG, seller received `350.411094`, treasury received `1.052812`, buyer received 1 AAPL mock token; Worker D1 indexer recorded the same tx/status. Evidence: `evidence/e2e/approval-ui-settlement-46630.json`.
- Live `/health`, `/tokens`, `/house`, `/tiers` returned 200; `/tokens` reports 11 mock tickers and fresh mock prices. `/house` reads 10 allowed tickers' actual `balanceOfUI` holdings from chain (ANT excluded) and labels the inventory source onchain; quote risk remains capped at $300/ticker and $100/deal. Evidence: `evidence/e2e/house-transparency-46630.json`. CORS/auth and premium limits were exercised by browser E2E.
- Official public testnet RPC failed from the deploy/check runner. Testnet config now uses `https://robinhood-sepolia-rpc.publicnode.com`; `pnpm check:config` passed all 61 code/decimals/multiplier/pause checks there, and browser E2E passed without RPC override. Mainnet RPC config was not changed.
- Final `pnpm check:all`: protocol/engine 19, contracts 61 (including invariant runs), Worker 77, web 5, secrets/syntax and both TypeScript checks all pass. `pnpm check:config`: 61 onchain checks pass.
- GitHub Actions push pipeline completed successfully for commit `3d9c741`; verify + testnet deploy + domain smoke checks passed: `https://github.com/taojia-tech/taojia/actions/runs/47362781880`.
- No mainnet deployments, secrets, transactions, or configuration changes were made.

## 18. Tester sendirian dari wallet kosong (5 Des 2026)
| Alur | Hasil | Bukti |
|---|---|---|
| API: house jual ke tester (AAPL) | tx `0x4f03878b3c87e746ac3d3de443edcb218d58b4182bb44ce65893c00944058e0c`, gas 197558, saldo tepat, terindeks | `evidence/e2e/house-solo-46630.json` |
| API: house beli dari tester (NVDA) | tx `0x9f3934359967fd6f1d82bfbe90b6cd284a7e93ac16e9999d8e48d9c507c83eaa`, gas 214670, saldo tepat, terindeks | idem |
| Browser: SIWE, atestasi, faucet, form mandat, negosiasi, tanda tangan, `settle()` | 7/7 langkah, deal `0x05132146009004f0dcc6520dd7033c050f2ef59376f34a8d08de4048ef6fdab9` | `evidence/e2e/browser-solo.json` + screenshot |

Perbaikan yang diperlukan agar alur ini lolos:
- Deal lawan house tidak pernah terbentuk (`v` BigInt tidak bisa di-JSON, dan `insertDeal` tidak menyimpan `payments`).
- Sesi berakhir setelah 7 tawaran; sekarang tiap sisi mendapat 4. Giliran terakhir menutup selisih tanpa melewati reserve.
- Testnet: house aktif 24/7 tanpa cap inventori; kuotasi house hanya dipasangkan dengan mandat pemintanya.
- Deal lewat deadline di-expire setelah chain memastikan `dealId` belum terpakai.
- Tulisan lintas-origin ditolak; indexer menyimpan progres per chunk; config worker legacy dinonaktifkan.
- Faucet token mock di halaman Settings.

Masih terbuka: 3 record deal lama (2 Des) tetap `awaiting_settlement` karena `dealId` sudah terpakai on-chain sebelum cursor indexer.

## 19. Kesiapan mainnet (5 Des 2026, tanpa transaksi mainnet)
| Pemeriksaan | Hasil | Bukti |
|---|---|---|
| Config vs chain 4663 | 62 cek lolos | `evidence/mainnet/check-config.json` |
| Token, beacon, harga | 11 token sehat; feed ÷ multiplier vs API < 50 bps | `evidence/mainnet/readiness.json` |
| Fork: `settle()` token asli + USDG asli | 11/11, gas 224.576–291.729, residual 0 | `pnpm run mainnet:fork-test` |
| Simulasi deploy | 11 token ter-allowlist; estimasi 0,00035 ETH (buffer gas 3x) | `deploy:settlement:mainnet` tanpa broadcast, kunci sekali pakai |
| Preflight | menolak Safe tanpa code dan deployer tanpa saldo | idem |
| Build web + dry-run Worker/web mainnet | lolos; bundle tanpa alamat mock testnet | `deploy-web.mjs --profile mainnet --build-only` |
| Tes | protocol/engine/script 21, contracts 64 (+1 fork, dilewati tanpa RPC), worker 92, web 5 | `pnpm run check:all` |

## 20. E2E testnet setelah deploy `8b769a0` (5 Des 2026, koneksi dari NL)
| Alur | Hasil | Bukti |
|---|---|---|
| API: house jual ke tester (AAPL) | tx `0xdd4d224c265086f5f47836d6ea47bf4fedc80a1b8e0d01d43059ec7b49f08a25`, gas 197558, saldo tepat, terindeks | `evidence/e2e/house-solo-46630.json` |
| API: house beli dari tester (NVDA) | tx `0xc30a1f121ed7dc0ee5c62044d76db28051b4139e335cc5bfedf29e459d9603db`, gas 214658, saldo tepat, terindeks | idem |
| Browser dengan wallet suntikan | 7/7 langkah sampai `settle()` terindeks | `evidence/e2e/browser-solo.json` + screenshot |
| CI | verify + migrasi D1 + deploy + smoke hijau | run 47469560142 |

## 21. E2E testnet dengan UI baru, deploy `5a278fd` (5 Des 2026)
| Alur | Hasil | Bukti |
|---|---|---|
| Browser dengan wallet suntikan | 7/7 langkah sampai `settle()` terindeks | `evidence/e2e/browser-solo.json` + screenshot |
| API: house jual ke tester (AAPL) | tx `0xf1bdef23cb84d1d96ebf6ea78517fa27042cd6459d98589f3b02e40cea3ae8c9`, gas 197558, terindeks | `evidence/e2e/house-solo-46630.json` |
| API: house beli dari tester (NVDA) | tx `0x9478a72c019e14b45443c1e985427112cbdb0e84fd3784f137f9bf0e598338fd`, gas 214658, terindeks | idem |
| Halaman History live | 12 baris, tanpa error halaman, semua deal punya ticker | pemeriksaan Chromium headless |
| CI | verify + deploy + smoke hijau | run 47476394840 |

## 22. Finalisasi testnet terbuka, `0a596d9` (5 Des 2026)
| Alur | Hasil | Bukti |
|---|---|---|
| User lawan user (SPY) | `settle()` `0xacbe0945a3c2df80bb6a96353a8081b9b0c27d0d3011e7748df3af849cc90968`, gas 248846, terindeks | `evidence/e2e/pair-solo-46630.json` |
| House jual dan beli (API) | tx `0xa8b46de1c0a4357e5e6d2fa2947ae5288988e8035a22a3cab7c9fadcfd6ab6de` dan `0x2bd6af7d5e4bb3ea0af70f21f8b558dff8440bf73dd349bb91595cb62d62d904` | `evidence/e2e/house-solo-46630.json` |
| Browser, UI baru | 6/6 langkah sampai `settle()` terindeks | `evidence/e2e/browser-solo.json` |

Bug yang ditemukan tes dua user dan sudah diperbaiki: harga lawan yang sudah masuk reserve tidak diterima pada giliran terakhir sehingga negosiasi gagal meski rentangnya beririsan. Catatan: mandat yang masuk akal bagi house langsung dilayani house, jadi dua user hanya bertemu bila mandat pertama berada di luar jangkauan house.
