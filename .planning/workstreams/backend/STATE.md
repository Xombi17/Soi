---
workstream: backend
created: 2026-12-26
---

# Project State

## Current Position

**Status:** Phase 3 in progress
**Current Phase:** 3
**Last Activity:** 2026-12-26
**Last Activity Description:** 03-03 tasks 1 and 2 done: QR parser swapped, mock backend on Vercel with Redis, remote smoke 19 of 19

## Progress

**Phases Complete:** 2
**Current Plan:** 03-03, task 3 (blocked on Piyush's contract and test ETH)

## Session Continuity

**Stopped At:** Before 03-03 task 3
**Resume File:** .planning/workstreams/backend/phases/03-real-optimism-client-settle-sequence-redis-lock-deploy-to-ve/03-03-PLAN.md

**Next, in order:**
1. Plans 04-01 and 04-02 are being revised from `04-RESEARCH.md`; do not execute the current drafts. Then execute 04-01 (live booking client on a fake RPC): it needs nothing from others. Pull request 8 is merged to `mergedTest` (`2dc4dd4`: 428 tests, build and smoke pass there); `mergedTest` to `main` is not opened yet.
2. Task 3 when Piyush's testnet contract and `@ethcm/contracts` are merged and the operator wallet has test ETH (it had 0 at 15:07; Piyush's branch has no contract code yet).
3. Task 4, mainnet: ask Varad first.
4. 04-02 when `ProtectedBooking` is on Arbitrum Sepolia. File the dispute by 02:00, 04:00 at the latest: court 8 usually rules in 60 to 95 min. Court 34 on Arbitrum One needs about 18 h for the appeal period alone, so not before the deadline.

**Deploying:** Vercel project `ethchiangmai-api`, root directory `backend`, GitHub disconnected. Deploy from a clean worktree at the repo root with `vercel link --yes --project ethchiangmai-api`, then `vercel deploy --prod --yes`. `vercel link` edits `.gitignore` and may add a root `vercel.json`: discard both. After a deploy wait about 30 seconds before `smoke.sh URL`: the old deployment still answers some requests at first.

Pull request 5 is merged: `main` has everything up to the QR parser swap.
