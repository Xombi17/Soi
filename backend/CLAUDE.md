# backend (Varad)

Next.js API-only app. Spec 3.3 and 4.2. All routes of 3.3 work on the mock chain: health, quote, settle, order, booking (status, terms, evidence, dispute). Bank rail adds `/api/bank/health`, `/api/bank/slip/verify` and `/api/order/:id/payout`; the seller agent adds `POST`/`GET /api/booking/:id/seller`; accounts add `/api/me` and `PUT /api/me/traveller-check`.

Current facts only. Replace stale lines. Under 60 lines.
## Run and test
From the repo root, `pnpm --filter @ethcm/backend <script>`:
- `dev`, `start`: port 3001. `build` before `start`.
- `typecheck`, `test` (vitest), `build`. Testnet payment with the user's keys and a live server: `scripts/pay-testnet.mjs` (README).
- `backend/scripts/smoke.sh` after `build`: every route on mock and the memory store, on its own server and free port. `smoke.sh URL` only sends requests to a running mock server that allows the demo QR and seller.
- Do not run `build` at the same time as `typecheck` or `dev`: it writes `.next`.
- Redis check, from `backend/`: `node --env-file=.env.local scripts/check-redis.mjs` (the user runs it; agents never read `.env.local`).

## Decisions
- Routes reach the chain only through `getChain()` (`lib/chain`). Interface in `types.ts`, mock in `mock.ts`, Optimism in `live.ts`, Arbitrum booking in `booking-live.ts`. Chain amounts are bigint; wire types come from `@ethcm/api`.
- Money on the wire is a decimal string, never a float.
- Fail with `ApiException(code, message)` and return `errorResponse(e)` (`lib/errors.ts`). Unknown errors are sent as a generic CHAIN_ERROR 500.
- Unknown errors and CHAIN_ERROR `ApiException`s are logged: name, message, stack and causes, URLs replaced by `[url]`. Put the underlying error in `cause`. Never log a raw error object.
- Quote typed data is `quoteTypedData` from `@ethcm/contracts`. `chain/treasury-abi.ts` and `chain/booking-abi.ts` stay typed by hand (a JSON import loses viem's types); tests hold them to the package ABIs. Dispute `extraData` is three words (court, 3 jurors, dispute kit 1), as the deployed ProtectedBooking encodes it. Spec 3.2 still shows two.
- QR parsing is `@ethcm/qr` (read `shared/qr/CLAUDE.md`), wrapped by `parseQr` in `lib/qr.ts`, which turns a refusal into BAD_QR. Never put the payload or proxy id in a message or log. `createQuote` trims the payload once, so parsing and `qrCommitment` read the same bytes.
- CORS is set in `next.config.ts` for `/api/:path*`. `FRONTEND_ORIGIN` is a comma-separated list (default `http://localhost:3000`): a listed Origin is sent back, any other gets no allow-origin header. It is read at build time; the deploy needs `https://ethchiangmai.vercel.app,http://localhost:3000`.
- Routes: wrap in `route()` and parse bodies with `readJson(req, zodSchema, code)` (`lib/http.ts`). There is no BAD_REQUEST code: quote answers BAD_QR, settle TX_NOT_FOUND, booking routes NOT_ALLOWED.
- `BOOKING_MODE=mock|live` (default `CHAIN_MODE`) switches booking alone. Live booking needs `BOOKING_ADDRESS`, `BOOKING_FROM_BLOCK` (deploy block), `ARBITRUM_RPC_URL`; `BOOKING_CHAIN_ID` defaults to 42161. Health describes Quick Pay only.
- State goes through `getStore()`, terms and evidence through `getBookingStore()` (`lib/store`): Upstash Redis when both `UPSTASH_REDIS_REST_*` are set, else memory (both modes `mock` only). Upstash database `ethchiangmai`, ap-southeast-1, eviction off.
- Redis keys start `<mode>:<chainId>:<treasury contract>:`, terms and evidence `<booking mode>:shared:`, so links outlive a contract redeploy. Values are JSON; the client has `automaticDeserialization: false`, keep it so.
- The Redis client retries, so a SET NX can succeed and still answer false: read back where that matters (settle lock, mock transitions).
- Accounts: Firebase project `soi-chiangmai` holds passwords; `lib/auth` checks ID tokens with `jose` (no service account key). Profiles and traveller checks are in `getAccountStore()` (`accounts:<project>:`), email not stored. `/api/me` always needs a token. `AUTH_REQUIRED=on` (default off; needs all three to agree) guards quote, booking and seller POSTs: verified email or `x-agent-key` = `AGENT_API_KEY`. Spec 3.3's `ERROR_CODES` are unchanged; account codes are `ACCOUNT_ERROR_CODES`. `APP_CHECK=on` (default off; needs `FIREBASE_PROJECT_NUMBER`, `FIREBASE_APP_IDS`) asks for `X-Firebase-AppCheck` before the login on quote, booking, seller POST and `/api/me*`; the agent key passes. Never on settle, reads, evidence or dispute. Token checks share `lib/auth/jwt.ts`.
- Rate limit (`lib/rate-limit.ts`), per address per minute: quote 20, preview 20, booking 10, evidence 10, bank 20, seller 20, me 60, settle 30, dispute 10, `read` 240 shared by the GETs of order, payout, booking, terms, evidence and seller answer (guarded routes also per account), then BUSY 429. Do not lower `read`: the app polls and a venue shares one address. Address is the first `x-forwarded-for`, hashed; none means one shared bucket. It is trusted: Vercel sets it, another host would not. Both health routes share one result per process for 10 s, in flight included (`lib/health.ts`); tests delete `globalThis.ethcmHealth`. No Redis limit on them. `next.config.ts` puts nosniff, a deny-all CSP and no-referrer on every `/api` answer.
- `VERCEL_ENV=production` with `CHAIN_MODE` unset throws.
- `ALLOWED_QR_OR_WALLETS`: comma-separated PromptPay proxy ids (as in tag 29) and 0x sellers. Empty disables signing. `POST /api/quote/preview` accepts any supported PromptPay QR for estimates only. It creates no order or signature.
- `thbPerUsdc` is the mid-market rate; the 40 bps spread is applied to `tokenAmount`, not to the rate.
- Settle (`lib/settle.ts`) takes status from the chain. It saves the verified payment hash and receipt fields before settlement writes. Live recovery and `payout:<orderId>` are SET NX with no expiry. `chain/live.ts` waits out stale RPC nodes and keeps its waits below `maxDuration` (120 s, below the 150 s lock).
- Booking terms are stored until 90 days after the complaint window. Status reads the contract's ruling and includes payout amounts only when the matching mined `Ruled` event is available.
- Evidence POST verifies a short-lived signature from the on-chain payer before using one of 20 slots. Identical text reuses the same hash, slot and URI. Public `GET .../evidence?e=<hash>` serves the claim and terms to jurors.
- The booking integration test exports a signed request and fixture booking when `SOI_EVIDENCE_FIXTURE_OUT` is set. See `README.md` for the command.
- Dispute: accepts only the exact evidence URI this server returned, and refuses an on-chain `termsHash` other than the stored terms'. It does not check on-chain status: the contract does. Jurors see only EvidenceModule events, so the payer's wallet then sends `submitEvidence` (README).
- Links use `PUBLIC_API_URL`, else the origin of `req.url`. Validate ids from the URL with `bytes32` before they go into a store key.
- Bank rail (`lib/bank`): `getBankRail()` is `simulated` (offline default) or, with `BANK_MODE=sandbox`, `BANK_PROVIDER=kbank|scb` (`BANK_PROVIDER` is ignored in simulated mode). Settle's payout calls `createPayout`; every provider keeps the `DEMO-` ref and answers "SIMULATED: no money was sent". Routes: `/api/bank/health` (503 when the token call fails), `/api/bank/slip/verify` (rate limit `bank`; `expectedThb` sets `amountMatches`), `/api/order/:id/payout` (reads `payout:` and optional processing/settlement tx hashes, 404 TX_NOT_FOUND when none). Shapes live in `lib/bank/types.ts`, not `@ethcm/api`.
- KBank adapter: `POST /v2/oauth/token` (Basic auth, token cached) and `POST /v1/verslip/kbank/verify`, using the public Try API pair from BANK-SANDBOX-BRIEF.md unless both consumer variables are supplied (`TESTREF001`/`014` returns 1.00 THB dummy data). SCB adapter: `POST /v1/oauth/token` and `GET /v1/payment/billpayment/transactions/{transRef}?sendingBank=`, needs `SCB_API_KEY`/`SCB_API_SECRET`. No merchant-transfer product is enabled, so payouts stay simulated. Slip transport failures are CHAIN_ERROR 502 and never include keys or tokens. Proof: `node backend/scripts/bank-sandbox-demo.mjs`.
- Seller agent (`lib/seller`, shapes in `types.ts` there): on only with `SELLER_AGENT_KEY` and live booking, else 403; any chain but 421614 refuses the key. `wallet.ts` can sign only `accept` and scrubs the key from errors. It refuses unless the terms rebuilt from the chain equal the stored ones and their hash. Price list in `rules.ts`: change it with the demo's items. One lock (`seller:lock`, 90 s, over the route's 60 s) for all sends, kept while a tx may be unmined. No live accept has been run.

