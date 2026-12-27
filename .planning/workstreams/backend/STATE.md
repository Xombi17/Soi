---
workstream: backend
created: 2026-12-26
---

# Project State

**Devfolio submission:** Soi is published at https://devfolio.co/projects/soi-bf52 with six verified screenshots from https://soi-eth.vercel.app, current project and challenge descriptions, and the demo video at https://youtu.be/baAMjOs7_Ls. Both track applications are present and the submission links to the public repository at https://github.com/Xombi17/Soi.

**Bookings restored, 27 Dec:** the listings, new-booking flow and home page booking parts are back on the website at Varad's request; backend and contract unchanged. 139 frontend tests and both builds pass. Open: a new booking from a real wallet.

**Soi demo copy:** The landing page, checkout in both modes, receipts and supporting screens use neutral wording on `varad` at Varad’s request. The presenter will explain the simulation during the demo. The API keeps the simulated payout fields and `DEMO-` references.

**tUSD, 27 Dec 07:30:** Quick Pay uses the tUSD treasury `0x023cb527983155E6cC88E36063FDFEef32Ced9e3`. Older receipts are read from the USDC treasury. Open: a first tUSD payment from a real wallet.

**Addresses, 27 Dec 07:02:** the site is soi-eth.vercel.app, the API mysoi-api.vercel.app; older site addresses redirect, the old API still serves. Open: root `README.md` and `docs/` still name the old addresses, which work.

**Release, 27 Dec 06:24:** PRs #94 and #98 put the website policy fix (Google login, MetaMask phone relay) on `main`, and `DATA_ENCRYPTION_KEY` is set on the live API. Soi is submitted on Devfolio. Open: save a traveller check and finish a Google login on the live site, MetaMask on a real phone, video and code links on Devfolio.

**Local accounts acceptance** · Firebase-shaped Google sign-in tokens are checked with local RSA keys. Account deletion is tested through the Redis adapter against fake Upstash, and account CORS preflights are checked on a built local API. A real Google sign-in through the browser and deletion on deployed Redis remain open. `AUTH_REQUIRED` stays off for the rollout.

**Evidence fixture handoff** · The booking integration test can export a signed request and test booking for Shreysh. Initial and repeat submissions return HTTP 200 and the same evidence URI. Wrong-wallet signatures and changed text return HTTP 403. See `backend/README.md` for regeneration. Browser wallet signing is pending.

**Phase 8, audit:** findings 1 to 6 fixed (`08-01`), 887 backend tests, 122 frontend tests, builds and 28 smoke checks pass. Open: App Check setup, protection of `main`, pnpm 12.10, website CSP.

**Phase 7, accounts:** plan 07-01 is built on `varad`, not deployed. 822 backend tests, 63 agent tests, typechecks, build and 27 smoke checks pass. Checked against the real `soi-chiangmai` Firebase project with throwaway accounts, since removed: an unverified user is refused a quote, a verified one gets a quote and a booking, altered and unsigned tokens are refused, the 21st quote in a minute is 429. Not tested yet: a Google sign-in token, a browser calling across origins, delete on the real Redis. To deploy: set `FIREBASE_PROJECT_ID=soi-chiangmai` and `AGENT_API_KEY` on the API's Vercel project; set `AUTH_REQUIRED=on` only once the login screens are live. Next: Shreysh's screens (`07-FRONTEND.md`), then the audit (phase 8). Firebase's packaged CLI fails on `auth:import`; `npx firebase-tools` works.

**Booking dispute integration** · The local fixture test exercises signed evidence, an idempotent retry, dispute transaction preparation, the transition to a mined ruling fixture, and the exact Telegram reply. It uses fake Redis and Arbitrum RPC responses. Browser wallet authorization and live Telegram delivery remain separate checks.

**Booking ruling reconciliation** · The `varad` API reads the contract ruling and includes the payer and seller USDC payouts from a matching mined `Ruled` event. Event read failures leave the ruling visible with payout details unavailable. The new response field is optional for existing clients.

**Booking evidence authorization** · The `varad` backend requires an expiring payer signature for evidence submissions and returns the existing record for identical authorized text. The booking testnet runner and agent CLI send the new headers. Telegram directs the payer to the dispute form. Browser signing is still pending with Shreysh.

**Quick Pay recovery follow-up** · The `varad` branch saves verified payment metadata before settlement writes. Retrying with the original order ID and payment hash can resume a live order after the quote expires. Receipt reads use the durable record when present. Older orders still use the existing quote and payment hash keys. Treasury cutover and migration are separate work.

