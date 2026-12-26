# Handover

Edit only your own section, to avoid merge conflicts.

## Piyush

- **Last updated:**
- **Done:**
- **In progress:**
- **Next steps:**
- **Blockers / notes:**

## Shreysh

- **Last updated:**
- **Done:**
- **In progress:**
- **Next steps:**
- **Blockers / notes:**

## Varad

- **Last updated:** 26 Dec, 14:32
- **Done:** Phases 1 and 2. Every route of spec 3.3 works on the mock chain. `backend/scripts/smoke.sh` passes 19 of 19; 256 unit tests pass. Types are in `@ethcm/api`.
- **In progress:** Phase 3. The Upstash database exists; the Redis store and the live Optimism client are being built.
- **Next steps:** Phase 3: swap the QR stub for `@ethcm/qr`, real Optimism client, Redis, deploy to Vercel.
- **Blockers / notes:**
  - **Shreysh, you can use now:** run the backend with `pnpm --filter @ethcm/backend dev` (port 3001). The demo QR, demo seller and settings are in `backend/README.md`. Add `"@ethcm/api": "workspace:*"` and list it in `transpilePackages`.
    - Money is a decimal string everywhere, never a number.
    - A `txHash` of all zeros gives `TX_NOT_FOUND`, for failure screens. Booking status is always `none` on mock.
    - `rate.thbPerUsdc` and `receipt.rate` are the market rate before the 0.4% spread; label them that way.
    - After `QUOTE_EXPIRED` from settle, still offer a retry: the server can lag behind the chain.
  - **Piyush, needed for phase 3:** the treasury ABI, address and EIP-712 `Quote` type in `shared/contracts`. `backend/lib/quote.ts` has the type I sign, taken from spec 3.1.
  - **To agree, spec section 3:**
    1. There is no error code for a malformed request. I return the closest existing code with HTTP 400, and suggest adding `BAD_REQUEST`.
    2. `GET` on `/api/booking/:id/evidence` is new, so jurors can open the evidence link.
    3. Anyone who knows a booking id can fill its 20 evidence slots and block the payer's dispute through the API. A fix needs a payer signature. A dispute sent straight to the contract still works.

## Merge testing (mergedTest)

- **Last updated:**
- **Branches merged:**
- **Test results:**
- **Known issues:**
