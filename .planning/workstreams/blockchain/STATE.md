---
workstream: blockchain
created: 2026-12-26
---

# Project State

## Current Position

**Status:** In progress
**Current Phase:** Phase 4 - ProtectedBooking, tests, dispute template, on Arbitrum Sepolia
**Last Activity:** 2026-12-27 05:05 +07
**Last Activity Description:** Implemented testnet-only AML/KYC **demo** controls (explicitly not real KYC/AML; `docs/AML-DEMO.md`). Traveller check is labelled simulated (badge `SIMULATED CHECK`, no skip, no `CHECKED` claim) and `/bridge` is now check-gated. `requireApprovedCustomer` requires App Check, verified email (with `AUTH_REQUIRED=on`) and stored `approved` sim check on quote, booking and all three bridge routes; settle/receipts/refunds stay open. Bridge caps: 0.01 ETH/tx, 0.02 ETH/day per wallet and account, 0.05 ETH/day global; convert reserves volume once; `BRIDGE_PAYOUTS_PAUSED=on` pauses eth-quote/convert. Static `BLOCKED_ADDRESSES` demo block list refuses quote/booking/bridge points and logs audit. Audit log (`audit:events`, max 500) records allowed/blocked/pending/paid without poll spam; `GET /api/admin/audit` protected by `x-audit-key` = `AUDIT_ADMIN_KEY` (404 unset, 403 wrong). Backend 937 tests (34 files), frontend 153, typecheck/live builds pass; live local curl checks passed for caps, block list + audit, pause, auth gate and admin audit. Not deployed yet; hosted testnet needs `AUTH_REQUIRED=on`, `APP_CHECK=on` once configured, `AUDIT_ADMIN_KEY`. Earlier payout fixes remain (recipient = `OPERATOR_KEY` address; pending 0.01 ETH tx `0xbbd6…80c4` still waits for ~0.0035 OP Sepolia ETH in payout wallet; user paid 4.731 tUSD total). Direct Executor relay arrival still unverified; live Quick Pay remains old Circle-USDC.

## Progress

**Phases Complete:** 2
**Current Plan:** Phase 4 contract/deploy done; all testnet disputes final — 260 Ruled 0, 261 Ruled 1, 262 Ruled 2, 265 Ruled 2; flow GUI PR #39 merged; docs updated; tUSD bridge stack built and payout live-tested locally; testnet-only AML/KYC demo controls implemented (simulated check gate, bridge caps, pause switch, static demo block list, admin audit log) and documented in `docs/AML-DEMO.md`; one pending 0.01 ETH request awaits ~0.0035 ETH top-up of payout wallet `0x001b…F601`; direct Executor relay arrival still unverified; not yet deployed; hosted testnet needs `AUTH_REQUIRED=on`/`AUDIT_ADMIN_KEY`; main synced (`3f60b4e` before this piyush work).

## Session Continuity

**Stopped At:** Testnet contracts + templates live; disputes 260/261/262/265 finalized; tUSD stack (TestUSD, EthToTusdSwap, PromptPayTreasuryTusd) deployed and smoke-tested on OP Sepolia; `/bridge` compact one-click UI + backend quote/payout built and live payout tested; testnet-only AML/KYC demo controls implemented and verified locally (simulated check gate, caps 0.01/tx + 0.02/day wallet/account + 0.05/day global, pause, static demo block list, audit log + admin route; docs/AML-DEMO.md); pending user 0.01 ETH tx waits for ~0.0035 ETH top-up; direct relay arrival unconfirmed; hosted deploy pending with `AUTH_REQUIRED=on`/`AUDIT_ADMIN_KEY`; old live API/site still on Circle-USDC; mainnet out of scope.
**Resume File:** None