**Quick Pay readiness follow-up** · The `varad` branch adds a bounded, read-only Redis probe and checks for an operator ETH balance in the live health endpoint. The HTTP response shape stays the same. All 623 backend tests, typecheck and build passed locally. A replacement treasury is still needed for the requested Quick Pay cap removal.

**Receipt layout:** Payment summary first, technical details collapsed. The original scanned PromptPay ID is masked and kept only on the scanning device for new payments. The receipt identifies the actual testnet recipient and preserves the THB simulation disclosure. No bank, contract or API configuration changes.

**Phase 6:** branch `phase6` holds the USDC bridge (hidden unless `NEXT_PUBLIC_BRIDGE=on`), the seller agent (off without `SELLER_AGENT_KEY`), honest juror wording, the agent's story first on `/demo`, icon and link preview, and Shreysh's PR 55. Merged through PRs #66 and #67; API and frontend deployed from `defc1a9` on 26 Dec, about 23:45, with both switches unset. Checked live: all pages, health, team QR, demo seller, `/demo` order, bridge hidden, seller agent answers 403 off. Roll back with `vercel rollback` to `ethchiangmai-5e8dll44d` (frontend) and `ethchiangmai-api-dm417nnxt` (API). 27 Dec, about 00:25: frontend deployed again from `ccbb018` (PR #69) with the new `/top-up` and the hidden `/move` (`06-04-SUMMARY.md`); roll back to `ethchiangmai-2cz1fjfx9`. Next: Varad tests, one real transfer, one real accept. See `phases/06-usdc-bridge/06-01-SUMMARY.md` and `06-02-SUMMARY.md`.

**Transaction IDs and Kleros:** Frontend 77d3fc0 is deployed through PRs #64 and #65. Demo order `DEMO-0004` shows payment, processing and settlement transaction IDs and the simulated payout reference/hash. The checkout, wallet and receipt expose the relevant references. Arbitrum Sepolia ruling receipts confirm the outcomes for 261, 262 and 265. The demo links to each ruling.

**Checkout confirmation:** Frontend e6627ef is deployed through PRs #62 and #63. The frontend preserves the original QR details across the test-shop switch and displays the payout record on the live receipt. The laptop payment `DEMO-0004` settled on Optimism Sepolia and matched the stored payout hash. The separate KBank sandbox sample verified for ฿1. No API or contract changes.

**Quick Pay cap removal pending:** A read-only Optimism Sepolia simulation at 5.000001 USDC returned `over cap` from the deployed treasury. After Piyush provides a replacement testnet deployment, update the API, checkout and testnet runner together. Verify a payment above 5 USDC through settlement and preserve access to old orders before switching production.

## Current Position

**Status:** All five phases done on testnet; phase 5 verified (`05-UAT.md`, 6 of 6)
**Current Phase:** 5
**Last Activity:** 2026-12-26
**Last Activity Description:** Deployed frontend 8aa250e through PRs #60 and #61. Verified live checkout to the wallet prompt, contract quote signer, 66 frontend tests and 24 smoke checks. Replaced the external QR notice with an explicit switch to the team test shop. Verified the same ฿20.35 after reload and the 5 USDC limit locally. No API or allowlist changes.

**Unsigned estimates:** Added /api/quote/preview and wallet-free estimates on /pay. PRs #58 and #59 merged. API and frontend deployed from 413938e. Both typechecks and builds passed with 617 backend tests, 66 frontend tests and 24 smoke checks. Production passed the external preview, approved test payment up to wallet connection, over-cap and checksum checks. Signed quotes still require the allowlist.

**QR release:** PRs #56 and #57 merged. Frontend deployed from 2df4f12. Production Paste text, privacy toggle, team QR manual entry and separate sandbox verification passed. All 65 frontend tests passed. Tested a static phone QR from an image. Added masked review details and opt-in payload display. Typecheck, live build and 15 frontend test files passed. The deployed API correctly refused a non-team recipient. No new allowlist entries.

**Previous release:** Varad authorized the live frontend and backend rollout. The /demo page checks the KBank sandbox separately from simulated payouts and links to testnet payment and booking examples. PRs #53 and #54 merged. Both Vercel projects deployed from main ebabbde. Both builds and typechecks passed with 613 backend tests, 23 smoke checks and 64 frontend tests.

## Progress

