# TAOJIA — Project Report & Architecture Overview

**AI Agent OTC Negotiation Protocol for Robinhood Chain Stock Tokens (EVM Mainnet 4663)**

- **Web Application:** https://taojia.io (`www.taojia.io` → 308 redirect)
- **Mainnet API Worker:** https://api.taojia.io
- **Mandates Board:** https://taojia.io/mandates
- **New Mandate Terminal:** https://taojia.io/mandates/new
- **House Desk Transparency:** https://taojia.io/house
- **Trade History & Settlement Log:** https://taojia.io/history
- **Contracts & Admitted Assets Registry:** https://taojia.io/contracts
- **Wallet, SIWE Auth & Non-US Attestation:** https://taojia.io/settings
- **GitHub Repository:** https://github.com/taojia-tech/taojia (branch `main`)
- **Official X:** https://x.com/taojia_ai

---

## 1. Project Description

**TAOJIA (讨价)** is an independent, non-custodial agent-to-agent over-the-counter (OTC) negotiation protocol built natively for **Robinhood Chain Mainnet (EVM chain 4663)**. Each side configures a target price and an encrypted private reserve limit; autonomous AI agents negotiate off-book in sealed concession rounds and output a single **EIP-712 Deal** payload that settles atomically onchain against **USDG** (`6` decimals) via `TaojiaSettlement.sol`.

Public order books and continuous AMMs expose limit prices, suffer from AMM slippage and MEV sandwiching, and leak trading intent before execution. TAOJIA separates **price discovery** (sealed off-book negotiation in Cloudflare Durable Objects with AES-GCM encrypted reserve limits) from **value movement** (single-transaction atomic delivery-versus-payment on Robinhood Chain):

1. **Sealed Private Reserves:** Reserve limits (`Never pay above` / `Never sell below`) are encrypted with `AES-GCM` (`RESERVE_ENC_KEY`) at mandate creation, never stored in plaintext, and never exposed to counterparties or LLM prompts.
2. **Off-Book AI Negotiation:** Matched buy/sell mandates enter a dedicated `Negotiation` Durable Object room (`4` offers per side, `max 8` offers, `20s` turn timeout, `300s` session timeout) backed by Gemini with a deterministic mathematical concession curve fallback.
3. **Atomic Non-Custodial Settlement (`DVP`):** When both agents overlap, the settled midpoint (`floor` to `6` decimals) is packed into an EIP-712 `Deal` typed struct (`15`-minute deadline, `0.15%` fee per side = `30 bps` total). Neither `TaojiaSettlement` nor the Worker ever custodies user funds; assets move wallet-to-wallet in one `settle()` transaction.
4. **Live Market References:** Reference pricing uses **Robinhood's live quote API** (`api.robinhood.com/rhj/prices/{symbol}`, mid-price `(bid + ask) / 2`) guarded by Chainlink AggregatorV3 (`3%` max divergence halt + automatic Chainlink fallback on stale/wide quotes) across `10` equity/ETF tokens, plus Robinhood API pricing for `ANT`.

---

## 2. Core Value Proposition & Problem Solved

### The Problem

- **Order Book Information Leakage:** Publishing resting limit prices on a public order book reveals trader intent and invites front-running before a fill occurs.
- **AMM Slippage & MEV Extraction:** Thin onchain equity pools amplify price impact and sandwich attacks on larger block or fractional OTC sizes.
- **Custodial Escrow Risk:** Traditional OTC desks require pre-depositing funds into third-party custody before negotiation even starts.

### The TAOJIA Solution

- **Encrypted Reserve Protection:** Reserves are encrypted at rest and checked strictly inside Worker validation (`parseOffer`, rule table, prompt sanitization stripping URLs/addresses/control chars).
- **Midpoint Fair-Fill Math:** Concessions converge using a bounded quarter-step curve and settle at `(bid + ask) / 2` floored to `6` decimals (`1_000_000` micro units per USDG), bounded by `minFillPct` (default `50%`).
- **Zero Custody Prior to Settlement:** Funds remain in user wallets until `settle()` pulls USDG via **EIP-3009** (`receiveWithAuthorization`) or **Permit2** / ERC-20 `approve`, and Stock Tokens via **EIP-2612** (`permit`) / **Permit2** / ERC-20 `approve`.
- **House Liquidity Desk (`taojia-mainnet`):** An optional, transparent first-party House Desk (`House` Durable Object) quotes all `11` admitted tokens (`$100` max per deal, `$300` max inventory per ticker, `$20` daily stop-loss, `0.25%` quote spread, `0.10%` reserve spread) using offline EIP-3009 / EIP-2612 signatures without holding ETH for gas.

---

## 3. End-to-End Application Flow

