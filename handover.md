# Handover

Edit only your own section, to avoid merge conflicts.

## Piyush

- **Last updated:** 26 Dec 2026, 17:47
- **Done:** Phases 1-2. Foundry project, section 3 interfaces, `@ethcm/contracts` (addresses.json, generated ABIs, EIP-712 helpers, 12 tests), and `PromptPayTreasury` + 27 tests. Deployed on Optimism Sepolia at `0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0`; owner `0x287Ff3c4Be754b9A505d8d0eF7C109D53e156808`, treasury `0xe1e4c4c2E05d601e3601d6f1b1F0Ff8049D8113E`, refundDelay 60s, processingTimeout 600s. Smoke payment reached Settled (txs in `blockchain/README.md`). `quoteSigner` is set to `0x0B0D130f8123856c1Bc69E4c8219F51AF74779Bf` and `operator` to `0xf9492B2a471Fe73137e5a44431003Be47e3cA670`. `addresses.json` updated.
- **ProtectedBooking done/deployed (Arbitrum Sepolia):** 28 tests (55 Foundry total) cover offer/accept/release/cancel/dispute/rule 0–3, double dispute, non-arbitrator, template registration and idempotent rule. Deployed at `0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e`, deploy tx `0x230596c518da524007a2e1d2c438dcd37afac5e267eebbd990b94bdaea4a5f30`, block `341183149`; USDC `0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d`; KlerosCore `0xE8442307d36e9bf6aB27F1A009F95CE8E11C3479`; registry `0xe763d31Cb096B4bc7294012B78FC7F148324ebcb`; court 8; 3 jurors; templateId `216`; `extraData = abi.encode(uint256(8), uint256(3), uint256(1))` (96 bytes). Template registered in constructor: policyURI `/ipfs/QmTaZuQjJT9NZCYsqyRmEwLb1Vt3gme1a6BS4NQLiWXtH2`; answers 0x00 refuse, 0x01 pay seller, 0x02 refund payer, 0x03 split; static mappings `[]`. On-chain smoke booking `0xf6249b666d30719fbc3559f16ed2464ad5d9e3363c0ec8858f31f55fba79c624` (0.1 USDC) reached Released (tx hashes in `blockchain/README.md`). `@ethcm/contracts/abi/ProtectedBooking.json` generated; `addresses.json` has address, `deployBlock: 341183149`, `templateId: 216`; 12 shared tests pass; `sync-abi.mjs --check` clean.
- **Interface agreement confirmed:** yes to exact `bookings(bytes32)` getter (10 outputs, status last), `BookingStatusChanged(bytes32 indexed bookingId, uint8 status)` on every status change, and 3-word `extraData`. Varad and I agreed; Shreysh agreed in commit `338fb1f` — all three agree. `docs/SPEC.md` §0 row 7 / §3.2 edit is still pending (shared root file; separate small PR after user go-ahead).
- **Refund timing verified on-chain (Optimism Sepolia, 60s deploy):** Payer paid 0.01 USDC twice. Order A: early refund reverted; after the 60s timer refund succeeded (`0x2e47…85f2`) and paid USDC back. Order B: after operator `markProcessing`, refund during Processing reverted; after the processing timeout refund succeeded (`0x676e…7492`). Test temporarily set `processingTimeout=30` and our test signer/operator; owner restored team signer `0x0B0D…79Bf`, operator `0xf949…A670`, and timeout `600` (txs in `blockchain/README.md`). Payer USDC 9 USDC before and after.
- **PR open:** https://github.com/Xombi17/ETHCHiangMAi/pull/13 (`piyush → mergedTest`); branch includes ProtectedBooking, shared ABI/addresses, Court 8 dispute 260, docs.
- **In progress:** Phase 4 success criterion "one court 8 dispute visible on testnet dashboard" — Piyush filed a contract-level Court 8 test dispute `260` (booking `0x48a5b6f947dec5695439e4428678efb6f6a9c08cda346d82dbdfb5761fa506c6`, dispute tx `0x3fba20fb63f4a8085ca17421b89329c94235a8a2ca7973b8ddbd2628092d040e`, block 341188532; evidence tx `0x228c2cc81bc4c94897aac254009e620dbe7539fa6fa1058f3a37ec9a72b57848`, block 341188722) and awaits the Court 8 ruling; Varad's backend live booking flow is still to be deployed/tested on testnet. Mainnet is out of scope.
- **Next steps:** Varad: merge/use `/Users/piyushutkar/Desktop/varad-testnet.env` (testnet-only keys + `BOOKING_*` config; pass privately, do not commit), set backend `BOOKING_MODE=live`, `BOOKING_CHAIN_ID=421614`, `BOOKING_ADDRESS=0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e`, `BOOKING_FROM_BLOCK=341183149`, `ARBITRUM_RPC_URL=https://sepolia-rollup.arbitrum.io/rpc`; file a test booking via backend by 02:00 (latest 04:00) if needed and record tx / dispute id. Shreysh: second evidence tx to EvidenceModule `0xA88A9a25cE7f1d8b3941dA3b322Ba91D009E1397` (Sepolia) after `dispute`, poll status every ~15s. Piyush: monitor dispute `260` ruling; update handover/README and PR #13; reply on README/video/submission ownership.
- **Blockers / notes:**
  - **Varad, ready:** `@ethcm/contracts` includes generated ABI; contract uses `IArbitrableV2` 3-arg `DisputeRequest`; `dispute(bytes32,string)` selector `0x84146b9d`; contract does not submit evidence (backend does via EvidenceModule). `rule()` rejects only non-arbitrator/non-disputed/invalid ruling; valid 0–3 never reverts and a duplicate call is a no-op. `bookings` returns `status` last as uint8; check `status` before reading `disputeId`/`ruling` (0 is valid). `evidenceUri` getter is also exposed.
  - **BOOKING_MODE:** Piyush says yes to `BOOKING_MODE=mock|live` defaulting to `CHAIN_MODE`; Shreysh to confirm.
  - **Kleros timing:** Court 8 Sepolia usually rules in 60–95 min (some 18.7h); Court 34 Arbitrum One has ~18h unfunded appeal, cannot final-rule before deadline. Ask sponsor if open dispute suffices; no Arbitrum One deploy without confirmation/approval.
  - **Mainnet is out of scope for now;** focus is finishing testnet. Do not deploy to Arbitrum One/Optimism Mainnet.
  - `blockchain/.env` is gitignored local-only (symlinked to secret env for scripts); never commit or print it. `varad-testnet.env` on the Desktop holds testnet-only handoff keys and config; share privately only.

