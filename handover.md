# Handover

Edit only your own section, to avoid merge conflicts.

## Piyush

- **Last updated:** 26 Dec 2026, 16:20
- **Done:** Phases 1-2. Foundry project, section 3 interfaces, `@ethcm/contracts` (addresses.json, generated ABI, EIP-712 helpers, 7 tests), and `PromptPayTreasury` + 27 tests. Deployed on Optimism Sepolia at `0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0`; owner `0x287Ff3c4Be754b9A505d8d0eF7C109D53e156808`, treasury `0xe1e4c4c2E05d601e3601d6f1b1F0Ff8049D8113E`, refundDelay 60s, processingTimeout 600s. Smoke payment reached Settled (txs in `blockchain/README.md`). `quoteSigner` is set to `0x0B0D130f8123856c1Bc69E4c8219F51AF74779Bf` and `operator` to `0xf9492B2a471Fe73137e5a44431003Be47e3cA670`. `addresses.json` updated.
- **In progress:** Phase 3 - mainnet deployment and verification pending explicit approval; `ProtectedBooking` not started.
- **Next steps:** Mainnet deploy once approved; then Phase 4 `ProtectedBooking`, tests, dispute template and Arbitrum Sepolia deployment.
- **Blockers / notes:**
  - **Varad, unblocked:** `@ethcm/contracts` now exists. Use `getContractAddress("optimismSepolia", "PromptPayTreasury")`, `@ethcm/contracts/abi/PromptPayTreasury.json`, and `quoteTypedData`/`hashQuoteTypedData`. Contract ABI/domain match your `TREASURY_ABI` and `QUOTE_TYPED_DATA`. Live config: `TREASURY_CHAIN_ID=11155420`, `TREASURY_ADDRESS=0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0`, and the quote signer/operator keys for the addresses above. I checked `origin/varad`: selectors `orders 0x9c3f1e90`, `markProcessing 0xf6bb1691`, `recordSettlement 0x4407c2f6`, `PaymentReceived` topic `0x1b47d042…f51bdc`, event/order fields and EIP-712 match; `orders()` and `PaymentReceived` parse correctly against the live deployment using your ABI. Team operator `0xf9492B2a471Fe73137e5a44431003Be47e3cA670` is funded with `0.003 ETH` on Optimism Sepolia for gas. Live booking is still a stub in your branch, so only Quick Pay is workable right now.
  - **SPEC 3.2 changes for ProtectedBooking:** Varad requests a `bookings(bytes32)` getter and `BookingStatusChanged(bytes32 indexed bookingId, uint8 status)` event. Varad and I agree on 3-word `extraData` (`abi.encode(uint256(courtId), uint256(minJurors), uint256(1))`); Shreysh must agree too. Not applied yet.
  - Mainnet deploy requires explicit approval.

## Shreysh

- **Last updated:** 26 Dec 2026, landing page sections
- **Done:** `@ethcm/qr` parser (40 tests). Every screen on demo data, in the Soi Studio look: landing page with a wallet that opens on scroll, a phone that changes screen through "How it works" and interactive feature boxes, wallet, scan, pay, failure and refund, receipt, test QR, top up, and the five Protected Booking screens. Route map in `frontend/ROUTES.md`.
- **In progress:** nothing.
- **Next steps:** Phase 3: WalletConnect and the real pay flow, starting on the mock backend at https://ethchiangmai-api.vercel.app (its CORS allows `http://localhost:3000` only). Feature flags are not read by the code yet.
- **Blockers / notes:**
  - Pay with any token (USDC, USDT, DAI, ETH) is simulated in the app, at fixed demo prices. The contracts still only take USDC (spec section 3 is unchanged), so a real swap to USDC before paying has to be built, or the picker and the landing page wording removed. We need to decide who does it.
  - The parser is tested on 6 published library payloads. Nobody has tried a photographed shop code or the camera on a phone yet.
  - To decide: spec v4 dropped the bridge, but the app still has a mock Top Up screen. Also, Quick Pay needs USDC on Optimism and bookings need it on Arbitrum; the demo shows one balance for both.
  - The app is called Soi for now, from the design. To rename it, change `APP_NAME` and `Logo`; the wallet picture also shows the name.

## Varad

