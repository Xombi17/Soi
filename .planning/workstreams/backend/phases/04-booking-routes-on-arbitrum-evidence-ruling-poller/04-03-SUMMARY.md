---
phase: 04-booking-routes-on-arbitrum-evidence-ruling-poller
plan: 03
subsystem: api
tags: [booking, evidence, kleros, redis, cors]

requires:
  - phase: 04-booking-routes-on-arbitrum-evidence-ruling-poller
    provides: BOOKING_MODE switch and the live booking client (plan 04-01)
provides:
  - getBookingStore(), so terms and evidence links survive a contract replacement
  - evidence that carries the payer's quoted claim and the stored terms
  - a dispute tx only when the termsHash on chain matches the stored terms
  - FRONTEND_ORIGIN as a list of allowed origins
affects: [04-02, frontend booking screens, backend deploy]

actuals:
  tokens: 13200
  tasks: 3
  commits: 4
plan_head_before: fb48fc8d795e29f9e1473e18a819b673804b2cdf
plan_head_after: 244a33d0db1888db7c16ee4af20ee0ea22765d00

tech-stack:
  added: []
  patterns:
    - "Booking data keys carry the booking mode only, no chain or contract"
    - "One headers() rule per allowed origin, matched on the whole Origin value"

key-files:
  created:
    - backend/test/next-config.test.ts
  modified:
    - backend/lib/store/index.ts
    - backend/lib/booking.ts
    - backend/app/api/booking/route.ts
    - backend/app/api/booking/[id]/route.ts
    - backend/app/api/booking/[id]/terms/route.ts
    - backend/app/api/booking/[id]/evidence/route.ts
    - backend/app/api/booking/[id]/dispute/route.ts
    - backend/next.config.ts
    - backend/scripts/smoke.sh
    - backend/test/store-config.test.ts
    - backend/test/booking.test.ts
    - backend/README.md
    - backend/CLAUDE.md
    - handover.md

key-decisions:
  - "Terms and evidence live under <bookingMode>:shared:, and live booking refuses to run without Redis"
  - "Every line of the payer's text is quoted in the evidence, and the server's terms come last"
  - "A FRONTEND_ORIGIN entry that a browser would never send fails the build"

requirements-completed: []  # SPEC-4.2-P4 also needs 04-02: no dispute has been filed against a real contract

duration: 7min
completed: 2026-12-26
status: complete
---

# Phase 4 Plan 03: Booking data fit for a real dispute Summary

**Booking links outlive a contract replacement, the evidence states the terms inline, and the API builds a dispute tx only for the terms it stored. Live booking has still only run against a fake RPC.**

## Task Commits

1. **Task 1: booking links survive a redeploy** - `d8e53b6` (feat)
2. **Task 2: evidence a juror can judge, and a dispute only for our terms** - `d5da75c` (feat)
3. **Extra task: CORS for a list of origins** - `787be70` (feat)
4. **Task 3: documentation and handover** - `244a33d` (docs)

## Verification

| Check | Result |
|---|---|
| `pnpm -r typecheck` | exit 0, frontend included |
| `pnpm -r test` | exit 0: backend 533 in 19 files, shared/qr 40, frontend 4 |
| `pnpm --filter @ethcm/backend build` | exit 0 |
| `backend/scripts/smoke.sh` | 19 checks, 0 failed |
| No route uses `getStore()` for booking data | grep gate passed |
| Redeploy test with `getBookingStore()` given the prefix of `getStore()` | fails, as it should (5 tests); file restored |
| Build with an entry `https://x.test/path` | exit 1, names the entry |
| CORS with curl on a built server with both origins | 13 checks, 0 failed: OPTIONS and GET from both allowed origins, three refused ones and no Origin, and a 404 answer |
| Dispute route with the live client on the fake RPC (temporary test, not committed) | no offer 403, matching hash 200, other hash 403, failing RPC 502 |
| `submitEvidence` by `eth_call` on both EvidenceModule addresses | succeeds; an unknown selector reverts |

## Deviations from Plan

**1. Extra task, asked for with this run: CORS.** `backend/next.config.ts` and `backend/test/next-config.test.ts`. Stricter than asked: an upper-case host, a default port or a `*` in an entry also fails the build. A value with only empty entries falls back to the default.

**2. TDD tasks have one commit each, not RED and GREEN.** The tests ran first: 14 failed for Task 1, 15 for Task 2, 25 for CORS.

**3. README lists `approve` before `offer`.** The plan's order of calls left it out; spec 3.2 requires it.

**4. STATE.md, ROADMAP.md and requirements were not updated,** as instructed for this run.

No rule 1 to 4 fixes were needed.

## Not verified

- Nothing has run against a `ProtectedBooking` contract, which does not exist yet.
- The `has` rules ran under `next start` only, not under Vercel's router. After the deploy, repeat the CORS requests against the deployed URL.
- `getBookingStore()` has run against the fake Upstash only.
- No `submitEvidence` transaction has been sent.
- How the Kleros court UI renders the Markdown was not checked. Quoting is per line in the text; a renderer that allows raw HTML could be made to close the quote visually.

## Before the backend deploy

- Set `FRONTEND_ORIGIN=https://ethchiangmai.vercel.app,http://localhost:3000` in the Vercel project `ethchiangmai-api`. The default is localhost only. On 26 Dec at 16:32 the deployed API allowed only `http://localhost:3000`.
- Booking links made by the current deploy answer 404 afterwards.

## For later plans

- `extraData` is unchanged at 2 words (D-8).
- `BOOKING_MODE` still waits for a yes from Piyush and Shreysh before it goes into spec section 3.

## Self-Check: PASSED

Commits `d8e53b6`, `d5da75c`, `787be70` and `244a33d` are ancestors of HEAD, and the created files exist.
