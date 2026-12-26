---
phase: 03-real-optimism-client-settle-sequence-redis-lock-deploy-to-ve
plan: 01
subsystem: backend
tags: [redis, upstash, rate-limit, logging, safety]
requires:
  - phase: 02-all-routes-on-the-mock-client-quote-settle-order-booking-dis
    provides: all routes of spec 3.3 on the mock chain and the Store interface
provides:
  - Redis store behind getStore(), keys prefixed by mode, chain and treasury contract
  - sanitized error logging, production CHAIN_MODE guard, per-address rate limits
  - scripts/check-redis.mjs for the user to run against the real database
affects: [03-03 deploy, frontend (429 BUSY)]
tech-stack:
  added: ["@upstash/redis 1.41.1"]
  patterns: [tests drive the real SDK against a fake fetch]
key-files:
  created:
    - backend/lib/store/redis.ts
    - backend/lib/rate-limit.ts
    - backend/scripts/check-redis.mjs
    - backend/test/fake-upstash.ts
    - backend/test/store-config.test.ts
    - backend/test/rate-limit.test.ts
  modified:
    - backend/lib/store/index.ts
    - backend/lib/settle.ts
    - backend/lib/errors.ts
    - backend/lib/env.ts
    - backend/scripts/smoke.sh
key-decisions:
  - "Logs also redact redis:// and rediss:// URLs, and getStore hides the SDK's invalid-URL message: both can hold a password"
  - "CHAIN_ERROR ApiExceptions are logged with their cause; other codes are not"
  - "check-redis.mjs imports lib/store/redis.ts, so it exercises the code the server runs"
requirements-completed: []
commits: 4
plan_head_before: 35f8a097278caab3e684265884222a1f34177f10
plan_head_after: efdbed6ce33569ba9d6ce553802cac635b56a728
duration: 8 min
completed: 2026-12-26
status: complete
---

# Phase 3 Plan 1: Redis store and safety fixes Summary

State now goes to Upstash Redis when it is configured, and the logging, production-mode and abuse gaps from the phase 2 review are closed. Not yet run against the real database.

## Commits

| Task | Commit | What |
| --- | --- | --- |
| 1 | 56196a5 | Redis store, getStore selection and prefix, settle lock read-back, check-redis |
| 2 | 7792b06 | Sanitized logs, production guard, rate limits, maxDuration 120, smoke.sh |
| Addition | 61426b1 | Log the cause of a CHAIN_ERROR (asked for by the orchestrator) |
| 3 | efdbed6 | README.md and CLAUDE.md |

## Checks

On this branch at efdbed6: `pnpm -r typecheck` passed, `pnpm -r test` 338 of 338 in 15 files, `pnpm -r build` passed, `smoke.sh` 19 checks, 0 failed.

Also run:
- The built server with `UPSTASH_*` pointed at a local stand-in: smoke 19 of 19, every key prefixed `mock:10:0x11..11:`, the 11th booking request answered 429. With an unreachable host the log held no URL or token. These two runs were at 7792b06.
- A trial merge with `varad` at 6e647a4 (which holds 03-02), exported to a temporary folder: no conflicts, typecheck and build passed, 391 of 391 tests, smoke 19 of 19.
- Without the lock read-back, the lost-reply test fails (`status: "paid"`).

## Must-haves

| Truth | Test |
| --- | --- |
| Both variables: all state in Redis; live refuses without them | `store-config.test.ts`: "keeps everything in Redis in %s mode", "refuses to run live without Redis", "refuses one variable without the other" |
| Stored text comes back unchanged | `store.test.ts`: "gives back the string %j as it was stored", memory and Redis |
| No URL from an RPC or Redis error in logs | `errors.test.ts`: "replaces %s in the message and stack", "logs a viem error", "logs the cause of a CHAIN_ERROR", "never logs other fields"; `store-config.test.ts`: "does not repeat a wrong URL back" |
| Production with CHAIN_MODE unset refuses to run | `env.test.ts`: "throws in production", "gives out neither a chain nor a store", "fails a route that only uses the store" |

## Deviations from Plan

1. [Rule 2] The sanitizer also covers `redis://` and `rediss://`, and `getStore()` replaces the SDK's invalid-URL error with a fixed message. A redis-cli connection string pasted into the REST variable would otherwise be logged with its password.
2. [Rule 2] `vitest.config.ts` empties the `UPSTASH_*` variables, so credentials exported in a shell cannot send test writes to the real database.
3. [Rule 3] The new limits failed 22 existing booking route tests, which shared one bucket. `booking.test.ts` now gives each request its own `x-forwarded-for`.
4. Addition from the orchestrator: CHAIN_ERROR causes are logged, and `ApiException` takes a fourth `options` argument for `cause`.

## Open points

- Upstash's error for a non-2xx reply ends with `command was: ...`, so a rejected request (wrong token, quota) logs the stored values it carried, such as evidence text or a quote salt. No URL or token. Not changed.
- After the merge with 03-02, the "`live` is not implemented" lines in README.md and CLAUDE.md are wrong. Both files are 59 lines, so adding the 03-02 facts means trimming.
- The frontend should expect 429 `BUSY` from quote, booking and evidence. `handover.md` was not edited.

## Not verified

- Anything against the real Upstash database. Run from `backend/`: `node --env-file=.env.local scripts/check-redis.mjs`. The lock release script has only run against stand-ins that do not execute Lua.
- On Vercel: whether the plan allows `maxDuration` 120, the `x-forwarded-for` value, and `VERCEL_ENV` (tested by stubbing it).
- Live mode together with Redis.

## Self-Check: PASSED

The files listed under key-files exist and commits 56196a5, 7792b06, 61426b1 and efdbed6 are ancestors of HEAD.
