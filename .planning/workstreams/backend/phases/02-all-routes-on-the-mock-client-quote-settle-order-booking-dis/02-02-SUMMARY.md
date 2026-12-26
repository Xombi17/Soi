---
phase: 02-all-routes-on-the-mock-client-quote-settle-order-booking-dis
plan: 02
subsystem: api
tags: [nextjs, typescript, zod, viem, kleros, bash, smoke-test, mock-chain]
status: complete

requires:
  - phase: 02-01
    provides: "route(), readJson(), Store, allowlist, money helpers, quote, settle and order"
  - phase: 01-01
    provides: "ChainClient and mock, @ethcm/api types"
provides:
  - "Booking create, status, terms, evidence and dispute routes on the mock chain"
  - "backend/scripts/smoke.sh, the phase 2 done-means check"
  - "Fake demo QR and demo seller for the frontend"
affects: [backend phase 3, backend phase 4, frontend API client, blockchain dispute template]

tech-stack:
  added: []
  patterns:
    - "A hard limit under parallel requests is N slots claimed with SET NX, not a counter"
    - "smoke.sh stops only the server it started, by pid"

key-files:
  created:
    - backend/lib/booking.ts
    - backend/app/api/booking/route.ts
    - "backend/app/api/booking/[id]/route.ts"
    - "backend/app/api/booking/[id]/terms/route.ts"
    - "backend/app/api/booking/[id]/evidence/route.ts"
    - "backend/app/api/booking/[id]/dispute/route.ts"
    - backend/scripts/smoke.sh
    - backend/test/booking.test.ts
  modified:
    - backend/.env.example
    - backend/README.md
    - backend/CLAUDE.md

key-decisions:
  - "Terms are kept until 90 days after the complaint window closes, not 90 days from creation"
  - "Evidence limit is 20 SET NX slots per booking; evidence text is never overwritten"
  - "The dispute route accepts only the exact evidence URI the server returned"

requirements-completed: [SPEC-4.2-P2]

commits: 5
plan_head_before: fe9109acd09829df1134eef2297e320b79fec901
plan_head_after: b412ba37610ba82057a97bc384beb5337784499a

actuals:
  tokens: 11442
  tasks: 3
  commits: 5

duration: 5min
completed: 2026-12-26
---

# Phase 2 Plan 02: Booking routes and smoke script Summary

**Protected Booking routes on the mock chain (hashed terms, evidence, unsigned Kleros dispute tx) and a 19-check smoke script that passes against the built server in about 2 seconds.**

## Task Commits

1. **Task 1: booking routes** - `37541a7`
2. **Task 2: smoke.sh** - `a1138cd`
3. **Task 3: folder docs** - `13279c2`

Follow-ups: `2bd8084` (test assertion), `b412ba3` (bash before 4.4).

## Must-have coverage

| Truth | Covered by |
| --- | --- |
| `termsHash` is keccak256 of the bytes served at `termsUri` | `booking.test.ts`: "serves terms whose bytes hash to termsHash", "keeps the bytes and hash equal for a Thai item name"; smoke: "terms hash matches termsHash" |
| `extraData` is `abi.encode(uint256,uint256)` | `booking.test.ts`: "on chain %i asks court %i for 3 jurors, abi encoded" (34 on 42161, 8 on 421614); smoke checks 64 bytes |
| `smoke.sh` passes against the built server on mock | run below |

## Verification

- `pnpm -r typecheck`: exit 0.
- `pnpm -r test`: 13 files, 256 tests, exit 0.
- `pnpm -r build`: exit 0, all 9 API routes. These three ran before `b412ba3`, which changes only smoke.sh.
- `backend/scripts/smoke.sh`: 19 checks, 0 failed, exit 0, 2.0 s.
- `smoke.sh URL` against a server with an empty allowlist: 19 checks, 13 failed, exit 1.
- Also: URL mode twice against one server (both pass), unreachable URL and missing build (exit 1).
- Mutation check: a read-then-write limit, and a counter that charges reposts, each fail two tests.

## Deviations from Plan

**1. [Rule 1 - Bug] Retention of terms.** The plan says 90 days, but `serviceTime` may be a year away, so terms would vanish before the service. They are now kept until 90 days after the complaint window closes.

**2. [Rule 2 - Security] `itemRef` also rejects U+2028, U+2029, bidi controls and lone surrogates.** They are not control characters but can still forge or reorder a line of the terms.

**3. Stricter reading of the dispute check.** `evidenceUri` must equal the URI the server returned, so another host or an added parameter is NOT_ALLOWED. It goes on chain for jurors to open.

**4. smoke.sh details.** The server it starts binds 127.0.0.1 and gets `PUBLIC_API_URL`. It stops after the health check if the target is not a healthy mock server. "order is settled" is printed as its own check.

**5. Two extra commits**, listed above. The README was also restructured to get under 60 lines.

STATE.md, ROADMAP.md, REQUIREMENTS.md, handover.md and `.planning/WINDOWS.md` were left to the orchestrator, as instructed.

## For the orchestrator to put in handover.md

- `GET /api/booking/:id/evidence?e=<hash>` is not in spec 3.3. It serves `{name, description}` to jurors.
- Demo QR and seller are in `backend/README.md`; both must be in `ALLOWED_QR_OR_WALLETS`.
- On mock, `GET /api/booking/:id` always says `none`.

## Known Stubs

None added. `lib/qr.ts` is still the phase 1 stub, the store is in memory, and the `dispute` ABI in `lib/booking.ts` is written from spec 3.2 until `@ethcm/contracts` exists.

## Notes for Later Phases

- `next start` puts `localhost` in `req.url`, so `termsUri` and `evidenceUri` point there unless `PUBLIC_API_URL` is set. Set it in the phase 3 deploy.
- Evidence slots and texts expire 90 days after posting.

## Threat Flags

| Flag | File | Description |
|------|------|-------------|
| threat_flag: evidence-griefing | backend/app/api/booking/[id]/evidence/route.ts | No auth. A booking id is public on chain, so anyone can fill the 20 slots and stop the payer from getting a dispute tx from this API. A fix needs a payer signature, which changes spec 3.3 |
| threat_flag: no-rate-limit | backend/app/api/booking/route.ts | Unauthenticated; each booking is stored for more than 90 days |

## Not verified

Live mode, Redis, Vercel (including what `req.url` holds there), `next dev`, a browser client, the calldata against a deployed contract, how Kleros shows the evidence JSON, `smoke.sh` on macOS or bash 3.2, and shellcheck (not installed).

## Self-Check: PASSED

All listed files exist and the five commits are ancestors of HEAD.
