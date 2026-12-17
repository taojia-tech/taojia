<div align="center">

<img src="apps/web/public/og-banner.png" alt="Taojia — AI Agent OTC for Stock Tokens" width="100%" />

# TAOJIA 讨价

**AI-Agent OTC Negotiation for Robinhood Chain Stock Tokens**

*Set a target and a private limit. Two agents bargain. You approve the result.*

🌐 **App:** [taojia.io](https://taojia.io) · 📋 **Mandates:** [`/mandates`](https://taojia.io/mandates) · ➕ **New Mandate:** [`/mandates/new`](https://taojia.io/mandates/new) · 🏦 **House Desk:** [`/house`](https://taojia.io/house) · 📜 **History:** [`/history`](https://taojia.io/history) · 🔐 **Contracts:** [`/contracts`](https://taojia.io/contracts) · ⚙️ **Settings:** [`/settings`](https://taojia.io/settings) · 📄 **Report:** [`docs/taojia_report.md`](docs/taojia_report.md) · 𝕏 **[@taojia_ai](https://x.com/taojia_ai)**

*Autonomous AI agents negotiate Stock Tokens privately off-book and settle atomically against USDG on Robinhood Chain Mainnet (`4663`), with zero resting custody.*

[![Chain](https://img.shields.io/badge/Chain-Robinhood%20Mainnet%204663-CCFF00?style=flat-square&labelColor=111113)](#-live-robinhood-mainnet-deployments-chain-id-4663)
[![Live](https://img.shields.io/badge/Live-taojia.io-10B981?style=flat-square&labelColor=111113)](https://taojia.io)
[![Web](https://img.shields.io/badge/Web-Next.js_15_%C2%B7_React_19-7C3AED?style=flat-square&labelColor=111113)](apps/web)
[![Contracts](https://img.shields.io/badge/Contracts-Solidity_0.8.26_%C2%B7_Cancun-F59E0B?style=flat-square&labelColor=111113)](contracts/src)
[![Worker](https://img.shields.io/badge/API-Cloudflare_Workers_%C2%B7_DO-F38020?style=flat-square&labelColor=111113)](apps/worker)
[![Assets](https://img.shields.io/badge/Assets-11_Stock_Tokens-D4AF37?style=flat-square&labelColor=111113)](#-admitted-assets)

<img src="docs/assets/app.png" alt="Taojia mainnet app overview" width="100%" />

</div>

---

## ⚡ Overview

**TAOJIA (讨价)** is a non-custodial, agent-to-agent OTC dark-pool protocol for **Robinhood Chain Mainnet (`4663`)** Stock Tokens settled against **USDG**. Instead of exposing limit prices on a public order book or taking AMM slippage, users post a target price and an encrypted private reserve limit. Matched mandates enter an off-book AI negotiation room (`Negotiation` Durable Object) and output a single **EIP-712 Deal** that settles wallet-to-wallet in one atomic transaction.

Core protocol behaviors:

1. **Encrypted Private Limits.** Reserve prices (`Never pay above` / `Never sell below`) are encrypted with `AES-GCM` before storage, never revealed to the counterparty, and never passed into external prompts.
2. **Off-Book AI Bargaining.** Matched orders run up to `4` offers per side (`8` total, `20s` turn timeout, `300s` room timeout) using Gemini with a deterministic quarter-step concession curve fallback, solving at midpoint floored to `6` decimals.
3. **Atomic Wallet-to-Wallet Settlement.** `TaojiaSettlement` holds zero resting user funds. Assets move directly between buyer and seller inside `settle()` via EIP-3009 (`receiveWithAuthorization`), EIP-2612 (`permit`), Permit2, or standard allowance (`0.15%` fee per side, `1,000 USDG` beta deal cap).
4. **Robinhood Live Pricing + Chainlink Guard.** Stock references read live mid-prices from `api.robinhood.com/rhj/prices/{symbol}`, cross-checked against Chainlink AggregatorV3 (`3%` divergence halt + automatic fallback on stale/wide quotes) across `10` equity/ETF tickers, plus Robinhood API pricing for `ANT`.
5. **24/5 House Liquidity Desk.** An optional, transparent first-party House Desk (`taojia-mainnet`) quotes all `11` Stock Tokens (`$100` max per deal, `$300` max inventory per ticker, `$20` daily stop-loss) via offline EIP-3009 / EIP-2612 signatures.

---

## 🏛️ Core Value Proposition

* **Zero Limit Leakage:** Counterparties only see negotiated offer turns and sanitized explanations — never your reserve ceiling or floor.
* **Zero Resting Custody:** No vaults, no pre-deposit lockups, and no pooled LP exposure. Funds stay in your wallet until `settle()` executes atomically.
* **Guaranteed Fair Midpoint:** Overlapping rounds solve at `(bid + ask) / 2` floored to `6` decimals, respecting each side's `minFillPct` (default `50%`).
* **Oracle-Guarded Execution:** Stale feeds, wide spreads (`> 2%`), oracle divergence (`> 3%`), `tokenPaused`, `oraclePaused`, or pending `uiMultiplier` updates automatically halt affected tickers.
* **2-of-3 Safe Governance:** Upgrade, pause, treasury, and token allowlist controls are held by a 2-of-3 Gnosis Safe (`0xd12ef2...854bc`), never by the deployer EOA.

---

## 🔬 Protocol Architecture

```mermaid
flowchart LR
    subgraph Client["🖥️ Web Terminal (taojia.io)"]
        UI["Next.js 15 App<br/>3D Stage · Mandate Desk · Chart"]
        Wallet["Wallet + SIWE<br/>Non-US Attestation · EIP-712 Sign"]
    end

    subgraph Worker["⚡ Cloudflare Worker (api.taojia.io)"]
        Book["MandateBook DO<br/>Overlap Match Engine"]
        Room["Negotiation DO<br/>Gemini + Curve · Midpoint Solve"]
        House["House DO<br/>$100 Deal / $300 Ticker Cap"]
        Cron["Cron & Indexer<br/>Robinhood API + Chainlink + eth_getLogs"]
        D1[("D1 taojia-mainnet<br/>Encrypted Reserves · Deals")]
    end

    subgraph Chain["⛓️ Robinhood Chain Mainnet (4663)"]
        Settle["TaojiaSettlement (UUPS)<br/>Atomic DvP · 0.15% Fee/Side"]
        USDG["USDG (EIP-3009)"]
        Stocks["11 Stock Tokens (ERC-8056)"]
        Safe["2-of-3 Admin Safe"]
    end

    UI --> Wallet
    Wallet --> Book
    Book --> Room
    Book --> House
    House --> Room
    Cron --> D1
    Room --> D1
    Room --> Settle
    Settle --> USDG
    Settle --> Stocks
    Safe --> Settle
```

### Negotiation & Settlement Pipeline

1. **Stage 1 — Mandate & Encryption.** Connect on Robinhood Chain (`4663`), sign in with SIWE, confirm non-US attestation, and submit a mandate (`Target`, encrypted `Reserve`, `minFillPct`, and US Eastern expiry).
2. **Stage 2 — Matching (`MandateBook`).** Opposite mandates on the same ticker with overlapping reserves match deterministically by largest overlap and oldest mandate tie-break (or route to the House Desk when enabled).
3. **Stage 3 — Sealed Haggling (`Negotiation`).** Agents exchange up to `8` turns (`20s`/turn). Once quotes cross, the room locks a `15`-minute EIP-712 `Deal`.
4. **Stage 4 — Atomic `settle()`.** Both sides sign the `Deal` and attach payment authorizations; the human settler submits `TaojiaSettlement.settle()` onchain, transferring Stock Tokens and USDG in one transaction.

---

## 🖥️ Platform Interfaces

| Route | Purpose |
|---|---|
| `/` | Interactive 3D liquid-glass landing (`dragon_hero.glb`, 11 token crystal shards & rings) |
| `/mandates` | Live mandate book and active user positions (`3` free / `20` premium active cap) |
| `/mandates/new` | Create Buy/Sell mandates with 3-row price ruler, live Robinhood mid-price & DexScreener 15m chart |
| `/negotiations/[id]` | Live SSE negotiation room transcript, countdowns (US Eastern) and midpoint deal output |
| `/approval/[dealId]` | EIP-712 Deal signing, EIP-3009 / EIP-2612 / Permit2 / approve flows, and onchain `settle()` |
| `/house` | Real-time House Desk inventory read from chain, spread/risk parameters, and daily PnL |
| `/history` | Settled deals ledger indexed from `DealSettled` logs with Blockscout tx links |
| `/contracts` | Verified mainnet contracts (`Settlement`, `Admin Safe`, `Treasury`, `USDG`, `11` Stock Tokens) |
| `/settings` | Wallet connection, SIWE session, non-US self-attestation, and premium tier status |

---

## 📁 Repository Structure

```text
taojia/
├── apps/
│   ├── web/                           # Next.js 15 App Router frontend (OpenNext on Cloudflare Workers)
│   │   ├── src/app/(landing)/         # Three.js / GSAP / Cannon-es 3D landing stage
│   │   ├── src/app/(site)/            # Trading app pages (/mandates, /negotiations, /approval, /house, /history, /contracts, /settings)
│   │   ├── src/components/            # 3D coins, DexScreener chart, SIWE auth, wallet modal
│   │   ├── wrangler.mainnet.jsonc     # Custom domains: taojia.io & www.taojia.io (308 -> taojia.io)
│   │   └── test/                      # Web Vitest suites
│   └── worker/                        # Cloudflare Worker API + Durable Objects + D1
│       ├── src/do/                    # MandateBook, Negotiation, House, Scheduler
│       ├── src/cron/                  # Price updater (Robinhood + Chainlink), deal expiry, log indexer
│       ├── src/routes/                # REST + SSE endpoints
│       ├── wrangler.mainnet.toml      # Custom domain: api.taojia.io, D1 taojia-mainnet
│       └── test/                      # Worker Vitest suites
├── contracts/                         # Solidity 0.8.26 (Cancun) + Foundry suites
│   └── src/TaojiaSettlement.sol       # UUPS atomic DvP settlement contract
├── packages/
│   ├── protocol/                      # EIP-712 Deal types, digest, fee & amount math
│   └── engine/                        # Matching queue, concession curve, prompt & offer validation
├── config/
│   ├── chain.mainnet.json             # Canonical Robinhood Chain 4663 addresses, feeds & APIs
│   └── policy.json                    # Settlement, negotiation, matching, house & tier policy
├── scripts/
│   ├── checks/                        # Secret, syntax & live mainnet config consistency checks
│   ├── deploy/                        # Safe, settlement, worker & web mainnet deployment runners
│   └── verify/                        # Readiness, verification & mainnet fork test runners
├── docs/                              # Architecture, Brief, Plan, Mainnet runbook & Project report
└── evidence/deploy/                   # Mainnet deployment & verification manifests
```

---

## 🛠️ Tech Stack

- **Frontend:** Next.js `15.5.29` (App Router), React `19.1.0`, TypeScript `5.9`, Tailwind CSS v4, Three.js `0.187`, GSAP `3.15.1`, Lenis `1.3.30`, Cannon-es `0.20`
- **Web3 Client:** `viem 2.57.11`, `wagmi 2.19`, `siwe 3.0.0`, `@tanstack/react-query 5.59`
- **Contracts:** Solidity `0.8.26` (Cancun EVM), Foundry (`forge 1.7.1`)
- **Backend:** Cloudflare Workers, Durable Objects (`MandateBook`, `Negotiation`, `House`, `Scheduler`), Cloudflare D1, OpenNext (`@opennextjs/cloudflare 1.20.19`)
- **Market Data:** Robinhood Live Quote API (`api.robinhood.com/rhj/prices/{symbol}`), Chainlink AggregatorV3, DexScreener

---

## 🚀 Quickstart & Local Development

### Prerequisites

- **Node.js** `24.x` · **pnpm** `9.15` · **Foundry** (`forge`)

### 1. Install

```bash
pnpm install --frozen-lockfile --ignore-scripts
```

### 2. Run Verification & Test Suites

```bash
pnpm run check              # Secrets & syntax checks
pnpm run test               # Protocol, engine & deploy unit tests (node:test)
pnpm run contracts:test     # Foundry smart contract tests
pnpm run worker:test        # Worker Vitest suite
pnpm run web:test           # Web Vitest suite
pnpm run worker:typecheck   # Worker TypeScript check
pnpm run web:typecheck      # Web TypeScript check
pnpm run check:config -- --mainnet  # Live mainnet contract & feed consistency check
```

### 3. Build & Deploy Mainnet

```bash
pnpm run deploy:worker:mainnet   # Migrate D1 & deploy api.taojia.io
pnpm run deploy:web:mainnet      # Build OpenNext bundle & deploy taojia.io
```

*(CI via `.github/workflows/deploy.yml` automatically runs full verification and deploys mainnet to `taojia.io` and `api.taojia.io` on every push to `main`.)*

---

## 🌐 Live Robinhood Mainnet Deployments (Chain ID: 4663)

**Verification:** Exact match verified on Robinhood Chain Blockscout via Sourcify · **Manifest:** [`evidence/deploy/mainnet-4663-settlement.json`](evidence/deploy/mainnet-4663-settlement.json)

| Contract / Role | Address | Notes |
|---|---|---|
| **TaojiaSettlement (Proxy)** | [`0xdb329cdbe1ff53665310f31fc2da242a7b373b1d`](https://robinhoodchain.blockscout.com/address/0xdb329cdbe1ff53665310f31fc2da242a7b373b1d) | Active settlement entry point (`11` allowlisted tokens) |
| **TaojiaSettlement (Implementation)** | [`0x08fa30b764c530dbd356c97b1ae140cfcb24d979`](https://robinhoodchain.blockscout.com/address/0x08fa30b764c530dbd356c97b1ae140cfcb24d979) | UUPS logic (`maxDealUsdg = 1,000 USDG`, `feeBpsEach = 15`) |
| **Admin Safe (2-of-3)** | [`0xd12ef276d817004c35abd3f080d5b611eb9854bc`](https://robinhoodchain.blockscout.com/address/0xd12ef276d817004c35abd3f080d5b611eb9854bc) | Multisig admin (`adminIsDeployer: false`) |
| **Protocol Treasury** | [`0xe3a03a6d325f2e294176f3a64fad1dffbeb465fd`](https://robinhoodchain.blockscout.com/address/0xe3a03a6d325f2e294176f3a64fad1dffbeb465fd) | Protocol fee receiver |
| **Global Dollar (USDG)** | [`0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168`](https://robinhoodchain.blockscout.com/address/0x5fc5360D0400a0Fd4f2af552ADD042D716F1d168) | Settlement currency (`6` decimals, EIP-3009) |
| **Permit2** | [`0x000000000022D473030F116dDEE9F6B43aC78BA3`](https://robinhoodchain.blockscout.com/address/0x000000000022D473030F116dDEE9F6B43aC78BA3) | Signature allowance router |

---

## 🪙 Admitted Assets

All `11` Stock Tokens (`ERC-8056`, `18` decimals) are allowlisted in `TaojiaSettlement` and quoted by both P2P mandates and the House Desk:

| Ticker | Token Address | Chainlink Guard Feed | Primary Price Source |
|---|---|---|---|
| **AAPL** | [`0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9`](https://robinhoodchain.blockscout.com/address/0xaF3D76f1834A1d425780943C99Ea8A608f8a93f9) | `0x6B22A786bAa607d76728168703a39Ea9C99f2cD0` | Robinhood API + Chainlink guard |
| **NVDA** | [`0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC`](https://robinhoodchain.blockscout.com/address/0xd0601CE157Db5bdC3162BbaC2a2C8aF5320D9EEC) | `0x379EC4f7C378F34a1B47E4F3cbeBCbAC3E8E9F15` | Robinhood API + Chainlink guard |
| **TSLA** | [`0x322F0929c4625eD5bAd873c95208D54E1c003b2d`](https://robinhoodchain.blockscout.com/address/0x322F0929c4625eD5bAd873c95208D54E1c003b2d) | `0x4A1166a659A55625345e9515b32adECea5547C38` | Robinhood API + Chainlink guard |
| **SPY** | [`0x117cc2133c37B721F49dE2A7a74833232B3B4C0C`](https://robinhoodchain.blockscout.com/address/0x117cc2133c37B721F49dE2A7a74833232B3B4C0C) | `0x319724394D3A0e3669269846abE664Cd621f9f6A` | Robinhood API + Chainlink guard |
| **QQQ** | [`0xD5f3879160bc7c32ebb4dC785F8a4F505888de68`](https://robinhoodchain.blockscout.com/address/0xD5f3879160bc7c32ebb4dC785F8a4F505888de68) | `0x80901d846d5D7B030F26B480776EE3b29374C2ae` | Robinhood API + Chainlink guard |
| **MSFT** | [`0xe93237C50D904957Cf27E7B1133b510C669c2e74`](https://robinhoodchain.blockscout.com/address/0xe93237C50D904957Cf27E7B1133b510C669c2e74) | `0x45C3C877C15E6BA2EBB19eA114Ea508d14C1Af2E` | Robinhood API + Chainlink guard |
| **GOOGL** | [`0x2e0847E8910a9732eB3fb1bb4b70a580ADAD4FE3`](https://robinhoodchain.blockscout.com/address/0x2e0847E8910a9732eB3fb1bb4b70a580ADAD4FE3) | `0xF6f373a037c30F0e5010d854385cA89185AE638b` | Robinhood API + Chainlink guard |
| **AMZN** | [`0x12f190a9F9d7D37a250758b26824B97CE941bF54`](https://robinhoodchain.blockscout.com/address/0x12f190a9F9d7D37a250758b26824B97CE941bF54) | `0xD5a1508ceD74c084eBf3cBe853e2C968fB2a651C` | Robinhood API + Chainlink guard |
| **META** | [`0xc0D6457C16Cc70d6790Dd43521C899C87ce02f35`](https://robinhoodchain.blockscout.com/address/0xc0D6457C16Cc70d6790Dd43521C899C87ce02f35) | `0x7C38C00C30BEe9378381E7B6135d7283356D71b1` | Robinhood API + Chainlink guard |
| **SPCX** | [`0x4a0E65A3EcceC6dBe60AE065F2e7bb85Fae35eEa`](https://robinhoodchain.blockscout.com/address/0x4a0E65A3EcceC6dBe60AE065F2e7bb85Fae35eEa) | `0xB265810950ba6c5C0Ff821c9963014a56fD8Bffb` | Robinhood API + Chainlink guard |
| **ANT** | [`0xbbB6c29bCc3a1028A2B54310DF73F4F7A3bcB373`](https://robinhoodchain.blockscout.com/address/0xbbB6c29bCc3a1028A2B54310DF73F4F7A3bcB373) | `—` | Robinhood API |

---

## 🔐 Security Model

- **No Custody Prior to `settle()`:** `TaojiaSettlement` holds zero user balances; USDG and Stock Tokens transfer wallet-to-wallet in one atomic transaction.
- **Encrypted & Isolated Reserves:** Private reserve limits are encrypted (`AES-GCM`) and never exposed to counterparties or LLM prompts.
- **Bounded Execution:** `1,000 USDG` beta deal cap, `900s` settlement deadline, replay-protected `usedDealIds`, and 2-of-3 Safe emergency pause (`setPaused`) & token allowlisting (`setTokenAllowed`).
- **Audit Scope:** Contract source is verified on Blockscout via Sourcify, and internal suites cover contracts, protocol math, negotiation engine, Worker, and Web; an independent third-party audit has not yet been completed.

---

## 📚 Documentation

| Document | Contents |
|---|---|
| [`docs/taojia_report.md`](docs/taojia_report.md) | Full project report, value proposition, flow & mainnet registry |
| [`docs/BRIEF.md`](docs/BRIEF.md) | Product decisions and risk model (Indonesian) |
| [`docs/PLAN.md`](docs/PLAN.md) | Implementation specification (Indonesian) |
| [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) | Component boundaries and design rationale |
| [`docs/MAINNET.md`](docs/MAINNET.md) | Mainnet operations and emergency runbook |

---

<div align="center">

**TAOJIA 讨价** · Robinhood Chain Mainnet `4663` · [taojia.io](https://taojia.io)

*Set a target and a private limit. Two agents bargain. You approve the result.*

</div>
