---
workstream: blockchain
created: 2026-12-26
---

# Project State

## Current Position

**Status:** In progress
**Current Phase:** Phase 4 - ProtectedBooking, tests, dispute template, on Arbitrum Sepolia
**Last Activity:** 2026-12-27 06:10 +07
**Last Activity Description:** Security audit fixes. Bridge source txs must match a stored server-issued quote (`bridge:quote:<hash>`, 24 h); `eth-quote` requires `OPERATOR_KEY` (no fallback); swap/transfer txs are locally pre-signed and hash/raw bytes are persisted before broadcast (retries rebroadcast same bytes; 180 s lock). Added `GET /api/cron/bridge` (Bearer `CRON_SECRET`) worker, `GET /api/bridge/history?address=` (no uid), and bridge rows/filter in `/activity`. Production `AUTH_REQUIRED` defaults on when unset (explicit off still disables it); https `PUBLIC_API_URL` required in production; evidence text rejects `UNSAFE_TEXT`; zero-output bridge quotes 400; admin audit 20/min. Frontend bridge refreshes both quotes, stores pending per account, stops on permanent errors (keeps pending with Check again for auth/pause/KYC); `confirmPayment` handles "replaced". Tests: backend 973 (38 files), frontend 135; typecheck + builds pass. Not deployed; hosted Vercel needs `AUTH_REQUIRED=on` (or unset), https `PUBLIC_API_URL`, `CRON_SECRET` + scheduler, `DATA_ENCRYPTION_KEY`, `AUDIT_ADMIN_KEY`. Circle CCTP / Move USDC (`/move`, `lib/live/bridge`, `MoveLink`, Circle CSP origin, `BRIDGE` flag) removed as out of scope; tUSD `/bridge` unchanged. Residuals: destination delivery not independently verified; only bridge history is server-backed; App Check not wired in frontend; contracts single-owner.

## Progress

**Phases Complete:** 2
**Current Plan:** Phase 4 contract/deploy done; all testnet disputes final — 260 Ruled 0, 261 Ruled 1, 262 Ruled 2, 265 Ruled 2; flow GUI PR #39 merged; tUSD bridge stack built and payout live-tested locally; testnet-only AML/KYC demo controls (`docs/AML-DEMO.md`); payload/privacy hardening (`docs/PRIVACY-SECURITY.md`); security audit fixes in progress on `piyush` (quote-bound bridge calldata, pre-signed idempotent bridge txs, cron worker + bridge history, production AUTH_REQUIRED fails closed, PUBLIC_API_URL required, evidence text filtering, frontend bridge/confirm fixes, `/activity` bridge rows); backend 973 tests (38 files), frontend 135. Hosted deploy needs `AUTH_REQUIRED=on` (or unset), https `PUBLIC_API_URL`, `CRON_SECRET` + scheduler, `DATA_ENCRYPTION_KEY`, `AUDIT_ADMIN_KEY`; one pending 0.01 ETH request still awaits ~0.004 OP Sepolia ETH at payout wallet `0x001b…F601`; direct Executor relay arrival unverified; main `25948d2` before audit work.

## Session Continuity

**Stopped At:** Testnet contracts + templates live; disputes 260/261/262/265 finalized; tUSD stack deployed and smoke-tested on OP Sepolia; `/bridge` compact one-click UI + backend quote/payout built and live payout tested; AML/KYC demo controls (`docs/AML-DEMO.md`); payload/privacy hardening (`docs/PRIVACY-SECURITY.md`); security audit fixes implemented on `piyush` (quote-bound bridge proof, pre-signed broadcast persistence, `/api/cron/bridge` worker, `/api/bridge/history` + `/activity` bridge rows, production AUTH_REQUIRED unset defaults on, https PUBLIC_API_URL, evidence UNSAFE_TEXT, bridge UI quote/polling fixes; backend 973/frontend 135 tests pass). Pending: configure hosted env + scheduler before deploy, top up payout wallet, verify Executor relay arrival, merge PR to main; old live API/site still on prior build; mainnet out of scope.
**Resume File:** None
