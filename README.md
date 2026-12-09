<div align="center">

<img src="apps/web/public/og-banner.png" alt="Taojia — AI Agent OTC for Stock Tokens" width="100%" />

# TAOJIA 讨价

**Set a target and a private limit. Two agents bargain. You approve the result.**

Agent-negotiated OTC trades for Robinhood Chain Stock Tokens against USDG, with atomic, non-custodial settlement.

[App](https://taojia.asifaq.com) · [Testnet](https://testnet.taojia.asifaq.com) · [Brief](docs/BRIEF.md) · [Plan](docs/PLAN.md) · [Architecture](docs/ARCHITECTURE.md) · [Mainnet runbook](docs/MAINNET.md)

[![Testnet](https://img.shields.io/badge/Testnet-46630_live-CCFF00?style=flat-square&labelColor=111113)](docs/DEPLOYMENTS.md)
[![Mainnet](https://img.shields.io/badge/Mainnet-4663_live-CCFF00?style=flat-square&labelColor=111113)](docs/MAINNET.md)
[![Web](https://img.shields.io/badge/Web-Next.js_15_%C2%B7_React_19-ffffff?style=flat-square&labelColor=111113)](apps/web)
[![Contracts](https://img.shields.io/badge/Contracts-Solidity_0.8.26-8d9ba8?style=flat-square&labelColor=111113)](contracts/src)
[![Worker](https://img.shields.io/badge/API-Cloudflare_Workers-ffffff?style=flat-square&labelColor=111113)](apps/worker)

<img src="docs/assets/app.png" alt="Taojia testnet app: settings and faucet" width="100%" />

</div>

---

## Overview

*Tǎojià* (讨价) means to bargain over a price. A user posts a **mandate** (ticker, side, size, target and a secret reserve). Matching mandates are handed to two agents that exchange a bounded number of offers. Both parties sign the resulting deal, and one transaction swaps both assets. Taojia never holds user funds and never pays gas for them.

Stock Tokens are debt securities issued by Robinhood Assets (Jersey) Limited, not shares. Taojia is not affiliated with Robinhood. **The contract has not been externally audited.**

## How a deal works

```mermaid
flowchart LR
  M[Mandate<br/>reserve encrypted] --> B[MandateBook<br/>matching per ticker]
  B --> N[Negotiation<br/>up to 8 offers]
  L[LLM proposes] --> V[Code validator decides]
  V --> N
  N --> S[Both parties sign<br/>EIP-712 Deal]
  S --> T[settle on TaojiaSettlement<br/>sent by a human]
  T --> I[Indexer] --> H[History]
```

| Guarantee | How |
|---|---|
| The LLM never sees a reserve | Reserves are AES-GCM encrypted and read only by validator code |
| No custody | `settle()` moves USDG and the Stock Token in one transaction and leaves no balance behind |
| Safe against token admin changes | `settle()` rechecks pause state and `uiMultiplier` |
| Bounded exposure in beta | 1,000 USDG per deal, 0.15% fee per side, deadlines of at most 15 minutes |

## Repository layout

```
apps/
  web/            Next.js app (OpenNext on Cloudflare), wagmi + viem, SIWE
  worker/         API, Durable Objects, D1, price and indexer jobs
packages/
  protocol/       Deal type, EIP-712 hashing, amount math, ABIs
  engine/         Offer schema, validator, concession curve, matching (pure)
contracts/        TaojiaSettlement (UUPS), mocks, Foundry tests
config/           chain.json (testnet), chain.mainnet.json, policy.json
scripts/
  checks/         secrets, syntax and on-chain config gates
  deploy/         deployment runners (testnet and mainnet)
  e2e/            live testnet flows through the API and the browser
  verify/         read-only probes and mainnet fork test
  tools/          wallet and test-vector generators, D1 query
docs/             brief, plan, architecture, runbooks, verification log
evidence/         recorded proof for the claims in docs/
```

## Quick start

Requires Node 24 and pnpm 9.15.

```bash
git clone --recurse-submodules https://github.com/taojia-tech/taojia.git
cd taojia
pnpm install
pnpm run check:all      # secrets, syntax, unit, contract, worker and web tests, type checks
```

`forge` comes from a Windows-only dev dependency; on Linux or macOS use a local Foundry install.

## Common commands

| Task | Command |
|---|---|
| All checks | `pnpm run check:all` |
| Contract tests | `pnpm run contracts:test` |
| Settle real tokens on a mainnet fork | `pnpm run mainnet:fork-test` |
| Compare config with chain | `pnpm run check:config` |
| Deploy testnet API / web | `node scripts/deploy/deploy-worker.mjs` / `node scripts/deploy/deploy-web.mjs` |
| Fresh-wallet end-to-end on testnet | `node scripts/e2e/house-solo.mjs` |

Pushing to `main` verifies and deploys **testnet** only. Mainnet is deployed by hand, following [docs/MAINNET.md](docs/MAINNET.md).

## Try it on testnet

1. Get gas from the [Robinhood Chain testnet faucet](https://faucet.testnet.chain.robinhood.com/).
2. Open [Settings](https://testnet.taojia.asifaq.com/settings), connect on chain 46630, sign in and attest.
3. Mint mock USDG or a mock Stock Token in the **Testnet faucet** panel.
4. Create a small mandate (up to 100 USDG, any ticker except ANT). The house desk answers if nobody else does.
5. Approve the deal and send `settle()` within 15 minutes.

## Deployments

| Network | Settlement proxy | Status |
|---|---|---|
| Robinhood Chain testnet (46630) | `0xe628ebc6180e136e36d812575f2ffc46e2ccffdd` | Live, mock tokens and prices |
| Robinhood Chain mainnet (4663) | `0xdb329cdbe1ff53665310f31fc2da242a7b373b1d` | Live at [taojia.asifaq.com](https://taojia.asifaq.com) |

## Documentation

| Document | Contents |
|---|---|
| [BRIEF](docs/BRIEF.md) | Product decisions and risks (Indonesian) |
| [PLAN](docs/PLAN.md) | Implementation specification (Indonesian) |
| [ARCHITECTURE](docs/ARCHITECTURE.md) | Components and design reasons |
| [RUNBOOK](docs/RUNBOOK.md) | Testnet operations |
| [MAINNET](docs/MAINNET.md) | Mainnet launch and emergency steps |
| [DEPLOYMENTS](docs/DEPLOYMENTS.md) | Addresses and Workers |
| [VERIFICATION](docs/VERIFICATION.md) | What has been proven, with evidence |

## Security

Secrets never enter the repository: Worker secrets live in Cloudflare, deploy keys in the git-ignored `contracts/.env`. `pnpm check` rejects key-like strings.
