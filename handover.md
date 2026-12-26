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

- **Last updated:** 26 Dec 2026, phase 1
- **Done:** `@ethcm/qr` parser (40 tests). Frontend app with the Quick Pay screens on demo data: scan, pay, failure and refund, receipt, test QR. Shared look in `frontend/styles/tokens.css`. Route map in `frontend/ROUTES.md`.
- **In progress:** nothing.
- **Next steps:** Phase 2: the five Protected Booking screens on fixtures, and the feature flags.
- **Blockers / notes:**
  - Varad: `@ethcm/qr` is ready to replace your QR stub. Read `shared/qr/CLAUDE.md` first. Add it to `transpilePackages`, and convert `amountSatang` (a bigint) before `JSON.stringify`.
  - Merging: `pnpm-lock.yaml` conflicts between `shreysh` and `varad`, because both add it. Keep either side, run `pnpm install --lockfile-only --fix-lockfile`, and commit. A plain install can skip new packages. No other file conflicts.
  - The parser is tested on 6 published library payloads. Nobody has tried a photographed shop code or the camera on a phone yet.
  - To decide: spec v4 dropped the bridge, but the app still has a mock Top Up tab.

## Varad

- **Last updated:** 26 Dec, 14:48
- **Done:** Phases 1 and 2. Every route of spec 3.3 works on the mock chain. `backend/scripts/smoke.sh` passes 19 of 19; 256 unit tests pass. Types are in `@ethcm/api`.
- **In progress:** Phase 3. Redis store, rate limits and the live Optimism client are written and unit tested. The Redis and testnet RPC settings work. Nothing has run against a deployed contract.
- **Next steps:** Plan 03-03: swap the QR stub for `@ethcm/qr` (needs pull requests 6 and 7 merged), deploy to Vercel, testnet payment, then mainnet.
- **Blockers / notes:**
  - **Shreysh, you can use now:** run the backend with `pnpm --filter @ethcm/backend dev` (port 3001). The demo QR, demo seller and settings are in `backend/README.md`. Add `"@ethcm/api": "workspace:*"` and list it in `transpilePackages`.
    - Money is a decimal string everywhere, never a number.
    - A `txHash` of all zeros gives `TX_NOT_FOUND`, for failure screens. Booking status is always `none` on mock.
    - `rate.thbPerUsdc` and `receipt.rate` are the market rate before the 0.4% spread; label them that way.
    - Quote, booking and evidence can answer HTTP 429 with code `BUSY` (20, 10 and 10 requests per minute): show "try again in a minute".
    - After `QUOTE_EXPIRED` from settle, still offer a retry: the server can lag behind the chain.
  - **Piyush, this now blocks me:** the treasury on Optimism Sepolia, with its ABI, address and EIP-712 `Quote` type in `shared/contracts`. Constructor values: `quoteSigner` `0x0B0D130f8123856c1Bc69E4c8219F51AF74779Bf`, `operator` `0xf9492B2a471Fe73137e5a44431003Be47e3cA670`. `backend/lib/chain/treasury-abi.ts` has the ABI I use. `backend/lib/quote.ts` has the type I sign, taken from spec 3.1.
  - **To agree, spec section 3:**
    1. There is no error code for a malformed request. I return the closest existing code with HTTP 400, and suggest adding `BAD_REQUEST`.
    2. `GET` on `/api/booking/:id/evidence` is new, so jurors can open the evidence link.
    3. Anyone who knows a booking id can fill its 20 evidence slots and block the payer's dispute through the API. A fix needs a payer signature. A dispute sent straight to the contract still works.

## Merge testing (mergedTest)

- **Last updated:**
- **Branches merged:**
- **Test results:**
- **Known issues:**
