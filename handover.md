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

- **Last updated:** 26 Dec, 14:15
- **Done:** Phase 1. `@ethcm/api` has every request and response type of spec 3.3. The backend runs on port 3001 with a mock chain; `GET /api/health` returns the mode. 58 tests pass.
- **In progress:** Phase 2 (all routes on the mock chain) is planned, not built.
- **Next steps:** Execute plans 02-01 (quote, settle, order) and 02-02 (booking, `smoke.sh`).
- **Blockers / notes:**
  - **Shreysh, you can use now:** add `"@ethcm/api": "workspace:*"` and list it in `transpilePackages`. Money is a decimal string everywhere, never a number. In mock mode a `txHash` of all zeros gives `TX_NOT_FOUND`, for failure screens. `rate.thbPerUsdc` will be the market rate before the 0.4% spread; label it that way.
  - **Shreysh, needed from you:** `shared/qr`. Until it is merged I use a stub, `parseQr` in `backend/lib/qr.ts`.
  - **Piyush, needed from you for phase 3:** the treasury ABI, address and EIP-712 `Quote` type in `shared/contracts`.
  - **To agree, spec section 3:** (1) there is no error code for a malformed request; I will return the closest existing code with HTTP 400, and suggest adding `BAD_REQUEST`. (2) Phase 2 adds a `GET` on `/api/booking/:id/evidence` so jurors can open the evidence link.

## Merge testing (mergedTest)

- **Last updated:**
- **Branches merged:**
- **Test results:**
- **Known issues:**
