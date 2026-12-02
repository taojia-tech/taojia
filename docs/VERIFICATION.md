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
- Item 6 (harga feed ÷ multiplier vs pasar), item 7/8 (Gemini live), item 10 (gas mainnet), item 11 (upgrade UUPS di chain), item 12 (permit/3009 mainnet), item 13/18/19/20 masih terbuka sesuai Plan §13.