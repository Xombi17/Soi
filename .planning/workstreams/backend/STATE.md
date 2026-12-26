---
workstream: backend
created: 2026-12-26
---

# Project State

## Current Position

**Status:** Phase 3 in progress
**Current Phase:** 3
**Last Activity:** 2026-12-26
**Last Activity Description:** 05-01 and 04-02 task 1 built and reviewed, not deployed; our booking client reads the deployed ProtectedBooking

## Progress

**Phases Complete:** 2
**Current Plan:** 03-03, task 3 (code done; Varad runs the payment)

## Session Continuity

**Stopped At:** 03-03 task 3, waiting for the output of `pay-testnet.mjs`. Team view: `.planning/CHECKLIST.md`
**Resume File:** `.continue-here.md` next to .planning/workstreams/backend/phases/03-real-optimism-client-settle-sequence-redis-lock-deploy-to-ve/03-03-PLAN.md

**Next, in order:**
1. Phase 4: 04-01 and 04-03 are done, merged into `varad` and deployed in mock mode (16:37: remote smoke 19 of 19, CORS for both frontends). 04-02 comes last.
   Pull requests 9 to 12 are merged: `main` has everything on `varad` up to `1ff49ef`, Piyush's work at `8055f7b` included. `forge test` was not run at the merge (no Foundry on this machine). The deployed backend still runs the build from 16:37.
2. 03-03 task 3: code merged into `varad` (`origin/piyush` at `8055f7b` included). Varad runs the payment, because agents may not use the keys: `backend/README.md`, "Testnet payment". Then record the tx hashes in `03-03-SUMMARY.md`. The operator wallet has 0.003 test ETH.
3. 03-03 task 4, mainnet: out of scope until the demo (Varad, 26 Dec). Ask Varad before reopening it. If Quick Pay goes live before booking, set `BOOKING_MODE=mock`.
4. 05-01 is done (`05-01-SUMMARY.md`), not deployed. 05-02 comes after 04-02 and has not been through the plan checker.
5. 04-02 is unblocked on Piyush's side: `ProtectedBooking` is at `0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e` on Arbitrum Sepolia, deploy block 341183149, ABI in `@ethcm/contracts`, merged into `varad`. Task 1 is done (`04-02-SUMMARY.md`, in progress). Next is task 2, which needs Varad: approval to deploy (same project suggested), two funded wallets, the seller's address. File the dispute by 02:00, 04:00 at the latest: court 8 usually rules in 60 to 95 min. Court 34 on Arbitrum One needs about 18 h for the appeal period alone, so not before the deadline.

**Deploying the frontend:** Vercel project `ethchiangmai`, root directory `frontend`, https://ethchiangmai.vercel.app, GitHub not connected. Same steps as the backend, with that project name.

**Deploying:** Vercel project `ethchiangmai-api`, root directory `backend`, GitHub disconnected. Deploy from a clean worktree at the repo root with `vercel link --yes --project ethchiangmai-api`, then `vercel deploy --prod --yes`. `vercel link` edits `.gitignore` and may add a root `vercel.json`: discard both. After a deploy wait about 30 seconds before `smoke.sh URL` (from a checkout with packages installed): the old deployment still answers some requests at first.