## Mock chain
- The first `verifyPayment` for an order counts as its payment (no wallet). A repeat must match it.
- A zero tx hash (`0x00..00`) always gives TX_NOT_FOUND: use it to drive failure screens. One tx hash cannot pay two orders.
- State is in the `Store` given to `createMockChain({ store })`: `getStore` under `getChain()`, else private memory. Keys `mockchain:*`, 7 days (bookings 90).
- Order status is which keys exist (order record, `:processing`, `:settled`), each SET NX once. Do not add a stored status field: a lost second write would strand the order.
- Async `setBooking(id, booking)` exists on the mock type only, not on `ChainClient`; `getChain()` returns `ChainClient`.
- Contract addresses are fake (`0x11..11`, `0x22..22`), chain ids 10 and 42161. Over HTTP a mock booking always reads `none`: users send offer and accept from their wallets.
## Addresses and URLs
- Treasury on Optimism Sepolia (11155420): `0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0`, USDC `0x5fd84259d66Cd46123540766Be93DFE6D43130D7`, refundDelay 60 s, processingTimeout 600 s. No mainnet deploy. ProtectedBooking on Arbitrum Sepolia (421614): `0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e`, `BOOKING_FROM_BLOCK` 341183149, court 8. Local: http://localhost:3001. Deployed: https://ethchiangmai-api.vercel.app, KBank sandbox slip checks and simulated THB payouts, Quick Pay live on Optimism Sepolia, booking live on Arbitrum Sepolia (Vercel project `ethchiangmai-api`, sin1, GitHub not connected; steps in the backend STATE.md).