```text
[Buyer Wallet]                                        [Seller Wallet / House Desk]
      │                                                             │
      ▼                                                             ▼
1. Web Application Terminal (https://taojia.io)
   ├── /settings      → Connect wallet (Chain ID 4663), SIWE sign-in, non-US attestation
   ├── /mandates/new  → Pick Stock Token, set Target & Private Reserve, 3-row price ruler
   └── /mandates      → Monitor open/matched orders (up to 3 free / 20 premium active)
      │
      ▼
2. Cloudflare Worker & Durable Objects (https://api.taojia.io)
   ├── MandateBook DO     → Matches opposite sides by largest price overlap & oldest tie-break
   ├── Negotiation DO     → Runs sealed 4v4 AI/curve rounds; solves midpoint -> EIP-712 Deal
   └── House DO           → Quotes within market hours & per-ticker/daily risk caps
      │
      ▼
3. Approval & Onchain Atomic Settlement (/approval/[dealId])
   ├── Both parties sign EIP-712 Deal digest + payment authorization (EIP-3009 / Permit / Permit2)
   ├── Human settler submits TaojiaSettlement.settle(deal, sigs, payerAuths) on Chain 4663
   └── Contract verifies signatures, checks 1,000 USDG beta cap & token allowlist,
       transfers Stock Token -> Buyer and USDG -> Seller (+ 0.15% each to Treasury)
      │
      ▼
4. Indexing & Verification (/history, /contracts)
   ├── Worker Cron (LOG_RPC_URL) indexes DealSettled events into D1 (taojia-mainnet)
   └── Exact-match contract source verified on Robinhood Chain Blockscout via Sourcify
```

---

## 4. Key Architectural Components

### A. Smart Contracts (`contracts/src/`)

- **`TaojiaSettlement.sol` (`0xdb329cdbe1ff53665310f31fc2da242a7b373b1d` proxy / `0x08fa30b764c530dbd356c97b1ae140cfcb24d979` impl):**
  UUPS-upgradeable atomic DvP settlement contract (`Solidity 0.8.26`, Cancun EVM). Verifies buyer/seller EIP-712 `Deal` signatures, enforces per-deal `maxDealUsdg` (`1,000 USDG`), deadline (`<= 900s`), replay protection (`usedDealIds`), `paused` switch, and token allowlist (`11` admitted Stock Tokens). Settles in one transaction and emits `DealSettled`.
- **Admin Governance (`0xd12ef276d817004c35abd3f080d5b611eb9854bc`):**
  2-of-3 Gnosis Safe owning upgrade, pause, treasury, and token allowlist authority (`adminIsDeployer: false`).

### B. Canonical Dependencies & Token Infrastructure

- **USDG (`0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168`):** Canonical 6-decimal settlement currency supporting EIP-3009 `receiveWithAuthorization`.
- **Permit2 (`0x000000000022D473030F116dDEE9F6B43aC78BA3`):** Universal signature-based allowance router fallback.
- **Multicall3 (`0xcA11bde05977b3631167028862bE2a173976CA11`):** Batched onchain price, multiplier, pause, and balance reads.
- **Stock Token Standard (`ERC-8056`, `18` decimals):** Beacon `0xe10b6f6b275de231345c20d14ab812db62151b00`, Impl `0xb35490d6f9163de4f80d88dc75c3516eb64c5ae2` with `uiMultiplierScale = 1e18` (`balanceOfUI` / `uiMultiplier`).

### C. Protocol Packages, Cloudflare Worker & Web App

- **`packages/protocol`:** Shared EIP-712 `DEAL_TYPEHASH`, micro-unit codecs, `computeUsdgAmount`, `feeAmount` floor math, and `validateDealShape`.
- **`packages/engine`:** Runtime-neutral matching queue, concession curve, midpoint solver, offer schema validator, and sanitized LLM prompt builder.
- **`apps/worker` (`taojia-mainnet`):** Cloudflare Worker + SQLite-backed Durable Objects (`MandateBook`, `Negotiation`, `House`, `Scheduler`) + D1 (`taojia-mainnet`), minute price cron (Robinhood API + Chainlink guard), `eth_getLogs` settlement indexer (`LOG_RPC_URL`), and SIWE session auth (`taojia.io`).
- **`apps/web` (`taojia-web-mainnet`):** Next.js `15.5.29` App Router via `@opennextjs/cloudflare` featuring the interactive Three.js / GSAP / Cannon-es liquid-glass landing (`dragon_hero.glb` centerpiece with `HERO_MODEL` switch), 3D coin visuals (`HaggleStage`, `CoinView`), live DexScreener 15m charts, and US Eastern (`ET`) timestamps across all trading screens.

---

## 5. Technology Stack

- **Smart Contracts:** Solidity `0.8.26` (Cancun EVM), Foundry (`forge 1.7.1`)
- **Target Network:** Robinhood Chain Mainnet (`Chain ID: 4663`)
- **Web Frontend:** Next.js `15.5.29` (App Router), React `19.1.0`, TypeScript `5.9`, Tailwind CSS v4, Three.js `0.187`, GSAP `3.15.1`, Lenis `1.3.30`, Cannon-es `0.20`
- **Web3 Client:** `viem 2.57.11`, `wagmi 2.19`, `siwe 3.0.0`, `@tanstack/react-query 5.59`
- **Backend & Storage:** Cloudflare Workers, Durable Objects (`MandateBook`, `Negotiation`, `House`, `Scheduler`), Cloudflare D1, OpenNext (`@opennextjs/cloudflare 1.20.19`)
- **Oracles & Quotes:** Robinhood Live Quote API (`api.robinhood.com/rhj/prices/{symbol}`), Chainlink AggregatorV3 (`8` decimals), DexScreener chart embed
- **Testing & Verification:** `64` Foundry contract tests (+ `1` `MainnetForkTest`), `21` `node:test` protocol/engine/deploy tests, `103` Worker Vitest tests (`19` files), `8` Web Vitest tests (`4` files)