**Phases Complete:** 5
**Current Plan:** none left; dispute 265 (the agent's) ended in ruling 2, payer refunded 1 USDC at 22:12

## Session Continuity

**Stopped At:** Verified /demo on production including live slip verification, DEMO-0003 payout match and receipt, both Kleros rulings and QR payment review up to wallet connection. No new chain writes. Physical camera and wallet signing remain untested. Dispute 265 is final: ruling 2. SCB app keys unavailable.
**Resume File:** .planning/workstreams/backend/phases/04-booking-routes-on-arbitrum-evidence-ruling-poller/04-02-SUMMARY.md

**Release settings:** Both frontend modes live on Sepolia with NEXT_PUBLIC_API_URL=https://ethchiangmai-api.vercel.app. BANK_MODE=sandbox and BANK_PROVIDER=kbank. `KBANK_CONSUMER_KEY` and `KBANK_CONSUMER_SECRET` must be set as sensitive Vercel variables; no credentials live in the repo. Testnet only. The operator must sign new transactions in their wallet.

**Next, in order:**
1. Phase 4: 04-01 and 04-03 are done, merged into `varad` and deployed in mock mode (16:37: remote smoke 19 of 19, CORS for both frontends). 04-02 comes last.
   `main` has all three branches (pull requests 13 to 16): `varad` at `251827f`, `piyush` at `2a592ee`, `shreysh` at `f2bb3d5`. Foundry is not installed here; `forge test` ran through the npm package `@foundry-rs/forge`, outside the repo. The deployed backend still runs the build from 16:37.
2. 03-03 is done: a testnet payment reached `Settled` (`03-03-SUMMARY.md`). Quick Pay is live on Optimism Sepolia on the deployed API since about 18:00 (all settings and both keys are saved in Vercel). Checked: health, a quote signed by the contract's `quoteSigner`, CORS, `DEMO-0001` settled again with the same receipt, dispute 261 still read. `DEMO-0002` was paid through it (order `0xb311f07d16f540252a05a94e53c42f2b77ce89c313ecb34642812e42dc2e0dfb`), but the first settle answered 502: one RPC node had the receipt, the next had not seen the block. Fixed in `4f2d765` and `b5b97b9`, deployed about 18:13. After it `DEMO-0003` settled on the first call (order `0xa84167bf25baf4662af4ef711a7a83d8f8fe2897f805cdeab7399052c1cbfc29`). Undo with `CHAIN_MODE=mock` and a redeploy. `smoke.sh URL` expects mock, so it fails there now.
3. 03-03 task 4, mainnet: out of scope until the demo (Varad, 26 Dec). Ask Varad before reopening it. If Quick Pay goes live before booking, set `BOOKING_MODE=mock`.
4. 05-01 is done (`05-01-SUMMARY.md`), not deployed. 05-02 is built with rules, no AI model; see `05-02-SUMMARY.md`.
5. 04-02 is unblocked on Piyush's side: `ProtectedBooking` is at `0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e` on Arbitrum Sepolia, deploy block 341183149, ABI in `@ethcm/contracts`, merged into `varad`. Task 1 is done (`04-02-SUMMARY.md`, in progress). Task 2: Varad approved the deploy to the same project and the test spending. Deployed about 17:45: remote smoke 19 checks, 1 failed, the expected one (dispute tx of a booking never offered on chain). Wallets are funded and their keys are in `backend/.env.testnet.local`. Task 3 is done: dispute 261, ids in `04-02-SUMMARY.md`. Next is task 4: the ruling. A hook stops agents from loading the keys file, so Varad runs scripts that need it. File the dispute by 02:00, 04:00 at the latest: court 8 usually rules in 60 to 95 min. Court 34 on Arbitrum One needs about 18 h for the appeal period alone, so not before the deadline.

**Deploying the frontend:** deployed from `main` at `defc1a9` with both flags live. Vercel project `ethchiangmai`, root directory `frontend`, https://ethchiangmai.vercel.app, GitHub not connected. Same steps as the backend, with that project name.

**Deploying:** Vercel project `ethchiangmai-api`, root directory `backend`, GitHub disconnected. The seller `0x8D4e6059DCF8c3773c353c30F9b1c0AE5f98e795` is only in the running deployment: until it is in the saved `ALLOWED_QR_OR_WALLETS`, each deploy needs `-e ALLOWED_QR_OR_WALLETS=0066000000000,0x000000000000000000000000000000000000dEaD,0x8D4e6059DCF8c3773c353c30F9b1c0AE5f98e795`. Undo live booking with `BOOKING_MODE=mock` and a redeploy. Deploy from a clean worktree at the repo root with `vercel link --yes --project ethchiangmai-api`, then `vercel deploy --prod --yes`. `vercel link` edits `.gitignore` and may add a root `vercel.json`: discard both. After a deploy wait about 30 seconds before `smoke.sh URL` (from a checkout with packages installed): the old deployment still answers some requests at first.

