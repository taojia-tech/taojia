# Taojia — Architecture

> Sistem: agent AI negosiasi OTC Stock Token di Robinhood Chain (4663), settlement atomik tanpa penitipan dana.
> Dokumen ini menjelaskan komponen dan alasan desain. Pola operasional mengikuti repo **BELL**
> (runner `.mjs` + `env-loader` + evidence manifest), sedangkan pemisahan **web statis + state on-chain**
> mengikuti **QTimeline**, dan disiplin **deterministik/hash** mengikuti **NTI**.

## 1. Peta komponen

```
Wallet (manusia)                      Cloudflare (free tier)
  │  SIWE login, tanda tangan EIP-712        ┌─────────────────────────────┐
  ├──────────────► Web (Next.js/OpenNext) ──►│ Worker "taojia" (mainnet)    │
  │                reads chain via viem      │  API + DO + D1 + cron harga  │
  │                                          │  Worker "taojia-testnet"     │
  │                                          └──────────────┬──────────────┘
  │                                                         │
  │  settle() (dikirim manusia)                             ▼
  └──────────────► TaojiaSettlement (UUPS) ◄──── MockUSDG / MockStockToken (testnet only)
                        │
                        ▼
                   USDG + Stock Token (Robinhood Chain 4663)
```

### Paket (pnpm workspace)
| Path | Isi | Catatan |
|---|---|---|
| `packages/protocol` | tipe `Deal`, `DEAL_TYPEHASH`, domain EIP-712, `usdgAmount`, ABI | `.mjs` murni + `node:test` (pola BELL) |
| `packages/engine` | schema tawaran, validator, kurva konsesi, `matchQueue`, `buildPrompt` | murni; tanpa fetch/jam/LLM |
| `contracts` | `TaojiaSettlement` (UUPS) + mock + test Foundry | Foundry root = repo root |
| `apps/worker` | API, Durable Objects, D1, cron, klien Gemini | Cloudflare Workers |
| `apps/web` | 8 halaman brief, wagmi/viem, SIWE | Next.js 15 + OpenNext |
| `config` | `chain.json` (testnet aktif), `chain.mainnet.json`, `policy.json` | satu sumber kebenaran non-rahasia |
| `evidence` | hasil verifikasi onchain, test vectors, E2E, deploy | bukti, bukan dokumentasi naratif |

## 2. Alur satu deal (6 langkah)
1. Pengguna membuat mandat (reserve **dienkripsi AES-GCM**, tidak pernah ke LLM).
2. `MandateBook` mencocokkan per ticker (`matchQueue`).
3. `Negotiation` menjalankan giliran via alarm; LLM hanya usul tawaran terstruktur, **validator kode** yang memutuskan.
4. Kedua pihak menandatangani `Deal` EIP-712 di web.
5. **Pihak manusia** mengirim `settle()` (platform tidak pernah bayar gas / pegang kunci).
6. Contract memindahkan USDG + Stock Token atomik; kontrak tidak menyimpan dana antar-transaksi.

## 3. Kenapa non-custodial + cek multiplier
Stock Token adalah proxy yang bisa di-pause / di-`adminBurn` / di-upgrade admin. Karena itu:
- Contract **tidak pernah menitipkan token**; semua pindah dalam satu tx.
- `settle()` membaca `tokenPaused()`, `uiMultiplier()`, dan memastikan `newUIMultiplier()` tidak tertunda.
- Exit LP tidak bisa digerbang (desain BELL); di sini analoginya: tidak ada saldo mengendap.

## 4. Determinisme & hash (dari NTI)
- `DEAL_TYPEHASH` dan domain EIP-712 dibekukan di `packages/protocol` dan diuji silang ke Solidity
  lewat 5 vektor (`evidence/deal-vectors.json`).
- `usdgAmount = raw × multiplier × priceUsdg / 1e36` (dibulatkan floor) dan diverifikasi onchain.
- Semua angka uang lewat `bigint`; tidak ada float di jalur uang.

## 5. Operasional (dari BELL)
- Deploy kontrak: `scripts/deploy/deploy-settlement.mjs` (env-loader + `forge script`, default simulasi,
  wajib `--broadcast`, manifest ke `evidence/deploy/`).
- Deploy worker testnet: `scripts/deploy/deploy-worker.mjs`; mainnet: tambah `--profile mainnet`.
- Gate: `pnpm check` (secrets + syntax), `pnpm test` (protocol+engine), `pnpm contracts:test` (Foundry).

## 6. Batasan yang disengaja
- Tanpa audit eksternal; cap 1.000 USDG per deal saat beta.
- Admin adalah Safe 2-of-3 (mainnet), tanpa timelock (keputusan pemilik).
- Testnet memakai mock token; tidak ada Chainlink di 46630 → harga di-seed ke D1 (source `mock`).

## 7. Profil deploy
Testnet (`config/chain.json`, `wrangler.toml`) di-deploy CI. Mainnet (`config/chain.mainnet.json`, `wrangler.mainnet.toml`) hanya manual dengan `--profile mainnet`. Worker memilih file chain lewat alias build `@taojia/chain-config`.
