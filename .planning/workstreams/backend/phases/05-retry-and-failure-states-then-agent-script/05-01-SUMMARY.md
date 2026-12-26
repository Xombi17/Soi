---
phase: 05-retry-and-failure-states-then-agent-script
plan: 01
subsystem: api
tags: [health, keys, settle, restart, redis]

requires:
  - phase: 03-real-optimism-client-settle-sequence-redis-lock-deploy-to-ve
    provides: the live Quick Pay client and the settle sequence
provides:
  - GET /api/health answers 503 when either live key is not the contract's
  - restart tests on the live client, on the fake RPC and fake Redis
  - README note on what a client does after a lost connection
affects: [05-02, backend live deploy]

actuals:
  tokens: 6476
  tasks: 2
  commits: 2
plan_head_before: d36b792c36869a6d43aac18c0b8c8ba96976cac0
plan_head_after: d0652aef78ead41795ae59a830482b22be4d820a

tech-stack:
  added: []
  patterns:
    - "A dead server in a test: its current request never gets a reply and nothing it sends later arrives"

key-files:
  created: []
  modified:
    - backend/lib/chain/live.ts
    - backend/lib/chain/settings.ts
    - backend/lib/chain/treasury-abi.ts
    - backend/lib/quote.ts
    - backend/test/health.test.ts
    - backend/test/chain-live.test.ts
    - backend/test/treasury-abi.test.ts
    - backend/README.md
    - backend/CLAUDE.md

key-decisions:
  - "Health compares both keys with the contract inside the one 5 s limit, after the chain id and code are confirmed"
  - "Private keys are parsed by keyAccount() in lib/chain/settings.ts, which never passes viem's error on"

requirements-completed: []  # SPEC-4.2-P5 also needs 05-02

duration: 3min
completed: 2026-12-26
status: complete
---

# Phase 5 Plan 01: Retry and failure states Summary

**Health now fails on a wrong or missing live key, and a replaced server finishes a Processing order with one payout ref and one Settled tx. One acceptance criterion is not met: removing only the `SET NX` flag does not make the two new tests fail.**

## Task Commits

1. **Task 1: health checks the keys against the contract** - `87ee1e6`
2. **Task 2: a replaced server finishes a Processing order** - `d0652ae`

## Verification

| Check | Result |
|---|---|
| `pnpm -r typecheck` | exit 0, frontend included (see deviation 4) |
| `pnpm -r test` | exit 0: backend 551 in 21 files (538 before), shared/qr 40, frontend 22, shared/contracts 7 |
| `pnpm --filter @ethcm/backend build` | exit 0 |
| `backend/scripts/smoke.sh` | 19 checks, 0 failed |
| Key reads given their own 5 s timer | "slow, then silent on the key reads" fails; file restored |

## Mutation checks

Each was run against the whole backend suite, then `lib/settle.ts` was restored with `git checkout`.

| Mutation of `lib/settle.ts` | Stop after markProcessing | Stop after payout record | Failures in all |
|---|---|---|---|
| `{ nx: true }` removed from the payout write | **passes** | **passes** | 1 |
| advance() ignores the status, always sends markProcessing | fails | fails | 11 |
| advance() ignores the status, never sends markProcessing | fails | fails | 32 |
| Extra: no read before the write and no NX (a new ref each attempt) | **passes** | fails | 8 |

**Unmet criterion:** "Both tests fail when the SET NX on the payout record is removed". `payoutOnce` reads the record before writing it, and a restart is sequential: the second server starts after the first is gone. NX only matters when two workers both read "no record", which a restart does not produce. The test that does cover NX already exists: `settle.test.ts`, "keeps the first ref when a second worker gets past the lock" (the one failure in row 1). It runs on the mock chain. No assertion on the Redis command text was added to force the result.

## Deviations from Plan

1. **[Rule 3] `test/treasury-abi.test.ts` changed.** The built ABI names an unnamed return value `""` and `parseAbi` leaves the name off, so the two new entries failed. The normaliser now defaults the name to `""`.
2. **A shared key helper.** `keyAccount()` is in `lib/chain/settings.ts` and is used by `live.ts` and `quote.ts`. There is no new import from `lib/chain` to `lib/quote.ts`.
3. **`app/api/health/route.ts` not changed,** although the plan lists it: `check()` throwing already gives 503, the log line and the same response shape.
4. **`next typegen` was run in `frontend/`.** A fresh worktree has no `next-env.d.ts`, so the frontend typecheck could not resolve `.webp` imports. It writes ignored files only.
5. **README has one more line than asked:** the health row says what live health checks.
6. **STATE.md, ROADMAP.md, handover.md, CHECKLIST.md, requirements and `.planning/WINDOWS.md` were not updated,** as instructed for this run.

In `check()` only the two new reads are wrapped as `CHAIN_ERROR` with a cause. A failing `getChainId` or `getCode` still throws viem's error, as before; health answers 503 either way.

## Not verified

- The key check has not run against the deployed contract on Optimism Sepolia, only against a fake RPC. The getters are held to the built ABI.
- The restart tests use the fake RPC and fake Redis. No real server, chain or Upstash was restarted.
- A server that dies after sending a tx but before it is mined is not tested, for either transaction.

## Self-Check: PASSED

Commits `87ee1e6` and `d0652ae` are ancestors of HEAD, and the modified files exist. PASSED refers to these claims; the unmet criterion above stands.
