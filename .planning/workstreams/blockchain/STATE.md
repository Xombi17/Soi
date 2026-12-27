---
workstream: blockchain
created: 2026-12-26
---

# Project State

## Current Position

**Status:** In progress
**Current Phase:** Phase 4 - ProtectedBooking, tests, dispute template, on Arbitrum Sepolia
**Last Activity:** 2026-12-27 07:20 +07
**Last Activity Description:** Quick Pay token switched to tUSD on `piyush` only (not merged/deployed). `addresses.json` canonical OP Sepolia `PromptPayTreasury` = existing tUSD treasury `0x023cb527983155E6cC88E36063FDFEef32Ced9e3` (deployBlock 53255891, token = TestUSD `0x4c14629dAfF3CBd8968F42c574eDb278986CFB96`), old USDC kept as `PromptPayTreasuryUsdc`. Frontend Quick Pay reads `network.tusd` and all frontend USDC labels are tUSD; top-up points tUSD at `/bridge`; backend quote/audit/CSV use tUSD; main CI env script will set `TREASURY_ADDRESS`/`TREASURY_CHAIN_ID` on merge. Bookings untouched (being removed). Tests backend 981 (39 files), frontend 138, shared contracts 13; typecheck/build pass. Hosted remains on old USDC treasury until merge/deploy.

## Progress

**Phases Complete:** 2
**Current Plan:** Testnet-only prototype. Contracts/tUSD bridge/AML demo/payload hardening/security audit fixes complete on main (`b8b8f41`, after PR #98). Hosted config + server-backed history implemented on `piyush`; backend 981 tests (39 files), frontend 138; main CI/CD auto-deploys via Vercel. Hosted checks pending after merge: production `AUTH_REQUIRED=on`, generated `DATA_ENCRYPTION_KEY`/`CRON_SECRET`, daily Vercel Cron, https `PUBLIC_API_URL`; `AUDIT_ADMIN_KEY` must be set by the user (Vercel or GitHub secret) to enable `/api/admin/audit`. Pending: 0.01 ETH bridge request needs ~0.004 OP Sepolia ETH at payout wallet `0x001b…F601`; destination delivery not independently verified; contracts single-owner.

## Session Continuity

**Stopped At:** `piyush` branch has Quick Pay on the existing OP Sepolia tUSD treasury/TestUSD; not merged to main and not deployed (per instruction, push piyush only). Merging to main will trigger CI which rewrites `TREASURY_ADDRESS`/`TREASURY_CHAIN_ID` to the tUSD treasury before deploy. Hosted site/production API therefore still serve old USDC Quick Pay. `AUDIT_ADMIN_KEY` still unset; human in-app smoke test still pending; payout wallet top-up pending. Bookings/Kleros left untouched while Shreysh removes them; an unused TestUSD + ProtectedBooking pair on Arbitrum Sepolia (`0x923c…09f4`, `0xE3B9…772B`) is not referenced.
**Resume File:** None
