---
workstream: blockchain
created: 2026-12-26
---

# Project State

## Current Position

**Status:** In progress
**Current Phase:** Phase 4 - ProtectedBooking, tests, dispute template, on Arbitrum Sepolia
**Last Activity:** 2026-12-27 06:45 +07
**Last Activity Description:** Hosted config via main CI + server-backed history. Main CI `scripts/configure-vercel-env.mjs` ensures production `AUTH_REQUIRED=on`, https `PUBLIC_API_URL`, generates missing `DATA_ENCRYPTION_KEY`/`CRON_SECRET` without logging values, and syncs `AUDIT_ADMIN_KEY` only if a GitHub secret exists. `backend/vercel.json` adds a daily Vercel Cron for `/api/cron/bridge`. New wallet linking via `personal_sign` challenge (one account per wallet, max 10, unlink), `/api/activity` paginated feed (Quick Pay + booking metadata + bridge for uid and linked wallets, no uid), ownership-checked `/api/activity/sync`, formula-safe CSV `/api/activity/export`, and account-delete cleanup. `/activity` has Linked wallets panel, Load more, Export CSV, and split ruling-3 partial-refund display. Backend 981 tests (39 files), frontend 138; typecheck/build pass. Pending: merge PR, verify CI/CD env log, hosted smoke test, `AUDIT_ADMIN_KEY` remains unset until set in Vercel/GitHub secret, top up payout wallet.

## Progress

**Phases Complete:** 2
**Current Plan:** Testnet-only prototype. Contracts/tUSD bridge/AML demo/payload hardening/security audit fixes complete on main (`b8b8f41`, after PR #98). Hosted config + server-backed history implemented on `piyush`; backend 981 tests (39 files), frontend 138; main CI/CD auto-deploys via Vercel. Hosted checks pending after merge: production `AUTH_REQUIRED=on`, generated `DATA_ENCRYPTION_KEY`/`CRON_SECRET`, daily Vercel Cron, https `PUBLIC_API_URL`; `AUDIT_ADMIN_KEY` must be set by the user (Vercel or GitHub secret) to enable `/api/admin/audit`. Pending: 0.01 ETH bridge request needs ~0.004 OP Sepolia ETH at payout wallet `0x001b…F601`; destination delivery not independently verified; contracts single-owner.

## Session Continuity

**Stopped At:** Hosted-config + server-backed-history changes ready for PR/CI. Server history: wallet links signed with personal_sign; `/api/activity` merges Quick Pay, Protected Booking metadata and Bridge & Convert for the uid and linked wallets with cursor pagination, CSV export and split-ruling refund clarity; old local records backfill only with ownership proof. Tests backend 981/frontend 138, typecheck/build pass. After merge: watch CI run for env configuration output, confirm hosted auth gate (`POST /api/quote` empty body -> 401), `/api/cron/bridge` with configured secret + daily Vercel Cron, `/bridge` and `/activity` pages, then complete in-app wallet smoke test. Residuals: destination delivery unverified, App Check token not sent by frontend, CSP unsafe-inline, audit uid plaintext, account address indexes/bridge history persist after deletion, activity snapshots no TTL.
**Resume File:** None
