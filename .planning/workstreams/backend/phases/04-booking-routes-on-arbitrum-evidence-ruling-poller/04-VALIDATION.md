---
phase: "04"
slug: "booking-routes-on-arbitrum-evidence-ruling-poller"
# status lifecycle: draft (seeded by plan-phase) → validated (set by validate-phase §6)
# audit-milestone §5.5 distinguishes NOT-VALIDATED (draft) from PARTIAL (validated + nyquist_compliant: false) (#2117)
status: draft
nyquist_compliant: true
wave_0_complete: false
created: "2026-12-26"
---

# Phase 04 — Validation Strategy

> Per-phase validation contract for feedback sampling during execution.
> Plans run in this order: 04-01 (wave 1), 04-03 (wave 2), 04-02 (wave 3).

---

## Test Infrastructure

| Property | Value |
|----------|-------|
| **Framework** | Vitest 5.1.2 |
| **Config file** | `backend/vitest.config.ts`, no change needed |
| **Quick run command** | `pnpm --filter @ethcm/backend typecheck && pnpm --filter @ethcm/backend test` |
| **Full suite command** | `pnpm -r typecheck && pnpm -r test && pnpm --filter @ethcm/backend build && backend/scripts/smoke.sh` |
| **Estimated runtime** | Quick: about 2 seconds (measured 26 Dec, 428 tests). Full: longer because of the build; not timed |

---

## Sampling Rate

- **After every task commit:** Run the quick run command
- **After every plan wave:** Run the full suite command. Never run its build beside typecheck or dev
- **Before `/gsd-verify-work`:** Full suite must be green
- **Max feedback latency:** 10 seconds for tasks that need no network

---

## Per-Task Verification Map

Requirement is SPEC-4.2-P4 for every row. The exact commands are in the plans.

| Task ID | Plan | Wave | Requirement | Threat Ref | Secure Behavior | Test Type | Automated Command | File Exists | Status |
|---------|------|------|-------------|------------|-----------------|-----------|-------------------|-------------|--------|
| 04-01-01 | 01 | 1 | SPEC-4.2-P4 | T-04-01, T-04-02, T-04-07 | Booking is live only when set so; errors name settings, never values | route test, fake RPC | `pnpm --filter @ethcm/backend typecheck && pnpm --filter @ethcm/backend test` | no, the task creates `backend/test/booking-live.test.ts` | pending |
| 04-01-02 | 01 | 1 | SPEC-4.2-P4 | T-04-01, T-04-02, T-04-03, T-04-04 | A failure is CHAIN_ERROR, never "none"; unknown values are refused | unit, fake RPC | `pnpm --filter @ethcm/backend typecheck && pnpm --filter @ethcm/backend test booking-live` | yes, after 04-01-01 | pending |
| 04-01-03 | 01 | 1 | SPEC-4.2-P4 | T-04-05, T-04-06 | The filing script refuses a wrong chain before spending and prints no key | script run, public RPC, read only | `node backend/scripts/watch-dispute.mjs sepolia 1`, the same with `one 1`, and `booking-testnet.mjs` on the wrong chain | no, the task creates both scripts | pending |
| 04-03-01 | 03 | 2 | SPEC-4.2-P4 | T-04-12, T-04-13 | Live booking needs Redis; mock and live data share no key | unit, fake Upstash | `pnpm --filter @ethcm/backend typecheck && pnpm --filter @ethcm/backend test`, then the getStore gate | yes | pending |
| 04-03-02 | 03 | 2 | SPEC-4.2-P4 | T-04-08, T-04-09, T-04-10 | Payer text cannot pose as terms; no dispute tx for other terms | unit | `pnpm --filter @ethcm/backend typecheck && pnpm --filter @ethcm/backend test booking` | yes | pending |
| 04-03-03 | 03 | 2 | SPEC-4.2-P4 | T-04-11 | Docs say the evidence is public and permanent | full suite and smoke | `pnpm -r typecheck && pnpm -r test && pnpm --filter @ethcm/backend build && backend/scripts/smoke.sh` | yes | pending |
| 04-02-01 | 02 | 3 | SPEC-4.2-P4 | T-04-15 | The field order of the deployed ABI is pinned before anything is signed | unit, full suite and smoke | `pnpm -r typecheck && pnpm -r test && pnpm --filter @ethcm/backend build && backend/scripts/smoke.sh` | yes | pending |
| 04-02-02 | 02 | 3 | SPEC-4.2-P4 | T-04-14, T-04-18 | Nothing is deployed or spent before Varad's yes | checkpoint, no command | Checkpoint: Varad decides | not applicable | pending |
| 04-02-03 | 02 | 3 | SPEC-4.2-P4 | T-04-14, T-04-16, T-04-18 | Only https links go on chain; test keys stay unread | live run on testnet | `curl` of `GET /api/booking/:id`, checked with `jq` | yes, after 04-01-03 | pending |
| 04-02-04 | 02 | 3 | SPEC-4.2-P4 | T-04-17 | The payment matches the ruling | live run on testnet | `node backend/scripts/booking-testnet.mjs check "${BOOKING_ID:?}"` | yes, after 04-01-03 | pending |

*Status: pending, green, red or flaky*

---

## Wave 0 Requirements

No separate wave 0. Vitest is installed and configured.

- [ ] `backend/test/booking-live.test.ts`: created with its fake RPC inside task 04-01-01, before the tasks that depend on it

---

## Manual-Only Verifications

| Behavior | Requirement | Why Manual | Test Instructions |
|----------|-------------|------------|-------------------|
| Varad approves the deploy and the test spending | SPEC-4.2-P4 | A deploy and spending need his yes (AGENTS.md section 4) | Answer the checkpoint in 04-02, Task 2 |
| The USDC transfers match the ruling | SPEC-4.2-P4 | A second look at spec section 8, beside the script's own check | Open the last tx hash of the booking on sepolia.arbiscan.io and compare with the ruling in `GET /api/booking/:id` |
| Terms and evidence links open for a juror | SPEC-4.2-P4 | Needs a network other than the server's | Open both links on a phone without the local network |

---

## Validation Sign-Off

- [x] All tasks have `<automated>` verify or Wave 0 dependencies (the checkpoint has none by design)
- [x] Sampling continuity: no 3 consecutive tasks without automated verify
- [x] Wave 0 covers all MISSING references (there are none)
- [x] No watch-mode flags
- [x] Feedback latency < 10s for tasks that need no network
- [x] `nyquist_compliant: true` set in frontmatter

**Approval:** pending, the plans are not executed yet