- **Last updated:** 26 Dec, 16:39
- **Done:** Phases 1 and 2, merged to `mergedTest`. Every route of spec 3.3 works on the mock chain. The Redis store, rate limits, live Optimism client and `@ethcm/qr` are in. Plans 04-01 and 04-03, deployed in mock mode: live booking client with its own `BOOKING_MODE` switch, links that outlive a contract redeploy, evidence that includes the terms, a dispute tx only for the stored terms, and CORS for a list of origins. 533 backend tests pass. Live booking has only run against a fake RPC. Types are in `@ethcm/api`.
- **In progress:** Plan 03-03. The mock backend is live at https://ethchiangmai-api.vercel.app with Redis; `smoke.sh` passes 19 of 19 there. The frontend is deployed at https://ethchiangmai.vercel.app from `main` at `8f6fce7`, on demo data, with `NEXT_PUBLIC_API_URL` set but not read by any code yet. The deployed API accepts browser calls from both `https://ethchiangmai.vercel.app` and `http://localhost:3000`.
- **Next steps:** Testnet payment and testnet booking (plan 04-02), which need Piyush's two contracts and test ETH, then mainnet.
- **Blockers / notes:**
  - **Shreysh, you can use now:** the deployed mock backend above, or `pnpm --filter @ethcm/backend dev` (port 3001). The demo QR, demo seller and settings are in `backend/README.md`. Add `"@ethcm/api": "workspace:*"` and list it in `transpilePackages`.
    - Money is a decimal string everywhere, never a number.
    - A `txHash` of all zeros gives `TX_NOT_FOUND`, for failure screens. Booking status is always `none` on mock.
    - `rate.thbPerUsdc` and `receipt.rate` are the market rate before the 0.4% spread; label them that way.
    - Quote, booking and evidence can answer HTTP 429 with code `BUSY` (20, 10 and 10 requests per minute): show "try again in a minute".
    - After `QUOTE_EXPIRED` from settle, still offer a retry: the server can lag behind the chain.
  - **Piyush, this now blocks me:** `PromptPayTreasury` on Optimism Sepolia (chain 11155420), before `ProtectedBooking`.
    - Constructor: `usdc` `0x5fd84259d66Cd46123540766Be93DFE6D43130D7` (Circle testnet USDC), `quoteSigner` `0x0B0D130f8123856c1Bc69E4c8219F51AF74779Bf`, `operator` `0xf9492B2a471Fe73137e5a44431003Be47e3cA670`, `treasury` a team wallet that is neither of those two, `refundDelay` 60 on testnet (600 on mainnet), `processingTimeout` 600.
    - EIP-712 domain: name `PromptPayTreasury`, version `1`. Quote typehash: `0xcc092a1547664a90f5273989d6a21aa12cbe24408608465dd8ec1cad8ac9da33`.
    - `PaymentReceived` topic: `0x1b47d042c84e17d8397f97efaae739fe99ac1c00877e9c778fa41d5385f51bdc`. If yours differs, our event signatures do not match.
    - Selectors I call: `orders` `0x9c3f1e90`, `markProcessing` `0xf6bb1691`, `recordSettlement` `0x4407c2f6`. `orders()` returns (payer, tokenAmount, refundableAt, processingAt, status) and status is None 0, Paid 1, Processing 2, Settled 3, Refunded 4.
    - Send back: a pull request with `shared/contracts` (`@ethcm/contracts`: ABI, `addresses.json`, EIP-712 types), the address and the deploy tx.
    - Then `ProtectedBooking` on Arbitrum Sepolia: USDC `0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d`, court 8, 3 jurors, `extraData` from `abi.encode`. I call `dispute(bytes32,string)`, selector `0x84146b9d`.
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
    - Booking links made on the deployed mock before 16:37 answer 404.
    - The dispute route answers `NOT_ALLOWED` when the offer did not carry our `termsHash`.
    - The evidence `description` now holds the payer's claim and the terms, in Markdown.
  - **Piyush:** your `dispute()` need not submit evidence, our side does. I still need your yes on the `bookings` getter, the `BookingStatusChanged` event and the 3-word `extraData`.
  - **To agree, spec section 3:**
    1. There is no error code for a malformed request. I return the closest existing code with HTTP 400, and suggest adding `BAD_REQUEST`.
    2. `GET` on `/api/booking/:id/evidence` is new, so jurors can open the evidence link.
    3. Anyone who knows a booking id can fill its 20 evidence slots and block the payer's dispute through the API. A fix needs a payer signature. A dispute sent straight to the contract still works.
    4. Piyush and Shreysh, please say yes or no: a backend flag `BOOKING_MODE=mock|live`, default `CHAIN_MODE`, so booking can go live before Quick Pay. The spec changes after your yes, in its own pull request.

## Merge testing (mergedTest)

- **Last updated:**
- **Branches merged:**
- **Test results:**
- **Known issues:**
