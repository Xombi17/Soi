---
phase: 04-booking-routes-on-arbitrum-evidence-ruling-poller
plan: 01
subsystem: api
tags: [viem, arbitrum, kleros, booking, evidence]

requires:
  - phase: 03-real-optimism-client-settle-sequence-redis-lock-deploy-to-ve
    provides: live chain client shape, store, error handling
provides:
  - BOOKING_MODE switch, so booking goes live without any Quick Pay setting
  - live BookingClient on Arbitrum (status, dispute id, ruling, tx hashes, arbitration cost)
  - watch-dispute.mjs (read only) and booking-testnet.mjs (file, evidence, check)
affects: [04-02, 04-03, frontend booking screens]

actuals:
  tokens: 13500
  tasks: 3
  commits: 3
plan_head_before: 565bd1c214b809f938799ed0f9b940b0fd83210e
plan_head_after: 06f1ca9b201682074faa50813c2828632e2af070

tech-stack:
  added: []
  patterns:
    - "A getter on getChain() builds the live booking client only when a booking route reads it"
    - "The contract status, not a non-zero value, decides whether a dispute id and ruling exist"

key-files:
  created:
    - backend/lib/chain/booking-abi.ts
    - backend/lib/chain/booking-live.ts
    - backend/lib/chain/settings.ts
    - backend/scripts/watch-dispute.mjs
    - backend/scripts/booking-testnet.mjs
    - backend/test/booking-live.test.ts
  modified:
    - backend/lib/env.ts
    - backend/lib/chain/index.ts
    - backend/lib/chain/live.ts
    - backend/lib/chain/types.ts
    - backend/.env.example
    - backend/scripts/smoke.sh
    - backend/test/chain-live.test.ts
    - backend/test/env.test.ts

key-decisions:
  - "BOOKING_MODE picks mock or live for booking and follows CHAIN_MODE when unset"
  - "The proposed bookings getter and BookingStatusChanged event are known only to booking-abi.ts and its caller"
  - "A failed log query drops txHashes and is logged; a failed status read is CHAIN_ERROR"

requirements-completed: []  # SPEC-4.2-P4 is shared with 04-03 and 04-02 and is not met yet

duration: 8min
completed: 2026-12-26
status: complete
---

# Phase 4 Plan 01: Live booking client and BOOKING_MODE Summary

**Booking can run live on Arbitrum while Quick Pay stays on the mock. It has not run against a ProtectedBooking contract, which does not exist yet.**

## Task Commits

1. **Task 1: BOOKING_MODE=live reads one status** - `af5fced` (feat)
2. **Task 2: every state and every failure** - `06d73a2` (feat)
3. **Task 3: the two testnet scripts** - `06f1ca9` (feat)

## Verification

| Check | Result |
|---|---|
| `pnpm -r typecheck` | exit 0 (frontend included) |
| `pnpm -r test` | exit 0: backend 483 in 18 files, shared/qr 40, frontend 4 |
| `pnpm --filter @ethcm/backend build` | exit 0 |
| `backend/scripts/smoke.sh` | 19 checks, 0 failed |
| `watch-dispute.mjs` on dispute 1 | Sepolia `ruling: 1 (final)`, One `ruling: 2 (final)` |
| Refusal runs of `booking-testnet.mjs` | wrong chain, no settings, no contract, http evidence link: each exit 1, nothing sent |
| 27 removals of rules from `booking-live.ts` | each makes a `booking-live` test fail |
| Built server, `BOOKING_MODE=live`, public Sepolia and One RPCs | real KlerosCore fee 0.00081 ETH on both; an address with no code is CHAIN_ERROR, not `none` |

## Deviations from Plan

**1. [Rule 2] booking-testnet.mjs stops before the first transaction if `termsUri` is not https.**
The plan checks only `evidenceUri`, at step 3, when 1 USDC is already locked. Both links use the same base. Commit `06f1ca9`.

**2. Invalid-setting tests compare the whole message.** The plan's fixed message "BOOKING_CHAIN_ID must be 42161 or 421614" contains the bad value "1", so "does not contain the value" cannot be asserted. The from-block message holds no digits.

**3. Task 2 has one commit, not separate RED and GREEN commits.** The tests were run first: 8 of 48 failed.

## Not verified

- The filing, evidence and check modes of `booking-testnet.mjs` have not run against a contract. They were driven against a throwaway in-process fake (not committed), which shares the script's assumptions about the contract.
- `getBooking` has never read a real booking: the getter and event are a proposal to Piyush.
- The watch script's lines for disputes that are not yet executed were seen only against a fake RPC.

## For later plans

- `BOOKING_FROM_BLOCK` must be within 10,000,000 blocks of the head on the public RPCs (about 33 to 35 days). Older, and every status shows with empty `txHashes` and a logged error.
- `backend/lib/booking.ts` still has its own one-line `dispute` ABI; it was not in this plan's files.
- `extraData` is unchanged at 2 words (D-8).
- `backend/CLAUDE.md` still says live booking throws until phase 4, and does not list the `BOOKING_*` settings.

## Self-Check: PASSED

The created files exist and commits `af5fced`, `06d73a2` and `06f1ca9` are ancestors of HEAD.
