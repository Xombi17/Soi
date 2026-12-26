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
1. Mock chain state moves from memory to the Store (a subagent is on it; its branch is `worktree-agent-*` if not merged yet). Review, test, merge.
2. Varad adds `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` to the Vercel project (agents may not read `.env.local`).
3. Redeploy, then `backend/scripts/smoke.sh https://ethchiangmai-api.vercel.app` must pass 19 of 19. The first deploy failed 3 checks (settle and order) because each instance had its own memory. Check that functions run in sin1, not iad1.
4. Task 3 when Piyush's testnet contract and `@ethcm/contracts` are merged and the operator wallet has test ETH (it had 0 at 15:05).
5. Task 4, mainnet: ask Varad first.

**Deploying:** Vercel project `ethchiangmai-api`, root directory `backend`, GitHub disconnected. Deploy from a clean worktree at the repo root with `vercel link --yes --project ethchiangmai-api`, then `vercel deploy --prod --yes`. `vercel link` edits `.gitignore` and may add a root `vercel.json`: discard both.

**Waiting on Varad:** whether to merge pull request 5 (`mergedTest` into `main`).
