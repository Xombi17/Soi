---
workstream: blockchain
created: 2026-12-26
---

# Project State

## Current Position

**Status:** In progress
**Current Phase:** Phase 4 - ProtectedBooking, tests, dispute template, on Arbitrum Sepolia
**Last Activity:** 2026-12-27 06:50 +07
**Last Activity Description:** Hosted config + server-backed history merged to main via PR #99 (`c1fc137`); main CI run 52026616973 succeeded and auto-deployed. CI config log: `AUTH_REQUIRED` updated to on, https `PUBLIC_API_URL` updated, `DATA_ENCRYPTION_KEY` already present (unchanged), `CRON_SECRET` created, `AUDIT_ADMIN_KEY` still unset, KBank consumer keys present, `BLOCKED_ADDRESSES`/`BRIDGE_PAYOUTS_PAUSED` unset. `backend/vercel.json` has daily Vercel Cron for `/api/cron/bridge`. Hosted probes: health 200; quote empty without auth 401 `UNAUTHENTICATED`; cron without auth 403; `GET /api/activity` and `/api/me/wallets` without auth 401; admin audit 404; `/bridge` and `/activity` pages 200 with CSP/no-referrer. Backend 981 tests (39 files), frontend 138, typecheck/build pass. Remaining: human in-app wallet smoke test of hosted `/bridge` + `/activity` (login, link wallet, sync, export, split refund), set `AUDIT_ADMIN_KEY`, top up payout wallet.

## Progress

**Phases Complete:** 2
**Current Plan:** Testnet-only prototype. Contracts/tUSD bridge/AML demo/payload hardening/security audit fixes complete on main (`b8b8f41`, after PR #98). Hosted config + server-backed history implemented on `piyush`; backend 981 tests (39 files), frontend 138; main CI/CD auto-deploys via Vercel. Hosted checks pending after merge: production `AUTH_REQUIRED=on`, generated `DATA_ENCRYPTION_KEY`/`CRON_SECRET`, daily Vercel Cron, https `PUBLIC_API_URL`; `AUDIT_ADMIN_KEY` must be set by the user (Vercel or GitHub secret) to enable `/api/admin/audit`. Pending: 0.01 ETH bridge request needs ~0.004 OP Sepolia ETH at payout wallet `0x001b…F601`; destination delivery not independently verified; contracts single-owner.

## Session Continuity

**Stopped At:** Hosted config and server-backed history are live on main (`c1fc137`, CI 52026616973 success). Hosted now enforces `AUTH_REQUIRED=on` and has `CRON_SECRET` + daily Vercel Cron, https `PUBLIC_API_URL`, and an existing `DATA_ENCRYPTION_KEY`. `AUDIT_ADMIN_KEY` remains unset (set in Vercel or as a GitHub Actions secret, then re-run CI). Human wallet smoke test of hosted `/bridge` and `/activity` still needed; 0.01 ETH bridge request needs ~0.004 OP Sepolia ETH at payout wallet `0x001b…F601`; destination delivery unverified; contracts single-owner; App Check token not sent by frontend; CSP allows unsafe-inline; account address indexes/bridge history and activity snapshots persist after deletion.
**Resume File:** None
