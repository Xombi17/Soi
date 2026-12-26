---
phase: 01-app-scaffold-shared-api-types-chainclient-and-mock-api-healt
plan: 01
subsystem: api
tags: [nextjs, typescript, pnpm-workspace, viem, vitest, mock-chain]
status: complete

requires: []
provides:
  - "@ethcm/api: request, response and error types of spec 3.3"
  - "ChainClient interface and in-memory mock behind getChain()"
  - "GET /api/health on port 3001 with CORS for FRONTEND_ORIGIN"
  - "errorResponse/ApiException and a stub parseQr for the phase 2 routes"
affects: [backend phase 2, backend phase 3, frontend API client]

tech-stack:
  added: [next 16.5.3, react 19.3.1, viem 2.58.15, typescript 7.1.2, vitest 5.1.2]
  patterns:
    - "Routes reach the chain only through getChain()"
    - "Routes fail with ApiException and return errorResponse(e)"

key-files:
  created:
    - shared/api/src/index.ts
    - backend/lib/chain/types.ts
    - backend/lib/chain/mock.ts
    - backend/lib/chain/index.ts
    - backend/app/api/health/route.ts
    - backend/lib/env.ts
    - backend/lib/errors.ts
    - backend/lib/qr.ts
    - backend/next.config.ts
    - backend/vitest.config.ts
    - pnpm-lock.yaml
  modified:
    - backend/README.md
    - backend/CLAUDE.md

key-decisions:
  - "agentRules and experimental.agentUpgrade are off so next dev does not write backend/AGENTS.md"
  - "A repeat verifyPayment must match tx hash, payer, QR commitment and both amounts"
  - "CORS origin is fixed at build time"

requirements-completed: ["SPEC-4.2-P1"]

commits: 4
plan_head_before: 18fef8c820829c989aa26afe6386d4f11e04d01b
plan_head_after: 5e18704962cf31949e0a824c3cbaa3561dd895e4

duration: 4min
completed: 2026-12-26
---

# Phase 1 Plan 01: Scaffold, API types, chain mock and health Summary

**API-only Next.js app answering `GET /api/health` on an in-memory chain mock, with the spec 3.3 wire types published as `@ethcm/api`.**

## Performance

- **Duration:** about 4 min (07:06:54Z to 07:10:35Z)
- **Tasks:** 3 of 3
- **Commits:** 4 (measured; three task commits and one fix), plus the commit of this summary

## Task Commits

1. **Task 1: shared/api types** - `1f79e16` (feat)
2. **Task 2: backend scaffold, chain seam, health route, tests** - `36dffa3` (feat)
3. **Fix found while checking `next dev`** - `db20960` (fix)
4. **Task 3: folder docs** - `5e18704` (docs)

`shared/api/CLAUDE.md` went in with Task 1, where the type choices were made.

## Verification

Run from the repo root on the committed tree, with `.next`, `next-env.d.ts` and `tsbuildinfo` removed first.

| Check | Result |
| --- | --- |
| `pnpm install --frozen-lockfile` | exit 0 |
| `pnpm -r typecheck` | exit 0, both packages |
| `pnpm -r test` | exit 0, 5 files, 58 tests |
| `pnpm -r build` | exit 0, one route: `/api/health` |
| Built server, mock | 200 `{"ok":true,"chain":10,"contract":"0x1111111111111111111111111111111111111111","mode":"mock"}` |
| Built server, `CHAIN_MODE=live` | 503 `{"ok":false,"chain":10,"contract":null,"mode":"live"}` |
| OPTIONS preflight | 204, `Access-Control-Allow-Origin: http://localhost:3000` |
| Build with another `FRONTEND_ORIGIN`, start with a third | preflight returns the build-time one |

`next dev` was also run and answered the same three requests.

## Decisions Made

See `key-decisions`. The type choices where the spec gives none are listed in `shared/api/CLAUDE.md`.

## Deviations from Plan

### Auto-fixed Issues

**1. [Rule 3 - Blocking] `next dev` generated `backend/AGENTS.md`**
- **Found during:** checking `dev` before writing Task 3's docs
- **Issue:** Next 16.5.3 writes agent rules and upgrade instructions into the app folder, which leaves an untracked file and a second rules file beside the repo's `AGENTS.md`.
- **Fix:** `agentRules: false` and `experimental.agentUpgrade: false` in `next.config.ts`; the generated file was deleted. Turning off `agentUpgrade` also turns off Next's upgrade reminders.
- **Verification:** `next dev` re-run, no file written, typecheck clean.
- **Committed in:** `db20960` (a fourth commit beyond one per task)

**2. [User instruction] Co-author lines removed**
- The user asked, during the run, for no co-author line on any commit. The four commits were rewritten before anything was pushed; file contents, authors and dates are unchanged. The hashes here are the new ones.

### Small differences

- Added `backend/vitest.config.ts`, not listed in `files_modified`, for the `@/*` alias the plan asks vitest to resolve.
- The mock's repeat check compares payer, QR commitment and `thbSatang` as well as the tx hash and token amount.
- The QR stub also rejects duplicate tags and amounts with more than two decimals.

## Known Stubs

| File | What | Resolved by |
| --- | --- | --- |
| `backend/lib/qr.ts` | Local PromptPay parser | Swap for `@ethcm/qr` when Shreysh's parser is merged |
| `backend/lib/chain/mock.ts` | Mock chain, by design | Live client in phase 3 |

Not appended to `.planning/WINDOWS.md`: that file is outside the folders this run could edit.

## Threat Flags

| Flag | File | Description |
| --- | --- | --- |
| threat_flag: config-default | backend/lib/env.ts | Unset `CHAIN_MODE` means mock, and the mock accepts any non-zero tx hash as payment. A deployment meant to be live must set `CHAIN_MODE=live` and should be checked through `/api/health`. |

## Notes for phase 2

- `getChain()` returns `ChainClient`, so the mock's `setBooking` hook is not reachable through it. `smoke.sh` will need a way to move a mock booking past `none`.

## Not verified

- Deployment to Vercel.
- CORS from a real browser; only the headers were checked with curl.
- The QR stub against a QR issued by a Thai bank. It was checked against built payloads and two published `promptpay-qr` examples.
- `@ethcm/api` imported from the frontend, which does not exist yet.

## Self-Check: PASSED

The four commits are ancestors of HEAD and the listed files are in their diff. No TODO or FIXME in `backend/lib`, `backend/app` or `shared/api/src`.

---
*Completed: 2026-12-26*