## Shreysh

- **Last updated:** 26 Dec 2026, about 19:05
- **Done:** `@ethcm/qr` parser (40 tests). Every screen on demo data, in the Soi Studio look: landing page with a wallet that opens on scroll, a pinned "How it works" that changes text and phone screen as you scroll and interactive feature boxes, a street map of Chiang Mai behind every page, a floating navigation bar, wallet, scan, pay, failure and refund, receipt, test QR, top up, and the five Protected Booking screens. Route map in `frontend/ROUTES.md`.
- **In progress:** Phase 3. The real Quick Pay flow is written: connect a wallet, scan, quote from the deployed API, approve, `payPromptPay`, settle, receipt, refund, and carrying on after the phone drops the tab. It was clicked through against a **simulated** wallet and chain, with real quotes from the API; `DEMO-0001` shows its real receipt. **No real payment has been sent from the app yet.**
- **Next steps:** a real payment from a phone, by 22:30. Then phase 4, the booking screens on the real contract.
- **Blockers / notes:**
  - **Varad, to switch the live site to real payments** (after this branch is in `main`): set `NEXT_PUBLIC_QUICKPAY=live` and `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` (Shreysh will send the id) on the `ethchiangmai` Vercel project; `NEXT_PUBLIC_API_URL` must stay set, or the build stops with a message. They are read at build time, so deploy again after setting them. Without `NEXT_PUBLIC_QUICKPAY` the site stays the demo.
  - **Varad:** the USDC wording is fixed, and every token swap is labelled simulated. Not deployed yet.
  - **Everyone:** `@walletconnect/ethereum-provider` is pinned to 2.21.8. Newer ones make `pnpm install` fail for the whole repo, so please do not upgrade it.
  - **Piyush, Varad: agreed, 26 Dec, on the three changes to spec 3.2** (`ProtectedBooking`):
    - `bookings(bytes32) returns (address payer, address seller, uint256 amount, uint64 serviceTime, uint64 acceptDeadline, uint64 complaintWindow, bytes32 termsHash, uint256 disputeId, uint256 ruling, uint8 status)`
    - `event BookingStatusChanged(bytes32 indexed bookingId, uint8 status)`, on every status change.
    - `extraData = abi.encode(uint256(courtId), uint256(minJurors), uint256(1))`: 3 words, never packed.
    - Still to do: `docs/SPEC.md` (section 0 row 7 and section 3.2) and `backend/lib/booking.ts` on `varad` show 2 words. Check `status` before `disputeId` or `ruling`: 0 can be a real value there.
    - The frontend will send the evidence as a second transaction after `dispute`, in phase 3.
  - Pay with any token exists in the demo version only, labelled as a simulated swap. Real payments take USDC only, so no swap has to be built.
  - The parser is tested on 6 published library payloads. Nobody has tried a photographed shop code or the camera on a phone yet.
  - Top Up: with real payments on, it links to the two faucets. The simulated bridge is left in the demo version only. Quick Pay needs USDC on Optimism and bookings need it on Arbitrum.
  - The app is called Soi for now, from the design. To rename it, change `APP_NAME` and `Logo`; the wallet picture also shows the name.

