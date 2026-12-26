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

- **Last updated:** 26 Dec, 14:22
- **Done:** Phase 1. `@ethcm/api` has every request and response type of spec 3.3. The backend runs on port 3001 with a mock chain; `GET /api/health` returns the mode. 58 tests pass.
  Phase 2, first half: `POST /api/quote`, `POST /api/settle` and `GET /api/order/:id` work on the mock chain. 191 tests pass.
- **In progress:** Phase 2, second half: booking routes and `smoke.sh`.
- **Next steps:** Finish plan 02-02, then phase 3 (real Optimism client, Redis, Vercel).
- **Blockers / notes:**
  - **Shreysh, you can use now:** add `"@ethcm/api": "workspace:*"` and list it in `transpilePackages`. Money is a decimal string everywhere, never a number. In mock mode a `txHash` of all zeros gives `TX_NOT_FOUND`, for failure screens. `rate.thbPerUsdc` will be the market rate before the 0.4% spread; label it that way. `receipt.rate` is the same rate, so `thb / usdc` is 0.4% off it.
  - **Shreysh, needed from you:** `shared/qr`. Until it is merged I use a stub, `parseQr` in `backend/lib/qr.ts`.
  - **Piyush, needed from you for phase 3:** the treasury ABI, address and EIP-712 `Quote` type in `shared/contracts`.
  - **To agree, spec section 3:** (1) there is no error code for a malformed request; I will return the closest existing code with HTTP 400, and suggest adding `BAD_REQUEST`. (2) Phase 2 adds a `GET` on `/api/booking/:id/evidence` so jurors can open the evidence link.

## Merge testing (mergedTest)

- **Last updated:**
- **Branches merged:**
- **Test results:**
- **Known issues:**
