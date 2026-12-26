---
workstream: backend
created: 2026-12-26
---

# Project State

## Current Position

**Status:** All five phases done on testnet; phase 5 verified (`05-UAT.md`, 6 of 6)
**Current Phase:** 5
**Last Activity:** 2026-12-26
**Last Activity Description:** dispute 261 ruled 1 and paid out, read back through the deployed API; site deployed from `main` at `90366d7`, on demo data; optional bank sandbox integrated locally on `varad`. Typecheck and build passed, 613 tests and 23 smoke checks passed. KBank OAuth and TESTREF001 verified live directly and through the backend (1.00 THB). SCB needs app credentials and a sandbox slip for authenticated verification. See backend/README.md. Default offline, payouts always simulated. No deployment.

## Progress

**Phases Complete:** 5
**Current Plan:** none left; the ruling of dispute 265 (the agent's) is open

## Session Continuity

**Stopped At:** nothing left to build. Open: the ruling and payout of dispute 265. The KBank/SCB sandbox work was dropped twice (Varad, 26 Dec, 21:04): do not add it again. Team view: `.planning/CHECKLIST.md`
**Resume File:** .planning/workstreams/backend/phases/04-booking-routes-on-arbitrum-evidence-ruling-poller/04-02-SUMMARY.md

**Decided 26 Dec, 19:10 (Varad):** the website stays on demo data, no real testnet payments from the app for now. Piyush runs everything on chain: give him the commands, not Varad. First one: `booking-testnet.mjs refund`, a third dispute meant to show a refund (260 ruled 0 and executed; 261 voted 1).

**Next, in order:**
1. Phase 4: 04-01 and 04-03 are done, merged into `varad` and deployed in mock mode (16:37: remote smoke 19 of 19, CORS for both frontends). 04-02 comes last.
   `main` has all three branches (pull requests 13 to 16): `varad` at `251827f`, `piyush` at `2a592ee`, `shreysh` at `f2bb3d5`. Foundry is not installed here; `forge test` ran through the npm package `@foundry-rs/forge`, outside the repo. The deployed backend still runs the build from 16:37.
2. 03-03 is done: a testnet payment reached `Settled` (`03-03-SUMMARY.md`). Quick Pay is live on Optimism Sepolia on the deployed API since about 18:00 (all settings and both keys are saved in Vercel). Checked: health, a quote signed by the contract's `quoteSigner`, CORS, `DEMO-0001` settled again with the same receipt, dispute 261 still read. `DEMO-0002` was paid through it (order `0xb311f07d16f540252a05a94e53c42f2b77ce89c313ecb34642812e42dc2e0dfb`), but the first settle answered 502: one RPC node had the receipt, the next had not seen the block. Fixed in `4f2d765` and `b5b97b9`, deployed about 18:13. After it `DEMO-0003` settled on the first call (order `0xa84167bf25baf4662af4ef711a7a83d8f8fe2897f805cdeab7399052c1cbfc29`). Undo with `CHAIN_MODE=mock` and a redeploy. `smoke.sh URL` expects mock, so it fails there now.
3. 03-03 task 4, mainnet: out of scope until the demo (Varad, 26 Dec). Ask Varad before reopening it. If Quick Pay goes live before booking, set `BOOKING_MODE=mock`.
4. 05-01 is done (`05-01-SUMMARY.md`), not deployed. 05-02 is built with rules, no AI model; see `05-02-SUMMARY.md`.
5. 04-02 is unblocked on Piyush's side: `ProtectedBooking` is at `0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e` on Arbitrum Sepolia, deploy block 341183149, ABI in `@ethcm/contracts`, merged into `varad`. Task 1 is done (`04-02-SUMMARY.md`, in progress). Task 2: Varad approved the deploy to the same project and the test spending. Deployed about 17:45: remote smoke 19 checks, 1 failed, the expected one (dispute tx of a booking never offered on chain). Wallets are funded and their keys are in `backend/.env.testnet.local`. Task 3 is done: dispute 261, ids in `04-02-SUMMARY.md`. Next is task 4: the ruling. A hook stops agents from loading the keys file, so Varad runs scripts that need it. File the dispute by 02:00, 04:00 at the latest: court 8 usually rules in 60 to 95 min. Court 34 on Arbitrum One needs about 18 h for the appeal period alone, so not before the deadline.

**Deploying the frontend:** last deployed about 17:58 from `main` at `6ace8aa`. Vercel project `ethchiangmai`, root directory `frontend`, https://ethchiangmai.vercel.app, GitHub not connected. Same steps as the backend, with that project name.

**Deploying:** Vercel project `ethchiangmai-api`, root directory `backend`, GitHub disconnected. The seller `0x8D4e6059DCF8c3773c353c30F9b1c0AE5f98e795` is only in the running deployment: until it is in the saved `ALLOWED_QR_OR_WALLETS`, each deploy needs `-e ALLOWED_QR_OR_WALLETS=0066000000000,0x000000000000000000000000000000000000dEaD,0x8D4e6059DCF8c3773c353c30F9b1c0AE5f98e795`. Undo live booking with `BOOKING_MODE=mock` and a redeploy. Deploy from a clean worktree at the repo root with `vercel link --yes --project ethchiangmai-api`, then `vercel deploy --prod --yes`. `vercel link` edits `.gitignore` and may add a root `vercel.json`: discard both. After a deploy wait about 30 seconds before `smoke.sh URL` (from a checkout with packages installed): the old deployment still answers some requests at first.