## Varad

- **Last updated:** 26 Dec, 18:05
- **Done:** Phases 1 and 2, merged to `mergedTest`. Every route of spec 3.3 works on the mock chain. The Redis store, rate limits, live Optimism client and `@ethcm/qr` are in. Plans 04-01 and 04-03, deployed in mock mode: live booking client with its own `BOOKING_MODE` switch, links that outlive a contract redeploy, evidence that includes the terms, a dispute tx only for the stored terms, and CORS for a list of origins. Plan 05-01: in live mode `/api/health` answers 503 when the operator or quote signer key is not the contract's, and a server restarted in mid-Processing finishes the order with one payout. Plan 04-02 task 1: our booking client is held to the deployed `ProtectedBooking` ABI, `extraData` is 3 words, and your smoke booking reads `released` with its three tx hashes. 557 backend tests pass. The deployed API now runs on testnet: Quick Pay on Optimism Sepolia, booking on Arbitrum Sepolia. One booking went through it to a real testnet dispute: 261 in Kleros court 8, filed 17:46, evidence attached, no ruling yet. Types are in `@ethcm/api`.
- **In progress:** Plan 03-03. The mock backend is live at https://ethchiangmai-api.vercel.app with Redis; `smoke.sh` passes 19 of 19 there. The frontend is deployed at https://ethchiangmai.vercel.app from `main` at `8f6fce7`, on demo data, with `NEXT_PUBLIC_API_URL` set but not read by any code yet. The deployed API accepts browser calls from both `https://ethchiangmai.vercel.app` and `http://localhost:3000`.
- **Next steps:** a testnet payment settled through our backend at 17:50 (order `0xf318a3c05d717dc0c5f06e560adac88548cf23cbfa157f6527540fab9d286675`, `DEMO-0001`). Next: a payment through the deployed API, and the ruling of dispute 261.
- **Blockers / notes:**
  - **Everyone:** all three branches are merged to `main` (pull requests 13 to 16, about 17:57). Run `git fetch origin && git merge origin/main` before you go on. All JS tests and the 55 Solidity tests pass on it.
  - **Everyone:** testnet only for now; mainnet is out of scope until the demo (Varad, 26 Dec).
  - **Everyone:** what is done, what to do now and what to decide is in `.planning/CHECKLIST.md`. I also updated your `ROADMAP.md`, at Varad's request; your `STATE.md` is untouched.
  - **Shreysh, Quick Pay on the deployed API is real testnet since about 18:00:**
    - Chain 11155420, treasury `0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0`, USDC `0x5fd84259d66Cd46123540766Be93DFE6D43130D7`. The payer's wallet needs test USDC and a little test ETH.
    - Order: `POST /api/quote`, USDC `approve`, `payPromptPay` before the quote expires (120 s), then `POST /api/settle` with the payment's tx hash. Settle can take a minute: show progress and do not time out early. A zero or made-up tx hash gives `TX_NOT_FOUND`, never a receipt.
    - For screens without a wallet, run the mock locally.
    - Wording: the contracts take USDC only. "With the token you already hold" (`app/page.tsx`, `app/layout.tsx`) and "Any token in" (`app/page.tsx`) must say USDC, or be labelled simulated right there. `components/landing.tsx` says "Swapped to" without the label.
    - The landing page from `main` is live. Please confirm that build is final, or tell Varad when to deploy again.
  - **Shreysh, for mock work:** `pnpm --filter @ethcm/backend dev` (port 3001). The demo QR, demo seller and settings are in `backend/README.md`. Add `"@ethcm/api": "workspace:*"` and list it in `transpilePackages`.
    - Money is a decimal string everywhere, never a number.
    - A `txHash` of all zeros gives `TX_NOT_FOUND`, for failure screens. Booking status is always `none` on mock.
    - `rate.thbPerUsdc` and `receipt.rate` are the market rate before the 0.4% spread; label them that way.
    - Quote, booking and evidence can answer HTTP 429 with code `BUSY` (20, 10 and 10 requests per minute): show "try again in a minute".
    - After `QUOTE_EXPIRED` from settle, still offer a retry: the server can lag behind the chain.
    - After a lost connection, call settle again with the same `orderId` and `txHash`: it resumes and pays out once. If it answers `paid` or `processing`, call again; a crashed server's lock ends within 150 s.
  - **Piyush, thank you:** the treasury on Optimism Sepolia matches our backend (checked on chain), and `@ethcm/contracts` is in use. I keep a typed copy of the treasury ABI, because a JSON import loses viem's types; a test holds it to yours. Next:
    - Your refund tests changed the signer and operator on the shared treasury. They are back, our health check passes. Please do not change them again without telling us: every payment in the app would fail meanwhile.
    - `ProtectedBooking`: thank you. Your branch at `9b05a4c` is merged into `varad`, all JS tests pass, and the deployed contract reads back as you describe. `forge test`: 55 of 55 pass here too.
  - **Piyush, answers to your research questions** (both change section 3, so Shreysh must agree too):
    - Events: yes, I need them, and a getter. Spec 3.2 gives me no way to read a booking. Please add `bookings(bytes32) view returns (address payer, address seller, uint256 amount, uint64 serviceTime, uint64 acceptDeadline, uint64 complaintWindow, bytes32 termsHash, uint256 disputeId, uint256 ruling, uint8 status)` and `event BookingStatusChanged(bytes32 indexed bookingId, uint8 status)`, emitted on every status change.
    - `extraData`: I agree with your 3-word form, dispute kit 1. I checked by RPC that kit 1 is supported in court 8 and court 34; the fee is 0.00081 ETH either way.
  - **Everyone, Kleros timing (corrected: an earlier note said 36 h):** court 34 on Arbitrum One closes an unfunded appeal after about 18 h, still past the 08:00 deadline, so a dispute filed there cannot get a final ruling in time. Ask the sponsor whether an open dispute is enough. Court 8 on Sepolia is ruled by a third-party keeper and AI juror, usually in 60 to 95 min; two recent ones took 18.7 h. File the demo dispute by 02:00 to leave time for a second try, 04:00 at the latest.
  - **Piyush, before you write `ProtectedBooking`** (details in backend `04-RESEARCH.md`):
    - `rule()` must never revert on a valid ruling: the deployed KlerosCore has no try/catch, so a revert blocks the ruling.
    - Jurors do not see the string passed to `dispute()`. They see `submitEvidence(disputeId, json)` on the Kleros EvidenceModule (Sepolia `0xA88A9a25cE7f1d8b3941dA3b322Ba91D009E1397`).
    - Dispute template: `policyURI` must be an `/ipfs/...` path, and label the answers 1 pay the seller, 2 refund the payer, 3 split. A dispute with unlabelled options was ruled "refuse to arbitrate" today.
  - **Shreysh, because of that the payer's wallet sends a second transaction after `dispute`:**
    1. Poll `GET /api/booking/:id` until `disputeId` is there.
    2. `GET` the `evidenceUri` and keep the body as text, unchanged.
    3. Send `submitEvidence(uint256 disputeId, string text)`, value 0, from the payer's wallet on the chain of `tx.chainId`, to the Kleros EvidenceModule: `0xA88A9a25cE7f1d8b3941dA3b322Ba91D009E1397` on 421614 (Sepolia), `0x48e052B4A6dC4F30e90930F1CeaAFd83b3981EB3` on 42161 (One). Send it at once: the evidence period is 15 minutes in court 8, 10 in court 34. It is public and permanent: demo data only.
  - **Shreysh, also:**
    - Poll the booking status about every 15 s.
    - `disputeId` and `ruling` can be 0, and both are valid: go by `status`, and test for `undefined`, not for truth. A refund by ruling reads `ruled` with ruling 2; `refunded` only follows `cancel`.
    - Give `serviceTime` enough lead: the seller must accept before it.
    - A disputed booking to build the screens on: `GET /api/booking/0x2f269ab924cd90e28ad27e45bc97b234de36b799e755f8f9550c3b5f984fc756`. It turns `ruled` when court 8 decides.
    - Booking on the deployed API is live on Arbitrum Sepolia since about 17:45: `offer` and `accept` need real testnet transactions, and earlier booking links answer 404. Only allowlisted sellers work: `0x8D4e6059DCF8c3773c353c30F9b1c0AE5f98e795` is the test seller. To use another, ask Varad.
    - The dispute route answers `NOT_ALLOWED` when the offer did not carry our `termsHash`.
    - The evidence `description` now holds the payer's claim and the terms, in Markdown.
  - **Piyush:** your `dispute()` need not submit evidence, our side does.
  - **To agree, spec section 3:**
    1. There is no error code for a malformed request. I return the closest existing code with HTTP 400, and suggest adding `BAD_REQUEST`.
    2. `GET` on `/api/booking/:id/evidence` is new, so jurors can open the evidence link.
    3. Anyone who knows a booking id can fill its 20 evidence slots and block the payer's dispute through the API. A fix needs a payer signature. A dispute sent straight to the contract still works.
    4. Piyush said yes; Shreysh, please say yes or no: a backend flag `BOOKING_MODE=mock|live`, default `CHAIN_MODE`, so booking can go live before Quick Pay. The spec changes after your yes, in its own pull request.

## Merge testing (mergedTest)

- **Last updated:**
- **Branches merged:**
- **Test results:**
- **Known issues:**
