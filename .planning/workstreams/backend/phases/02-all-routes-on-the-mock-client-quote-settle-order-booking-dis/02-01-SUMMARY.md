---
phase: 02-all-routes-on-the-mock-client-quote-settle-order-booking-dis
plan: 01
subsystem: api
tags: [nextjs, typescript, zod, viem, eip712, idempotency, mock-chain]
status: complete

requires:
  - phase: 01-01
    provides: "ChainClient and mock, @ethcm/api types, ApiException, parseQr stub"
provides:
  - "POST /api/quote, POST /api/settle, GET /api/order/:id on the mock chain"
  - "route(), readJson() and shared zod pieces; Store interface with a memory implementation"
  - "Allowlist, THB/USDC rate with fallbacks, bigint money helpers"
affects: [backend plan 02-02, backend phase 3, frontend API client]

tech-stack:
  added: [zod 4.6.7]
  patterns:
    - "Settle takes status from the chain; the store only holds one payout record per order"
    - "Dependencies (chain, store, rate, clock, fetch) are passed in, so tests use no network"

key-files:
  created:
    - backend/lib/settle.ts
    - backend/lib/quote.ts
    - backend/lib/rate.ts
    - backend/lib/store/index.ts
    - backend/lib/store/memory.ts
    - backend/lib/http.ts
    - backend/lib/money.ts
    - backend/lib/allowlist.ts
    - backend/lib/time.ts
    - backend/app/api/quote/route.ts
    - backend/app/api/settle/route.ts
    - "backend/app/api/order/[id]/route.ts"
  modified:
    - backend/lib/errors.ts
    - backend/package.json
    - pnpm-lock.yaml
    - backend/CLAUDE.md
    - backend/README.md

key-decisions:
  - "payout:<orderId> is SET NX with no expiry, so an order can never get a second ref"
  - "The allowlist has separate proxy-id and seller checks, so neither kind of entry passes as the other"
  - "Order ids are format-checked and lower-cased before they become store keys"
  - "Receipt rate and rate.thbPerUsdc are the mid-market rate; the spread is in tokenAmount"

requirements-completed: []

commits: 3
plan_head_before: ffabdc12e11e1eac4799897b8e4cb7e59a6d20e4
plan_head_after: 3fdcbcac27026110207bf9dbdc6ea6a4076251bd

actuals:
  tokens: 15501
  tasks: 3
  commits: 3

duration: 6min
completed: 2026-12-26
---

# Phase 2 Plan 01: Quick Pay API on the mock chain Summary

**Signed EIP-712 quotes for allowlisted PromptPay QRs, and a settle sequence that gives one payout record and one DEMO ref across parallel calls, repeats and crashes.**

## Task Commits

1. **Task 1: store, request parsing, allowlist, rate** - `9daf712`
2. **Task 2: quote route** - `8d4f8fe`
3. **Task 3: settle and order routes** - `3fdcbca`

`requirements-completed` is empty because SPEC-4.2-P2 also needs plan 02-02.

## Must-have coverage

| Truth | Tests |
| --- | --- |
| Allowlisted QR gets a signed quote, any other NOT_ALLOWED | `quote.test.ts`: "signs a quote for an allowlisted QR", "covers %s with the signature", "answers NOT_ALLOWED for a QR that is not on the list", "allows nothing when the list is empty" |
| Over 5 USDC gets OVER_CAP | `quote.test.ts`: "allows exactly 5 USDC", "answers OVER_CAP for %s" |
| Many settles give one payout record and one ref | `settle.test.ts`: "gives one payout and one ref for 10 parallel calls", "gives the same answer when called again", "keeps the first ref when a second worker gets past the lock" |
| Failure between any two steps is retried without a second payout | `settle.test.ts`: "failure between any two steps" (every store and chain call, before and after, process dies or errors once), plus the named crash tests |

## Verification

- `pnpm -r typecheck`: exit 0.
- `pnpm -r test`: 12 files, 191 tests passed.
- `pnpm -r build`: exit 0; routes `/api/health`, `/api/order/[id]`, `/api/quote`, `/api/settle`.
- Built server on a free port, `CHAIN_MODE=mock`: quote, 5 parallel settles and order all returned one ref, `DEMO-0001`. Zero hash, other QR, over cap and unknown order gave TX_NOT_FOUND, NOT_ALLOWED, OVER_CAP and 404.
- Mutation check: dropping SET NX on the payout record, or paying out after `markProcessing` found the order ended, each fails a test. The first one passed the first version of the race test, which was rewritten.

## Deviations from Plan

**1. [Rule 2 - Security] Order id checked before it becomes a store key.** Without it, `GET /api/order/<id>:paymentTx` would read another key. In `lib/settle.ts` (`loadOrder`).

**2. [Rule 2 - Security] `isAllowedProxy` and `isAllowedSeller` instead of one check.** A QR naming a seller address as its proxy id cannot pass on the seller's entry.

**3. Small additions.** `lib/time.ts` (shared clock), `test/qr-payload.ts` (test QR builder), status override in `lib/errors.ts`. A failed lock release is ignored so it cannot replace the settle result.

**4. [CLAUDE.md] `backend/CLAUDE.md` and `backend/README.md` updated** (AGENTS.md section 8). Plan 02-02 task 3 rewrites them again.

STATE.md, ROADMAP.md, handover.md and `.planning/WINDOWS.md` were left to the orchestrator, as instructed.

## Known Stubs

None added. `lib/qr.ts` is still the phase 1 stub until `@ethcm/qr` is merged, and the store is in memory until phase 3.

## Notes for Phase 3

- The memory store is per process. Do not run `live` on it: two instances could give one order two refs. In Redis, `payout:*` keys need no TTL and no eviction.
- `errorResponse` logs unknown errors whole. RPC errors can carry the RPC URL.
- A retry on a `processing` order pays out even after `processingTimeout`, when the payer can already refund. Harmless with the simulated payout (spec 3.3).
- QUOTE_EXPIRED assumes the RPC node is less than 60 s behind. If it lags more, a paid order can be reported expired; the frontend should still offer a retry.
- The settle route has no `maxDuration` yet (spec 3.3).

## Threat Flags

| Flag | File | Description |
|------|------|-------------|
| threat_flag: no-rate-limit | backend/app/api/quote/route.ts | Unauthenticated; anyone holding an allowlisted QR payload can create quotes, each stored for 7 days |

## Not verified

Live mode, Redis, Vercel, `next dev`, a browser client, signature acceptance by the deployed contract, and rate failover against the real feeds (unit tests only).

## Self-Check: PASSED

All listed files exist and `9daf712`, `8d4f8fe`, `3fdcbca` are ancestors of HEAD.
