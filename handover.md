# Handover

Edit only your own section, to avoid merge conflicts.

## Piyush

- **Last updated:**
- **Done:**
- **In progress:**
- **Next steps:**
- **Blockers / notes:**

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

- **Last updated:** 26 Dec, 15:09
- **Done:** Phases 1 and 2, merged to `mergedTest`. Every route of spec 3.3 works on the mock chain. The Redis store, rate limits, live Optimism client and `@ethcm/qr` are in; 410 backend tests pass. Types are in `@ethcm/api`.
- **In progress:** Plan 03-03. The mock backend is deployed at https://ethchiangmai-api.vercel.app but settle and order are unreliable there until the Redis settings are added to Vercel (the code is ready). Use a local backend until this line changes.
- **Next steps:** Add the Redis settings and redeploy, then the testnet payment (needs Piyush's contract), then mainnet.
- **Blockers / notes:**
  - **Shreysh, you can use now:** run the backend with `pnpm --filter @ethcm/backend dev` (port 3001). The demo QR, demo seller and settings are in `backend/README.md`. Add `"@ethcm/api": "workspace:*"` and list it in `transpilePackages`.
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
  - **To agree, spec section 3:**
    1. There is no error code for a malformed request. I return the closest existing code with HTTP 400, and suggest adding `BAD_REQUEST`.
    2. `GET` on `/api/booking/:id/evidence` is new, so jurors can open the evidence link.
    3. Anyone who knows a booking id can fill its 20 evidence slots and block the payer's dispute through the API. A fix needs a payer signature. A dispute sent straight to the contract still works.

## Merge testing (mergedTest)

- **Last updated:**
- **Branches merged:**
- **Test results:**
- **Known issues:**
