# backend (Varad)

Next.js API-only app. Spec 3.3 and 4.2. Routes so far: health, quote, settle, order. Booking routes are not built.

Current facts only. Replace stale lines. Under 60 lines.

## Run and test
From the repo root, `pnpm --filter @ethcm/backend <script>`:
- `dev`, `start`: port 3001. `build` before `start`.
- `typecheck`, `test` (vitest), `build`.
- Do not run `build` at the same time as `typecheck` or `dev`: it writes `.next`.

## Decisions
- Routes reach the chain only through `getChain()` (`lib/chain`). Interface in `types.ts`, mock in `mock.ts`. Chain amounts are bigint; wire types come from `@ethcm/api`.
- Money on the wire is a decimal string, never a float.
- Fail with `ApiException(code, message)` and return `errorResponse(e)` (`lib/errors.ts`). Unknown errors are logged and sent as a generic CHAIN_ERROR 500.
- QR parsing is a STUB in `lib/qr.ts` (`parseQr`). Swap in `@ethcm/qr` there when Shreysh's parser is merged.
- CORS is set in `next.config.ts` for `/api/:path*`.
- Routes: wrap in `route()` and parse bodies with `readJson(req, zodSchema, code)` (`lib/http.ts`). There is no BAD_REQUEST code: quote answers BAD_QR, settle TX_NOT_FOUND, booking routes NOT_ALLOWED.
- State goes through `getStore()` (`lib/store`). It is in memory until Redis arrives.
- `ALLOWED_QR_OR_WALLETS`: comma-separated PromptPay proxy ids (as in tag 29) and 0x sellers. Empty allows nothing.
- `thbPerUsdc` is the mid-market rate; the 40 bps spread is applied to `tokenAmount`, not to the rate.
- Settle (`lib/settle.ts`) takes status from the chain, never the store. `payout:<orderId>` is SET NX with no expiry: keep it so.
- Imports use `@/*`; the alias is declared in both `tsconfig.json` and `vitest.config.ts`.

## Mock chain
- The first `verifyPayment` for an order counts as its payment (no wallet). A repeat must match it.
- A zero tx hash (`0x00..00`) always gives TX_NOT_FOUND: use it to drive failure screens.
- One tx hash cannot pay two orders.
- `setBooking(id, booking)` exists on the mock type only, not on `ChainClient`; `getChain()` returns `ChainClient`.
- Contract addresses are fake (`0x11..11`, `0x22..22`). Chain ids 10 and 42161.

## Addresses and URLs
Local: http://localhost:3001. Not deployed.

## Traps
- `CHAIN_MODE=live` is not implemented: `getChain()` throws and health answers 503.
- Mock state lives in one process. A restart loses it, and on Vercel it is not shared between instances until Redis arrives.
- With no `QUOTE_SIGNER_KEY`, mock signs with a random key per process.
- Phase 3: `errorResponse` logs unknown errors whole, and RPC errors can carry the RPC URL. Sanitize before going live.
- `FRONTEND_ORIGIN` is read at build time. Changing it needs a rebuild.
- `agentRules` and `experimental.agentUpgrade` are off in `next.config.ts`; with them on, `next dev` writes `backend/AGENTS.md`.
