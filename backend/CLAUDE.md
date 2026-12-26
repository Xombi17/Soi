# backend (Varad)

Next.js API-only app. Spec 3.3 and 4.2. All routes of 3.3 work on the mock chain: health, quote, settle, order, booking (status, terms, evidence, dispute).

Current facts only. Replace stale lines. Under 60 lines.

## Run and test
From the repo root, `pnpm --filter @ethcm/backend <script>`:
- `dev`, `start`: port 3001. `build` before `start`.
- `typecheck`, `test` (vitest), `build`.
- `backend/scripts/smoke.sh` after `build`: every route on mock, on its own server and free port. `smoke.sh URL` only sends requests to a running mock server that allows the demo QR and seller.
- Do not run `build` at the same time as `typecheck` or `dev`: it writes `.next`.

## Decisions
- Routes reach the chain only through `getChain()` (`lib/chain`). Interface in `types.ts`, mock in `mock.ts`. Chain amounts are bigint; wire types come from `@ethcm/api`.
- Money on the wire is a decimal string, never a float.
- Fail with `ApiException(code, message)` and return `errorResponse(e)` (`lib/errors.ts`). Unknown errors are logged and sent as a generic CHAIN_ERROR 500.
- QR parsing is a STUB in `lib/qr.ts` (`parseQr`). Swap in `@ethcm/qr` there when Shreysh's parser is merged.
- CORS is set in `next.config.ts` for `/api/:path*`.
- Routes: wrap in `route()` and parse bodies with `readJson(req, zodSchema, code)` (`lib/http.ts`). There is no BAD_REQUEST code: quote answers BAD_QR, settle TX_NOT_FOUND, booking routes NOT_ALLOWED.
- State goes through `getStore()` (`lib/store`). It is in memory until Redis arrives (phase 3).
- `ALLOWED_QR_OR_WALLETS`: comma-separated PromptPay proxy ids (as in tag 29) and 0x sellers. Empty allows nothing.
- `thbPerUsdc` is the mid-market rate; the 40 bps spread is applied to `tokenAmount`, not to the rate.
- Settle (`lib/settle.ts`) takes status from the chain, never the store. `payout:<orderId>` is SET NX with no expiry: keep it so.
- Booking (`lib/booking.ts`): terms are written once and served as stored; `termsHash` covers those bytes. Kept until 90 days after the complaint window.
- Evidence: 20 per booking, one SET NX slot each, so parallel requests cannot pass the limit. Text is keyed by its hash and never overwritten. `GET .../evidence?e=<hash>` (not in spec 3.3) serves it to jurors.
- Dispute: accepts only the exact evidence URI this server returned. It does not check on-chain status: the contract does.
- Links use `PUBLIC_API_URL`, else the origin of `req.url`.
- Validate ids from the URL with `bytes32` before they go into a store key.
- Imports use `@/*`; the alias is declared in both `tsconfig.json` and `vitest.config.ts`.

## Mock chain
- The first `verifyPayment` for an order counts as its payment (no wallet). A repeat must match it.
- A zero tx hash (`0x00..00`) always gives TX_NOT_FOUND: use it to drive failure screens.
- One tx hash cannot pay two orders.
- `setBooking(id, booking)` exists on the mock type only, not on `ChainClient`; `getChain()` returns `ChainClient`.
- Contract addresses are fake (`0x11..11`, `0x22..22`). Chain ids 10 and 42161.
- Over HTTP a booking always reads `none`: users send offer and accept from their wallets.

## Addresses and URLs
Local: http://localhost:3001. Not deployed.
Demo QR (proxy id `0066000000000`) and demo seller `0x000000000000000000000000000000000000dEaD`: see README.md.

## Traps
- `CHAIN_MODE=live` is not implemented: `getChain()` throws and health answers 503.
- Mock state lives in one process. A restart loses it, and on Vercel it is not shared between instances until Redis arrives.
- With no `QUOTE_SIGNER_KEY`, mock signs with a random key per process.
- Phase 3: `errorResponse` logs unknown errors whole, and RPC errors can carry the RPC URL. Sanitize before going live.
- `next start` puts `localhost` in `req.url`, whatever host the client used. A client on another device needs `PUBLIC_API_URL` set, or its links will not open. Not checked on Vercel.
- Anyone who knows a booking id (public on chain) can post evidence and use up its 20 places. There is no auth.
- `FRONTEND_ORIGIN` is read at build time. Changing it needs a rebuild.
- `agentRules` and `experimental.agentUpgrade` are off in `next.config.ts`; with them on, `next dev` writes `backend/AGENTS.md`.
