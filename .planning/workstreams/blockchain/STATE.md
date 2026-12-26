---
workstream: blockchain
created: 2026-12-26
---

# Project State

## Current Position

**Status:** In progress
**Current Phase:** Phase 4 - ProtectedBooking, tests, dispute template, on Arbitrum Sepolia
**Last Activity:** 2026-12-27 04:20 +07
**Last Activity Description:** Fixed Bridge & Convert payout and UI. `wallet.writeContract` no longer passes an address `account` override (viem was sending RPC-rejected `eth_sendTransaction`; now signs locally). Bridge recipient is `bridgeRecipient()` from `OPERATOR_KEY` (local key derives `0x001b…F601`, fallback/legacy `0xf949…A670` still accepted), so bridged ETH refills the payout wallet. Live-tested payout: tester smoke 0.002 ETH tx `0x7c30…c542` paid 0.3154 tUSD; user wallet tx `0x365a…0fba` (0.002 ETH) paid 3.154 tUSD; user tx `0xbbd6…80c4` (0.01 ETH) is pending `waiting_for_eth` until payout wallet gets ~0.0035 OP Sepolia ETH (it also paid a later 0.001 ETH/1.577 tUSD request; user balance 4.731 tUSD). `/bridge` simplified to compact responsive single card (no overflow at 320/375px), added `+ Add tUSD` wallet button via `watchAsset`, pending tx persisted in localStorage, displays ETH to 4 decimals / tUSD to 2, pending state shows only `Processing` + loading bar + live elapsed seconds (errors retry silently), paid state shows `Received … in Ns`. Backend tests 898, frontend tests 126, typecheck/build pass; not deployed; direct Executor relay arrival still unverified; live Quick Pay remains old Circle-USDC.

## Progress

**Phases Complete:** 2
**Current Plan:** Phase 4 contract/deploy done; all testnet disputes final — 260 Ruled 0, 261 Ruled 1, 262 Ruled 2, 265 Ruled 2; flow GUI PR #39 merged; docs updated; tUSD bridge stack (contracts + `/bridge` one-click Bridge & Convert UI + `/api/bridge/quote` + direct Wormhole `/api/bridge/eth-quote` + `/api/bridge/convert` payout) built and payout live-tested locally; recipient now follows `OPERATOR_KEY`; one pending 0.01 ETH request awaits ~0.003 ETH top-up of payout wallet `0x001b…F601`; direct Executor relay arrival still unverified; not yet deployed; main synced (`2369489`).

## Session Continuity

**Stopped At:** Testnet contracts + templates live; disputes 260/261/262/265 finalized; flow GUI (PR #39) served at localhost:4173/blockchain/flow-gui/ and shows Ruled; tUSD stack (TestUSD, EthToTusdSwap, PromptPayTreasuryTusd) deployed and smoke-tested on OP Sepolia; `/bridge` compact one-click UI + backend quote/payout built and live payout tested (tester smoke and user 0.002 ETH paid; user 0.01 ETH pending `waiting_for_eth` pending ~0.003 ETH top-up; direct relay arrival unconfirmed; local servers on 3000/3001 with `.env.local` OPERATOR_KEY); old live API/site still on Circle-USDC; mainnet out of scope.
**Resume File:** None
