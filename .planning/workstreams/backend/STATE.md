---
workstream: backend
created: 2026-12-26
---

# Project State

## Current Position

**Status:** Phase 3 in progress
**Current Phase:** 3
**Last Activity:** 2026-12-26
**Last Activity Description:** Pull requests 6 and 7 merged; QR parser swapped (03-03 task 1); mock backend deployed to Vercel (task 2, not finished)

## Progress

**Phases Complete:** 2
**Current Plan:** 03-03, task 2

## Session Continuity

**Stopped At:** 03-03 task 2
**Resume File:** .planning/workstreams/backend/phases/03-real-optimism-client-settle-sequence-redis-lock-deploy-to-ve/03-03-PLAN.md

**Next, in order:**
1. Done: mock chain state is in the Store (merged into varad, 428 tests pass).
2. Varad adds `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` to the Vercel project (agents may not read `.env.local`).
3. Redeploy, then `backend/scripts/smoke.sh https://ethchiangmai-api.vercel.app` must pass 19 of 19. The first deploy failed 3 checks (settle and order) because each instance had its own memory. Redeployed `21f1ab1` at 15:07: functions run in sin1, and the same 3 checks still fail because step 2 is not done. New variables need another redeploy.
4. Task 3 when Piyush's testnet contract and `@ethcm/contracts` are merged and the operator wallet has test ETH (it had 0 at 15:07; Piyush's branch has no contract code yet).
5. Task 4, mainnet: ask Varad first.

**Deploying:** Vercel project `ethchiangmai-api`, root directory `backend`, GitHub disconnected. Deploy from a clean worktree at the repo root with `vercel link --yes --project ethchiangmai-api`, then `vercel deploy --prod --yes`. `vercel link` edits `.gitignore` and may add a root `vercel.json`: discard both.

Pull request 5 is merged: `main` has backend phases 1 to 2, Redis, the live client and the frontend. The QR parser swap and later commits are only on `varad`: open a new pull request to `mergedTest` once the deployed smoke test passes.