---

## 6. Live Mainnet Contract & Asset Addresses (Robinhood Chain 4663)

| Contract / Asset | Address | Role / Feed |
|---|---|---|
| **TaojiaSettlement (Proxy)** | `0xdb329cdbe1ff53665310f31fc2da242a7b373b1d` | Core atomic DvP settlement entry point |
| **TaojiaSettlement (Implementation)** | `0x08fa30b764c530dbd356c97b1ae140cfcb24d979` | UUPS logic contract (verified on Blockscout via Sourcify) |
| **Admin Safe (2-of-3)** | `0xd12ef276d817004c35abd3f080d5b611eb9854bc` | Protocol admin, pause, allowlist & upgrade authority |
| **Protocol Treasury** | `0xe3a03a6d325f2e294176f3a64fad1dffbeb465fd` | Fee recipient (`15 bps` buyer + `15 bps` seller) |
| **Global Dollar (USDG)** | `0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168` | Settlement stablecoin (`6` decimals, EIP-3009) |
| **Permit2** | `0x000000000022D473030F116dDEE9F6B43aC78BA3` | Canonical signature allowance router |
| **Apple Inc. (AAPL)** | `0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9` | Chainlink guard `0x6B22A786bAa607d76728168703a39Ea9C99f2cD0` |
| **NVIDIA Corp. (NVDA)** | `0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC` | Chainlink guard `0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15` |
| **Tesla, Inc. (TSLA)** | `0x322F0929c4625eD5bAd873c95208D54E1c003b2d` | Chainlink guard `0x4A1166a659A55625345e9515b32adECea5547C38` |
| **SPDR S&P 500 ETF (SPY)** | `0x117cc2133c37B721F49dE2A7a74833232B3B4C0C` | Chainlink guard `0x319724394D3A0e3669269846abE664Cd621f9f6A` |
| **Invesco QQQ Trust (QQQ)** | `0xD5f3879160bc7c32ebb4dC785F8a4F505888de68` | Chainlink guard `0x80901d846d5D7B030F26B480776EE3b29374C2ae` |
| **Microsoft Corp. (MSFT)** | `0xe93237C50D904957Cf27E7B1133b510C669c2e74` | Chainlink guard `0x45C3C877C15E6BA2EBB19eA114Ea508d14C1Af2E` |
| **Alphabet Inc. (GOOGL)** | `0x2e0847E8910a9732eB3fb1bb4b70a580ADAD4FE3` | Chainlink guard `0xF6f373a037c30F0e5010d854385cA89185AE638b` |
| **Amazon.com, Inc. (AMZN)** | `0x12f190a9F9d7D37a250758b26824B97CE941bF54` | Chainlink guard `0xD5a1508ceD74c084eBf3cBe853e2C968fB2a651C` |
| **Meta Platforms, Inc. (META)** | `0xc0D6457C16Cc70d6790Dd43521C899C87ce02f35` | Chainlink guard `0x7C38C00C30BEe9378381E7B6135d7283356D71b1` |
| **SpaceX Token (SPCX)** | `0x4a0E65A3EcceC6dBe60AE065F2e7bb85Fae35eEa` | Chainlink guard `0xB265810950ba6c5C0Ff821c9963014a56fD8Bffb` |
| **Anthropic Token (ANT)** | `0xbbB6c29bCc3a1028A2B54310DF73F4F7A3bcB373` | Robinhood API quote only (`feed: null`) |

---

## 7. Security, Trust & Risk Controls

1. **Non-Custodial Settlement:** `TaojiaSettlement` holds zero resting balances. USDG and Stock Tokens transfer directly between buyer and seller inside `settle()`, with an explicit `1,000 USDG` beta deal cap and `usedDealIds` replay protection.
2. **Encrypted Reserves & Prompt Isolation:** Private limit prices are encrypted with `AES-GCM` before storage, validated strictly on every agent turn, and stripped of arbitrary URLs, wallet addresses, and code payloads.
3. **Price Divergence & Halt Guards:** Quotes diverging by more than `3%` (`300 bps`) from Chainlink, quotes older than `300s`, spreads wider than `2%`, or tokens with `tokenPaused` / `oraclePaused` / `multiplierPending` automatically halt quoting.
4. **Cross-Site & Auth Hardening:** Sessions use SIWE (`taojia.io`) with origin verification on all state-changing routes and self-service non-US person attestation (`ATTESTATION_REQUIRED = "true"`).
5. **Audit Disclosure:** Contract source code is verified on Robinhood Chain Blockscout via Sourcify, while an independent third-party smart contract audit has not yet been completed (`un-audited beta` banner disclosed in app).
