# Taojia Testnet Finalization Implementation Plan

> **For agentic workers:** Execute inline task by task with regression tests and review checkpoints.

**Goal:** Bring the deployed Robinhood Chain testnet app into agreement with the Taojia brief and implementation plan, verify the complete user journey and UI, and deploy the verified build to Cloudflare testnet.

**Architecture:** Keep the Worker API as the source of truth for snake-case request validation and persisted state. Add explicit web client serialization/normalization at the API boundary. Complete mandate and negotiation status transitions in the existing Durable Object/indexer flow, and expose configured house state without claiming mainnet liquidity. Keep all on-chain settlement, SIWE, and testnet mock boundaries intact.

**Tech Stack:** pnpm workspaces, TypeScript, Next.js 15/OpenNext, Cloudflare Workers/Durable Objects/D1, Vitest, Foundry, Playwright, Wrangler.

**Spec:** `Taojia — Developer Brief (Final).md`; `Taojia — Implementation Plan.md`; `docs/ARCHITECTURE.md`; `docs/VERIFICATION.md`.

## Global Constraints

- Target only Robinhood Chain testnet, chain ID 46630, and the existing mock settlement deployment.
- Never log, return, or send encrypted mandate reserves to the LLM.
- Preserve EIP-712 field order, settlement ABI, token address allowlisting, and atomic no-custody contract behavior.
- Keep all money arithmetic in integer strings/BigInt; no floating-point money calculations.
- Do not expose secret values, private keys, wallet files, or Cloudflare secret values.
- UI and API must label mock prices and testnet tokens as testnet data.
- Deploy only after the full applicable local verification and browser E2E pass.

---

### Task 1: Establish current verification and exact API contract

**Files:**
- Inspect: `apps/web/src/lib/api.ts`, `apps/web/src/lib/types.ts`, `apps/worker/src/lib/validation.ts`, `apps/worker/src/routes/*.ts`, `apps/worker/src/db.ts`, `apps/worker/src/do/*.ts`.
- Test: `apps/worker/test/`, `apps/web` typecheck/build.

- [ ] Run repository checks and record baseline failures without changing code.
- [ ] Add failing Worker/API boundary tests for mandate create fields, negotiation response shape, house signatures, and deal package shape.
- [ ] Add web API client tests for outbound mandate/sign payload serialization and inbound mandate/negotiation/deal normalization.

### Task 2: Repair web–Worker API integration

**Files:**
- Modify: `apps/web/src/lib/api.ts`, `apps/web/src/lib/types.ts`, `apps/web/src/app/(site)/mandates/new/page.tsx`, `apps/web/src/app/(site)/approval/[dealId]/page.tsx`.
- Test: web API client tests and Worker route tests.

**Interface:** `createMandate` serializes `CreateMandateInput` to Worker `CreateMandateInput`; `getNegotiation` maps `{ negotiation, offers }` into `Negotiation`; `getDeal` maps the Worker deal and settle package into `DealPackage`; `signNegotiation` serializes `{ role, dealSig, auth?, permit? }` into `{ role, deal_signature, payment? }`.

- [ ] Implement failing tests using actual route response examples.
- [ ] Implement serializers and normalizers with explicit runtime guards and useful API errors.
- [ ] Verify web forms and approval component consume normalized responses without unsafe casts.

### Task 3: Complete deal signatures and mandate lifecycle

**Files:**
- Modify: `apps/worker/src/routes/negotiations.ts`, `apps/worker/src/routes/deals.ts`, `apps/worker/src/db.ts`, `apps/worker/src/do/mandate-book.ts`, `apps/worker/src/do/negotiation.ts`, `apps/worker/src/cron/indexer.ts`.
- Test: Worker route/DO/indexer tests.

- [ ] Add failing tests proving house signature plus human signature satisfies both deal parties and persists payment authorization fields.
- [ ] Add failing tests for mandate outcomes after deal settlement, failure, cancellation, expiry, and partial fill.
- [ ] Implement effective-party signature resolution and status transitions; preserve/requeue only genuine unfilled residual quantity after a settled partial fill.
- [ ] Ensure cancellation cannot leave an open queue entry matchable and stale queue entries are discarded.

### Task 4: Make testnet house transparency match runtime

**Files:**
- Modify: `apps/worker/src/routes/house.ts`, `apps/worker/src/do/house.ts`, `apps/worker/src/lib/house.ts`, `apps/web/src/app/(site)/house/page.tsx`, `apps/web/src/lib/types.ts`.
- Test: Worker house tests and browser UI checks.

- [ ] Define a testnet state response that reports configured availability, safe inventory/PnL state, limits, and an explicit testnet/mock label.
- [ ] Do not imply that a disabled or unfunded house provides live liquidity.
- [ ] Verify house UI renders enabled, disabled, halted, and empty-inventory states accessibly.

### Task 5: Complete UI/UX and end-to-end testnet journey

**Files:**
- Modify as needed: `apps/web/src/components/app/wallet-button.tsx`, `apps/web/src/components/auth.tsx`, app pages/components, `scripts/e2e/browser-negotiation.mjs`, `docs/VERIFICATION.md`.
- Test: Playwright browser E2E on local or deployed testnet.

- [ ] Cover SIWE wallet connect, attestation, mandate create/list/cancel, matching, transcript, approval signatures, settlement, and history.
- [ ] Cover responsive desktop/mobile layouts, empty/error/loading states, console errors, and explicit testnet/mock disclosure.
- [ ] Use test wallets only; do not print private keys or persist them in evidence.
- [ ] Save sanitized evidence with URLs, step results, screenshots, and transaction hashes only.

### Task 6: Full verification and Cloudflare testnet rollout

**Files:**
- Modify: `docs/VERIFICATION.md`, `docs/RUNBOOK.md`, deployment script/evidence only where needed.

- [ ] Run `pnpm check:all`, `pnpm web:build`, `pnpm contracts:build`, `pnpm worker:typecheck`, and the Playwright testnet flow.
- [ ] Verify Cloudflare account/Worker/D1 bindings and current chain/testnet configuration without displaying secrets.
- [ ] Deploy Worker and web using the testnet-specific configs and existing authenticated Wrangler session.
- [ ] Verify live web routes, API health/tokens/house/CORS/auth, a full real test-wallet flow, and D1/indexer status.
- [ ] Update evidence and docs with observed results; list any blocker that cannot be resolved without external funding, provider quota, or credentials.

## Execution record — 4 Dec 2026

- [x] API serialization/normalization, Worker deal/mandate lifecycle, house transparency, premium payment and wallet selection gaps patched with regression tests.
- [x] UI fixes: EIP-712 deal validation, micro-unit price formatting, nullable history rows, settled-state confirmation, expired guards and mobile overflow/rail clearance.
- [x] Testnet RPC verified against chain 46630; testnet-only config moved to the verified Robinhood Sepolia endpoint after the official public RPC failed from the deploy runner. Mainnet config untouched.
- [x] Cloudflare testnet Worker and web deployed; live E2E evidence recorded in `docs/VERIFICATION.md` §17.
- [x] `/house` transparency now values onchain holdings directly; live API confirms 10 allowed ticker balances, separate from tracked PnL.
- [x] `pnpm check:all` (including 77 Worker tests), `pnpm check:config`, production web build, live routes/API and browser E2E completed successfully.
- [ ] Mainnet preparation remains separate: production contracts, real assets/price feeds, provider credentials, threat model/security audit, compliance/legal review and mainnet funding are outside this testnet rollout.

