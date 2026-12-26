---
workstream: blockchain
created: 2026-12-26
---

# Project State

## Current Position

**Status:** In progress
**Current Phase:** Phase 4 - ProtectedBooking, tests, dispute template, on Arbitrum Sepolia
**Last Activity:** 2026-12-27 03:10 +07
**Last Activity Description:** Finished the bridge slice frontend + backend for the tUSD flow: `/api/bridge/quote` reads on-chain `tusdPerEth()` on OP Sepolia and returns quote/addresses/Portal URL (live-verified 0.0002 ETH -> 315,400 tUSD); `/bridge` page links to Portal Bridge (Sepolia -> OP Sepolia ETH), shows the quote and calls `EthToTusdSwap.swap()`, with `TUSD_BRIDGE` flag and links from top-up/wallet. Backend 890 tests, frontend 124 tests, backend and frontend builds pass. Not deployed and Portal transfer not yet run. No payer wallet/mainnet activity.

## Progress

**Phases Complete:** 2
**Current Plan:** Phase 4 contract/deploy done; all testnet disputes final — 260 Ruled 0, 261 Ruled 1, 262 Ruled 2, 265 Ruled 2; flow GUI PR #39 merged; docs updated; tUSD bridge stack (contracts + `/bridge` UI + `/api/bridge/quote`) built and tested; not yet deployed/live or Portal-tested; main synced (`2369489`).

## Session Continuity

**Stopped At:** Testnet contracts + templates live; disputes 260/261/262/265 finalized; flow GUI (PR #39) served at localhost:4173/blockchain/flow-gui/ and shows Ruled; docs/DEMO_SCRIPT.md and docs/SUBMISSION.md updated; tUSD stack (TestUSD, EthToTusdSwap, PromptPayTreasuryTusd) deployed and smoke-tested on OP Sepolia; `/bridge` frontend + `/api/bridge/quote` backend implemented and tested (not deployed; Portal transfer not tested); old live API/site still on Circle-USDC; mainnet out of scope.
**Resume File:** None