## Traps
- The deployed Quick Pay treasury enforces 5 USDC per payment in contract code. Raising the API quote limit requires a replacement treasury deployment and a coordinated cutover.
- `TREASURY_CHAIN_ID` unset means mainnet. Settings are read once per process: restart after a change. https://sepolia.optimism.io refuses `eth_getLogs` over more than 10,000 blocks.
- Live Quick Pay health checks the RPC chain, contract code, key holders, positive operator ETH balance and a read-only Redis probe. It returns 503 on failure and logs the reason. A positive balance does not guarantee enough ETH for the next transaction.
- Testnet payments have settled through a local live server (`DEMO-0001`) and the deployed API (`DEMO-0002`, `DEMO-0003`). Live booking works end to end on Arbitrum Sepolia: dispute 261 (court 8) ruled 1 and paid out.
- Without Redis, state (mock chain included) is per process: a restart loses it and Vercel instances do not share it. With no `QUOTE_SIGNER_KEY`, mock signs with a random key per process.
- Tests use `test/fake-upstash.ts` (no network). Route tests that POST often need their own `x-forwarded-for`.
- `next start` puts `localhost` in `req.url`, whatever host the client used. A client on another device needs `PUBLIC_API_URL` set, or its links will not open. Not checked on Vercel. `agentRules` and `experimental.agentUpgrade` are off in `next.config.ts`; with them on, `next dev` writes `backend/AGENTS.md`.
- Evidence submission requires wallet signing in the client. The testnet runner and agent CLI support it. Telegram links to the browser dispute form, whose signing integration is pending.
