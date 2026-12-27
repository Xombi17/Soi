# backend

API-only Next.js app for section 3.3 of the spec. By default every route runs on a mock chain: no wallet, contract or funds. `CHAIN_MODE=live` uses the Quick Pay contract on Optimism ([Testnet payment](#testnet-payment)), and `BOOKING_MODE=live` the booking contract on Arbitrum ([Live booking](#live-booking)). One payment has settled through it on Optimism Sepolia (testnet, simulated payout). The booking contract is deployed on Arbitrum Sepolia only. State, the mock chain's orders included, is in Upstash Redis when it is configured, else in memory, where a restart loses it and instances do not share it. Either live mode needs Redis.

## Run

From the repo root:

```bash
pnpm install
pnpm --filter @ethcm/backend dev        # http://localhost:3001
pnpm --filter @ethcm/backend typecheck
pnpm --filter @ethcm/backend test
pnpm --filter @ethcm/backend build
pnpm --filter @ethcm/backend start      # serves the build on port 3001
backend/scripts/smoke.sh                # after build: checks every route on its own server
backend/scripts/smoke.sh http://localhost:3001   # or a running mock server that allows the demo values
cd backend && node --env-file=.env.local scripts/check-redis.mjs   # checks Redis: ok or FAIL
```

## Routes

| Route | Note |
| --- | --- |
| `GET /api/me` | The signed-in person's profile, made on the first call. `PATCH` takes `{name}`, `DELETE` removes the profile and check. [Accounts](#accounts). |
| `PUT /api/me/traveller-check` | `{outcome}`: `approved`, `pending`, `expired` or `mismatch`. Reported by the phone, so it proves nothing. |
| `POST /api/me/wallets/challenge` | `{address}`. Returns a 10-minute `personal_sign` message bound to the caller's uid, wallet and `PUBLIC_API_URL` origin. No transaction or gas. Login required. |
| `GET/POST/DELETE /api/me/wallets` | Lists linked wallets; `POST {nonce, signature}` verifies the challenge and links the wallet (one account per wallet, max 10); `DELETE {address}` unlinks. Login required; `Cache-Control: no-store`. |
| `GET /api/activity?limit=<1-50>&cursor=<opaque>` | Login required. Merged Quick Pay, booking metadata and bridge rows for the uid and its linked wallets, newest first, paginated. Never returns the uid. `Cache-Control: no-store`. |
| `POST /api/activity/sync` | Login required. `{orderIds?, bookings?: [{id, createdAt?}]}` backfills indexes from local records only when the order's payer is a linked wallet (or the snapshot is owned by this uid) and the booking's on-chain payer is linked. |
| `GET /api/activity/export` | Login required. CSV of every indexed row for the account's linked wallets (up to 500); spreadsheet-formula-safe cells; `Cache-Control: no-store`. |
| `GET /api/health` | In live mode, 503 unless the RPC is on the chain, the address has code and both keys are the ones the contract names. The log says which failed. |
| `POST /api/quote/preview` | Send `{qrPayload, thbAmount?}` without a wallet to estimate any valid tag 29 THB transfer. Returns `thbSatang`, `tokenAmount` and included `feeMicro` as decimal strings, plus `rate` and `eligible`. Both tokenAmount fields use micro-units. Eligibility requires an approved recipient and at most 5 tUSD. No order or signature is created. |
| `POST /api/quote` | `rate.thbPerUsdc` is the mid-market rate; the 40 bps spread is in `tokenAmount`. |
| `GET /api/bridge/quote?ethWei=<wei>` | tUSD swap quote: reads `tusdPerEth()` from `EthToTusdSwap` on OP Sepolia and returns `chainId`, `ethWei`, `tusdOut`, `tusdPerEth`, `tusdDecimals: 6`, `swap` and `tusd`. `ethWei` is a positive decimal string up to the 0.01 ETH demo cap; an amount whose tUSD output rounds to zero returns `NOT_ALLOWED` 400. Rate cached 30 s; failures return `CHAIN_ERROR`. Limit 30/min. Requires the demo customer gate when `AUTH_REQUIRED=on`. |
| `GET /api/bridge/eth-quote?ethWei=<wei>&payer=<0x…>` | Direct bridge quote: requests a fresh signed Wormhole Executor quote for Ethereum Sepolia (10002) → OP Sepolia (10005), reads the source core `messageFee()`, stores the issued quote for 24 h (the key for `convert`) and returns the signed quote, relayer addresses, execution fee, message fee, total value in wei and the payout `recipient` (the address derived from `OPERATOR_KEY`; a missing/invalid key fails closed with `CHAIN_ERROR`, no fallback address). Enforces the 0.01 ETH per-tx cap and (when `payer` is given) the daily wallet/account/global caps and demo block list; paused during `BRIDGE_PAYOUTS_PAUSED=on`. Same `bridge` 30/min limit; upstream failures return `CHAIN_ERROR`. Requires the demo customer gate when `AUTH_REQUIRED=on`. |
| `POST /api/bridge/convert` | Body `{txHash}`. Verifies the Ethereum Sepolia transaction called `wrapAndTransferEthWithRelay`, sent ETH to our current payout wallet (`OPERATOR_KEY` address), and matches a **stored issued quote** field-for-field (relayer, target chain/recipient, amount, execution fee, total value, signed quote, relay instructions, sender refund address, zero fee tuple, nonce 0). Enforces the 0.01 ETH per-tx cap, demo block list and daily wallet/account/global caps (0.02 / 0.02 / 0.05 ETH), then idempotently credits tUSD (6 decimals) to the source wallet on OP Sepolia. The operator key swaps ETH via `EthToTusdSwap` and transfers tUSD; each transaction is signed locally and its hash/raw bytes are persisted **before broadcast**, so retries rebroadcast the same tx instead of signing a second one. If the operator balance is below `amount + 0.0003 ETH`, returns 200 `{status:"pending", reason:"waiting_for_eth"}`; polling the same hash is safe. A paid response includes `tusdOut` and `payoutTxHash`. Paused by `BRIDGE_PAYOUTS_PAUSED=on`. Limit `bridge` 30/min. Requires the demo customer gate when `AUTH_REQUIRED=on`. |
| `GET /api/bridge/history?address=<0x…>` | Recent bridge requests for one wallet (newest first, up to 50 indexed and 20 returned): `sourceTx`, `sender`, `ethWei`, `status`, `tusdOut`, `swapTxHash`, `payoutTxHash`, timestamps. Never includes the account uid. `Cache-Control: no-store`; shares the `read` limit. Used by `/activity`. |
| `GET /api/cron/bridge` | Background worker endpoint for a scheduler: requires `Authorization: Bearer $CRON_SECRET` (404 while `CRON_SECRET` is unset; 403 wrong). Processes up to two pending `bridge:request:*` records per call through the same idempotent payout path and returns `{checked, paid, pending, errors}`. Works without a browser or login (secret only). |
| `GET /api/admin/audit?limit=<n>` | Admin-only demo audit trail (last 500 quote/booking/bridge/payout and blocked events). Header `x-audit-key` must equal `AUDIT_ADMIN_KEY`; route returns 404 while the env var is unset. Limit 1–200, `Cache-Control: no-store`, `admin` limit 20/min. |
| `POST /api/settle`, `GET /api/order/:id` | The payout is simulated. |
| `GET /api/order/:id/payout` | The stored ref and transRefHash plus current rail settings and simulation metadata including `provider`, `mode`, `ref`, `simulated`, `message`. Always `SIMULATED: no money was sent`. |
| `GET /api/bank/health` | Bank rail health. In sandbox mode it asks the provider for an OAuth token. 503 when it fails or credentials are missing. |
| `POST /api/bank/slip/verify` | `{transRef, sendingBank, expectedThb?}`. KBank or SCB sandbox slip verification (or the local simulator); checks the amount when `expectedThb` is given. Never moves money. |
| `POST /api/booking`, `GET /api/booking/:id` | Status is always `none` on mock booking. |
| `GET /api/booking/:id/terms` | The exact bytes `termsHash` covers. |
| `POST /api/booking/:id/evidence` | Requires the booking payer's signature. Up to 20 distinct submissions per booking. Stored encrypted at rest (`DATA_ENCRYPTION_KEY`); `GET` (no-store, open capability URL for jurors) serves `{name, description}` with the claim quoted line by line and the stored terms. Evidence becomes public when its URI is used on chain — demo data only. |
| `POST /api/booking/:id/dispute` | Returns an unsigned tx for the payer's wallet. On live booking it answers `NOT_ALLOWED` unless the offer carried the stored terms' `termsHash`. |
| `POST /api/booking/:id/seller`, `GET` | Asks the [seller agent](#seller-agent) to answer a booking; `GET` returns its last answer. |

Spec 3.3 has no error code for a malformed body: quote answers `BAD_QR`, settle `TX_NOT_FOUND`, booking routes `NOT_ALLOWED`, all with HTTP 400. Limits per client address per minute: quote 20, preview 20, booking 10, evidence 10, bank 20, seller 20, `/api/me` 60, settle 30, bridge 30, dispute 10, admin audit 20, activity 60, activity export 10. The reads of an order, payout, bridge history, booking, terms, evidence and seller answer share one limit of 240. Guarded routes also count per account. Over that: `BUSY` with HTTP 429. The health routes have no limit: one result is shared for 10 s by every caller of a process, failures included. Every `/api` answer carries `nosniff`, `Referrer-Policy: no-referrer` and a CSP that loads and frames nothing.

## Accounts

Firebase holds emails and passwords; this API never sees a password and has no login route. The client signs in with the Firebase SDK and sends `Authorization: Bearer <ID token>`. The token is checked against Google's published keys, so no service account key exists. Profiles are stored under `accounts:<project id>:`; the email is read from the token and not stored. Types and error codes (`UNAUTHENTICATED` 401, `EMAIL_NOT_VERIFIED` 403, `INVALID_ACCOUNT` 400) are in `@ethcm/api`. `BUSY` 503 means Google's keys could not be fetched: try again, stay signed in. A disabled account or a logout is noticed only when its token runs out, within an hour.

`/api/me` always needs a token and `FIREBASE_PROJECT_ID`, verified email or not. `AUTH_REQUIRED=on` guards `POST /api/quote`, `/api/booking`, `/api/booking/:id/seller`, the bridge quote/eth-quote/convert routes and the value-creation routes' demo traveller check: a verified email, or `x-agent-key` equal to `AGENT_API_KEY`. (`GET /api/bridge/history` is a public no-store read like the order/booking reads; `/api/cron/bridge` uses its own Bearer secret.) The quote, booking and bridge routes also require the stored demo traveller-check outcome `approved` (403 `NOT_ALLOWED` "Complete the demo traveller check first") through `requireApprovedCustomer` (`lib/compliance.ts`). Settlement, order status, receipts and refunds stay open so a started payment can finish or refund. `AUTH_REQUIRED` defaults to off locally/mock and previews; in production (`VERCEL_ENV=production`) an unset value means **on**, so a production deploy that lost the setting cannot silently serve these routes without a login. An explicit `off` still disables the login gate (use only for a demo). `pay-testnet.mjs`, `booking-testnet.mjs` and the agent send the key when `AGENT_API_KEY` is set in their shell or env file. The Telegram bot only reads open routes and needs no key.

For Google sign-in, send the Firebase ID token returned by the Firebase SDK. The API expects the Firebase issuer and project audience and rejects a direct Google OAuth ID token. `DELETE /api/me` deletes the caller's stored profile, traveller check, wallet links and uid history indexes (public address indexes remain). The client then deletes the Firebase user and ends the session. A later `GET /api/me` with a still-valid token can create a fresh profile. Wallet links are also stored in the account store (`account:wallets:<uid>`, reverse owner key per address); `/api/activity` reads both uid and linked-wallet indexes, so one account sees its Quick Pay payments, Protected Bookings and Bridge & Convert rows across devices. Old local records are backfilled by `/api/activity/sync` after login/linking; server receipts and booking metadata never include the uid. Stored profile names and traveller-check outcomes are encrypted at rest (`nameEnc` / `outcomeEnc`); legacy plaintext records are still read. Sensitive GET responses (booking evidence/terms/status/seller answer, order status/payout, `/api/me`, admin audit) set `Cache-Control: no-store`. See `docs/PRIVACY-SECURITY.md` for retention and public-by-design data.

Local account coverage uses signed Firebase-shaped tokens and a fake Upstash endpoint with the production Redis adapter. The smoke script checks account preflights on the built API for the configured local origin and verifies that a lookalike origin gets no access header.

### App Check

A login says who is calling, not from which app. With `APP_CHECK=on`, `POST /api/quote`, `/api/booking`, `/api/booking/:id/seller`, the bridge quote/eth-quote/convert routes, `/api/me` (traveller check, wallet linking included) and `/api/activity` (sync/export included) also ask for a Firebase App Check token in `X-Firebase-AppCheck`, checked before the login, or a correct `x-agent-key`. A missing or bad one is `APP_NOT_VERIFIED` 403; `BUSY` 503 means Google's keys could not be fetched. Settle, the reads, evidence and dispute never ask for it, so a payment that has started can always be finished. The switch is independent of `AUTH_REQUIRED` and stays off until the frontend sends the token.

## After a lost connection

Call `POST /api/settle` again with the original `orderId` and `txHash`. The server checks the on-chain status and resumes the same order. In live mode it saves the verified payment in Redis before making settlement transactions. Subsequent requests can use that record after the seven-day quote expires. First submissions and older orders without a recovery record still depend on the original quote.

- `settled` (with the receipt) and `refunded` are final.
- `paid` or `processing` can mean that another request, or a server that stopped half way, holds the order's lock. The lock ends within 150 s: call again.
- On `CHAIN_ERROR` or `TX_NOT_FOUND`, check the original order and hash before retrying. A temporary RPC failure can make a valid payment unavailable. `QUOTE_EXPIRED` means the submission was outside the grace period and the contract showed no payment.
- In live mode one call waits out RPC nodes that are behind and can take close to 120 s at worst: do not time the request out sooner.

`GET /api/order/:id` reads the current status and any available receipt. A client must retry `POST /api/settle` to advance an interrupted order.

## Bridge worker

Pending bridge requests are also listed under `bridge:pending`. `GET /api/cron/bridge` processes up to two of them per call without a browser or login (secret via `Authorization: Bearer $CRON_SECRET`). Browser polling of `/api/bridge/convert` remains in place, so the worker is optional but closes the gap when a user leaves the page. Schedule it from any cron, for example:

```bash
curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://ethchiangmai-api.vercel.app/api/cron/bridge
```

`backend/vercel.json` declares a daily Vercel Cron for `/api/cron/bridge` (the Hobby-plan-safe frequency; raise it if the project's plan allows more frequent runs). When `CRON_SECRET` is set in the Vercel backend project, Vercel sends `Authorization: Bearer $CRON_SECRET` with each cron request automatically. Any other scheduler can call the endpoint with the same header. Browser polling stays as the primary fast path. Each swap/transfer is signed locally and its hash/raw bytes are saved before broadcast, so retries rebroadcast the same transaction. The issued quote record (`bridge:quote:<hash>`, 24 h TTL) binds the source transaction's calldata; a conversion that does not match an issued quote is refused.

## Demo QR and seller

Both are fake. The QR names proxy id `0066000000000` and has no amount, so send `thbAmount`.

```
ALLOWED_QR_OR_WALLETS=0066000000000,0x000000000000000000000000000000000000dEaD
QR payload: 00020101021129370016A000000677010111011300660000000005802TH530376463048956
```

## Settings

Put real values in `backend/.env.local` (ignored by git). `.env.example` lists every name; this much is read so far:

| Name | Default | Note |
| --- | --- | --- |
| `CHAIN_MODE` | `mock` | `mock` or `live`. Must be set in a Vercel production deployment. |
| `ALLOWED_QR_OR_WALLETS` | empty | PromptPay proxy ids and 0x sellers, comma separated. An empty list blocks signed quotes and leaves previews available. |
| `QUOTE_SIGNER_KEY` | random in mock | Signs quotes. Required in `live`. |
| `OPERATOR_KEY`, `OPTIMISM_RPC_URL`, `TREASURY_ADDRESS` | empty | Required in `live`. `TREASURY_ADDRESS` is the tUSD `PromptPayTreasury` on OP Sepolia (`0x023cb527983155E6cC88E36063FDFEef32Ced9e3`); the old USDC treasury is `0x2060…5E0`. The operator key must differ from the signer key. Bridge payouts also use `OPERATOR_KEY`; its address is the bridge recipient (no fallback; missing/invalid fails bridge quotes with `CHAIN_ERROR`), so bridged ETH refills the payout float. |
| `TREASURY_CHAIN_ID` | `10` | Mainnet. `11155420` is Optimism Sepolia. |
| `BRIDGE_RPC_URL` | `https://sepolia.optimism.io` | Optional OP Sepolia RPC for bridge quotes, rate reads, tUSD payout and `POST /api/bridge/convert`. |
| `ETHEREUM_SEPOLIA_RPC_URL` | `https://ethereum-sepolia-rpc.publicnode.com` | Optional Ethereum Sepolia RPC for `GET /api/bridge/eth-quote` (`messageFee()`) and verifying source transactions in `POST /api/bridge/convert`. |
| `BOOKING_MODE` | `CHAIN_MODE` | `mock` or `live`, for booking alone. If Quick Pay goes live first, set `mock`, or the booking routes answer `CHAIN_ERROR`. |
| `BOOKING_CHAIN_ID` | `42161` | Live booking. `421614` is Arbitrum Sepolia. |
| `BOOKING_ADDRESS`, `ARBITRUM_RPC_URL` | empty | Required for live booking. |
| `BOOKING_FROM_BLOCK` | empty | Required for live booking: the contract's deploy block. The public RPCs refuse a log range over 10,000,000 blocks (about 33 days). |
| `SELLER_AGENT_KEY` | empty | Switches the [seller agent](#seller-agent) on. Unset it and redeploy to switch it off. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | empty | Both: state is in Redis. Neither: memory, only when both modes are `mock`. One alone is an error. |
| `DATA_ENCRYPTION_KEY` | empty | 32 bytes as base64 or 64 hex chars. Required when `CHAIN_MODE=live`, `BOOKING_MODE=live`, or `VERCEL_ENV=production`. Encrypts account names, traveller-check outcomes, booking terms and evidence at rest (AES-256-GCM); legacy plaintext records remain readable. Local mock uses a non-secret dev key. Keep/back up the key; changing it makes old ciphertext unreadable. |
| `PUBLIC_API_URL` | origin of `req.url` (non-production only) | Base of `termsUri` and `evidenceUri`; must be an https URL (localhost http allowed for local dev). **Required in production** — without it, creating bookings/evidence fails instead of trusting the request `Host` header. `next start` puts `localhost` in `req.url`, so set it whenever clients use another address. |
| `FRONTEND_ORIGIN` | `http://localhost:3000` | Origins CORS allows, comma separated, each written as a browser sends it (`https://host`). Anything else fails the build. For the deployed API: `https://ethchiangmai.vercel.app,http://localhost:3000`. Read at build time, so set it where the build runs. |
| `FIREBASE_PROJECT_ID` | empty | Needed by `/api/me`, and by the guarded routes when the switch is on. `soi-chiangmai`. |
| `AUTH_REQUIRED` | off (on in production) | `on` or `off`; anything else is an error. Unset/empty means off locally and previews, **on** when `VERCEL_ENV=production`; explicit `off` disables the gate everywhere (demo only). `on` applies login, verified email and the approved demo traveller check to guarded routes. See [Accounts](#accounts). |
| `AGENT_API_KEY` | empty | At least 32 characters. Lets scripts and the agent call guarded routes. |
| `BLOCKED_ADDRESSES` | empty | Comma-separated 0x addresses for the **simulated demo block list** (not real sanctions screening). Blocks quote, booking and bridge points with `NOT_ALLOWED` 403. |
| `BRIDGE_PAYOUTS_PAUSED` | off | `on` / `1` / `true` pauses new bridge quotes (`eth-quote`) and conversions (`convert`) with 403. |
| `AUDIT_ADMIN_KEY` | empty | Long random key for `GET /api/admin/audit` via `x-audit-key`; unset hides the route (404). Route is rate-limited (`admin` 20/min). |
| `CRON_SECRET` | empty | Long random key for `GET /api/cron/bridge`, sent as `Authorization: Bearer <CRON_SECRET>` by a scheduler; unset hides the route (404). `backend/vercel.json` schedules a daily Vercel Cron, which sends this header automatically when the key is set in Vercel. Without a scheduler, pending bridge payouts still run when a browser polls `/api/bridge/convert`. |
| `APP_CHECK` | off | `on` or `off`; anything else is an error. See [App Check](#app-check). |
| `FIREBASE_PROJECT_NUMBER`, `FIREBASE_APP_IDS` | empty | Needed with `APP_CHECK=on`: the project's number and the comma separated ids of the apps allowed to call. |
| `BANK_MODE` | `simulated` | `simulated` (local, offline) or `sandbox`. Every payout keeps the `DEMO-` ref and moves no money. |
| `BANK_PROVIDER` | `simulated` | With `BANK_MODE=sandbox`: `simulated`, `kbank` or `scb`. Ignored in simulated mode. |
| `KBANK_BASE_URL`, `KBANK_CONSUMER_KEY`, `KBANK_CONSUMER_SECRET` | sandbox URL, credentials empty | KBank OpenAPI sandbox: OAuth2 client credentials and `/v1/verslip/kbank/verify`. Both consumer values are required for KBank sandbox mode; there is no built-in fallback. |
| `SCB_BASE_URL`, `SCB_API_KEY`, `SCB_API_SECRET` | sandbox URL, keys empty | SCB OpenAPI sandbox: OAuth2 token and bill payment slip verification. Keys come from your SCB developer app; health is 503 without them. |

`GET /api/health` describes Quick Pay only. `smoke.sh URL` expects both modes on mock.

## Seller agent

`POST /api/booking/:id/seller` (no body) makes the demo's seller answer a booking: rules in code, no AI model. `GET` on the same path returns the last accepted or refused answer.

```
200 { decision: "accepted" | "refused" | "waiting", seller, checks: [{ name, ok, note }], txHash? }
```

It accepts only when all of these hold, and each `note` says in plain words how one went:

1. The booking was made through this API, and the booking on chain matches its stored terms word for word, hash included.
2. The seller on chain is the agent's own address.
3. The item is on the price list and the amount is at least its price: Cooking class 5.00, Scooter rental 4.50, Guided tour 4.00, "Testnet demo: Doi Suthep sunrise tour" 1.00.
4. The accept deadline is at least 30 s away on the chain's clock.
5. The complaint window is at most 7 days.

`waiting` means the offer is not on chain yet, another request is answering, or the accept was sent and is not mined: ask again after some seconds. A booking already accepted or later answers `accepted` and nothing is sent. It answers `403 NOT_ALLOWED` "the seller agent is off" without a key or on mock booking, `404 TX_NOT_FOUND` for an unknown booking (or a `GET` with no answer yet), `429 BUSY` over 20 requests a minute and `502 CHAIN_ERROR` when the chain could not be read or the accept failed.

To switch it on, set `SELLER_AGENT_KEY` to the seller's testnet key, with live booking on chain 421614 (any other chain refuses the key), then redeploy. Its address must be the booking's seller, be in `ALLOWED_QR_OR_WALLETS` and hold a little Arbitrum Sepolia ETH for gas. It can only send `accept(bookingId)`, value 0, to `BOOKING_ADDRESS`. To switch it off, unset the key and redeploy.

## Bank sandbox (KBank and SCB)

The payout leg sits behind `BankRail` (`lib/bank`): `simulated` (default, offline), `kbank` and `scb`. The THB payout is still simulated in every mode: the ledger keeps the `DEMO-` reference and the payout endpoint says `SIMULATED: no money was sent`. Merchant transfer needs a bank product we do not have, so the sandbox adapters implement OAuth2, slip verification and the payout interface; only OAuth and slip verification contact the sandbox. Health checks OAuth. A successful sandbox slip is dummy data and cannot prove payment.

- KBank OpenAPI sandbox (`openapi-sandbox.kasikornbank.com`): `POST /v2/oauth/token` (Basic auth, client credentials) and `POST /v1/verslip/kbank/verify` (returns dummy slip data). Set both `KBANK_CONSUMER_KEY` and `KBANK_CONSUMER_SECRET` in env; no credentials live in the repo and there is no built-in fallback. Missing values make health report `ok: false` and slip verification fail cleanly with a fixed message. Both providers reject redirects and base URLs outside their documented sandboxes.
- [SCB OpenAPI sandbox](https://developer.scb/assets/documents/api-reference-index/qr-payments/get-billpayment-transactions.html) (`api-sandbox.partners.scb/partners/sandbox`): `POST /v1/oauth/token` (`applicationKey`/`applicationSecret`) and `GET /v1/payment/billpayment/transactions/{transRef}?sendingBank=`. Needs `SCB_API_KEY` and `SCB_API_SECRET` from your SCB developer app.

Run a server with the KBank sandbox rail and a mock chain:

```bash
pnpm --filter @ethcm/backend build
CHAIN_MODE=mock BOOKING_MODE=mock BANK_MODE=sandbox BANK_PROVIDER=kbank \
  ALLOWED_QR_OR_WALLETS=0066000000000,0x000000000000000000000000000000000000dEaD \
  pnpm --filter @ethcm/backend start
```

Then, from the repo root:

```bash
node backend/scripts/bank-sandbox-demo.mjs                              # live KBank sandbox token + slip verify
API_URL=http://localhost:3001 node backend/scripts/bank-sandbox-demo.mjs   # also checks our routes
curl -sS -X POST http://localhost:3001/api/bank/slip/verify -H 'content-type: application/json' \
  -d '{"transRef":"TESTREF001","sendingBank":"014","expectedThb":"1.00"}'
```

Send only sandbox references. Use a decimal string for `expectedThb`. Check `amountMatches` separately from `verified`.

The live site exposes `/demo` when both frontend modes are live. The sample slip is independent of the payment. The payout reference and hash persist. The backend keeps `processingTx` and `settlementTx` for new live settlement writes when their hashes are available. Older entries and mock entries can expire after seven days.

After a Quick Pay settle, `GET /api/order/:id/payout` shows `provider`/`mode` beside the `DEMO-` ref. Default (`BANK_MODE` unset) is the local simulator, so tests and deploys need no network. `BANK_PROVIDER` is ignored unless `BANK_MODE=sandbox`.

## Testnet payment

`backend/scripts/pay-testnet.mjs` pays one quote on Optimism Sepolia through a live-mode server, settles it twice and proves the result on chain: the order is `Settled`, there is one each of the `PaymentReceived`, `ProcessingStarted` and `Settled` events, and the USDC moved to the treasury wallet. It spends test USDC and test ETH only. The THB payout is simulated: no money is sent.

1. In `backend/.env.local` (ignored by git), set the four secrets. The two keys must be the ones the deployed contract names: quote signer `0x0B0D130f8123856c1Bc69E4c8219F51AF74779Bf`, operator `0xf9492B2a471Fe73137e5a44431003Be47e3cA670`. The operator pays the gas of both settlement transactions.

   ```
   QUOTE_SIGNER_KEY=
   OPERATOR_KEY=
   UPSTASH_REDIS_REST_URL=
   UPSTASH_REDIS_REST_TOKEN=
   ```

2. In `backend/.env.testnet.local` (ignored by git), set the key of a payer wallet of its own, not the operator's:

   ```
   TEST_PAYER_KEY=
   ```

   That wallet needs at least 0.0005 Optimism Sepolia ETH, and test tUSD (use Bridge & Convert on `/bridge`, or mint TestUSD from its owner for testnet demos). 20 THB is about 0.6 tUSD.

3. First terminal, from the repo root. These settings win over the same names in `.env.local`. `BOOKING_MODE=mock` is required: without it booking follows `CHAIN_MODE`, and the booking routes fail.

   ```bash
   pnpm install
   pnpm --filter @ethcm/backend build
   CHAIN_MODE=live BOOKING_MODE=mock \
   TREASURY_CHAIN_ID=11155420 \
   TREASURY_ADDRESS=0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0 \
   OPTIMISM_RPC_URL=https://sepolia.optimism.io \
   ALLOWED_QR_OR_WALLETS=0066000000000 \
   pnpm --filter @ethcm/backend start
   ```

4. Second terminal, from the repo root:

   ```bash
   TREASURY_ADDRESS=0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0 \
   node --env-file=backend/.env.testnet.local backend/scripts/pay-testnet.mjs
   ```

Optional: `API_URL` (default `http://localhost:3001`), `OPTIMISM_SEPOLIA_RPC_URL` (default `https://sepolia.optimism.io`), `THB_AMOUNT` (default `20`) and `QR_PAYLOAD` (default: the demo QR above; the server must allow its proxy id).

If a run stops after the payment was sent, it prints the command that finishes it, which needs no key:

```bash
TREASURY_ADDRESS=0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0 \
node backend/scripts/pay-testnet.mjs settle <orderId> <txHash>
```

Refunds open 60 s after payment on this deploy: until the server starts processing, the payer may call `refund(orderId)` on the contract, and after that only once 600 s of processing have passed.

## Live booking

`BOOKING_MODE=live` reads the `ProtectedBooking` contract on Arbitrum. It is deployed on Arbitrum Sepolia (testnet, Kleros court 8), and these are the settings for it:

```
BOOKING_MODE=live
BOOKING_CHAIN_ID=421614
BOOKING_ADDRESS=0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e
BOOKING_FROM_BLOCK=341183149
ARBITRUM_RPC_URL=https://sepolia-rollup.arbitrum.io/rpc
```

Live booking also needs Redis, `PUBLIC_API_URL` (the https address jurors open) and the seller in `ALLOWED_QR_OR_WALLETS`. Reads have been checked against the deployed contract: a released booking, an unknown id and the 0.00081 ETH arbitration cost. One testnet booking has been offered, accepted and disputed through this server (dispute 261, court 8). Nothing is deployed on Arbitrum One.

Order of calls:

1. `POST /api/booking`.
2. From the payer's wallet, `approve` the USDC to the booking contract, then `offer`; from the seller's wallet, `accept`. Pass `bookingId`, `termsHash`, `serviceTime`, `acceptDeadline` and `complaintWindow` from the response unchanged, and `seller` and the amount as sent in the request. The amount is in 6-decimal units: `"1.00"` is `1000000`. A booking offered with another `termsHash` gets no dispute tx; a wrong amount is not caught by the API.
3. Sign and submit the evidence as described below.
4. `POST /api/booking/:id/dispute`, then send the returned `tx` from the payer's wallet.
5. Send the evidence transaction, below.

### Authorize an evidence submission

Send `POST /api/booking/:id/evidence` with the existing JSON body `{ "text": "…" }` after the booking exists on-chain. The payer's wallet signs the following UTF-8 message using `signMessage`. Use the chain ID and contract for the booking, lower-case hex values, and the Keccak-256 digest of the exact UTF-8 text in the body. Join the six lines with a newline and omit a trailing newline.

~~~text
Soi booking evidence authorization
Chain ID: <decimal chain ID>
Booking contract: <lower-case booking contract address>
Booking ID: <lower-case booking ID>
Evidence hash: <lower-case evidence digest>
Expires at: <decimal Unix time in seconds>
~~~

Send the decimal expiry in `X-Evidence-Expires-At` and the hex signature in `X-Evidence-Signature`. Use an expiry up to five minutes in the future. The signer must be the payer recorded on the booking. The backend supports externally owned accounts for this authorization.

Retry the same text with the same unexpired signature, or sign it again with a fresh expiry. The submission reuses the existing evidence URI and slot. Existing public evidence links still open. The Telegram bot links to the dispute form. The browser must support wallet authorization before this backend replaces the deployed API.

### Local evidence fixture for the browser integration

From the repository root, run the booking integration test to generate a new fixture with a disposable payer. The JSON contains the booking, the exact signing message, the POST body and headers, and the responses from both attempts. The fixture booking and signature are for the test's mocked Arbitrum and Redis instance. Generate a fresh signature for a different booking or after the recorded expiry.

```bash
fixture_dir=$(mktemp -d)
SOI_EVIDENCE_FIXTURE_OUT="$fixture_dir/soi-evidence-fixture.json" \
  pnpm --filter @ethcm/backend test test/booking-live.test.ts
printf '%s\n' "$fixture_dir/soi-evidence-fixture.json"
```

For the browser flow, use the connected payer wallet to sign the message for the current booking and preserve the exact text bytes between signing and POST. Retry an identical claim with valid authorization and expect the same evidence URI. Continue to dispute preparation only after the POST succeeds.

### The evidence transaction

Jurors see only the events of the Kleros EvidenceModule, not the string given to `dispute`.

1. Once `dispute` is mined, poll `GET /api/booking/:id` until `disputeId` is there.
2. `GET` the `evidenceUri` and take the body as text.
3. From the payer's wallet, on the chain of `tx.chainId`, value 0, send `submitEvidence(uint256 disputeId, string text)` to the EvidenceModule:

| Chain | EvidenceModule |
| --- | --- |
| 421614 (Arbitrum Sepolia) | `0xA88A9a25cE7f1d8b3941dA3b322Ba91D009E1397` |
| 42161 (Arbitrum One) | `0x48e052B4A6dC4F30e90930F1CeaAFd83b3981EB3` |

Send it at once: the evidence period is 15 minutes in court 8 and 10 in court 34. Evidence sent before the dispute exists is lost. It is public and permanent, so use demo data only.

`GET /api/booking/:id` reads the ruling from the booking contract. In `ruled` status, `ruling` may be `0`, `1`, `2` or `3`. When the backend finds the matching mined `Ruled` event, the response also includes `rulingPayout` with `payerPaidUsdc`, `sellerPaidUsdc` and `txHash`. The amounts are decimal USDC strings taken from the event and exclude the ETH arbitration fee.

If the RPC cannot provide the matching event, the response still reports the contract's ruling and omits `rulingPayout`. The client can poll again after about 15 seconds. An absent payout should be displayed as unavailable.

### Scripts

`node backend/scripts/watch-dispute.mjs <sepolia|one> <disputeId>` shows the period, the ruling and the next call. Read only, no key. `RPC_URL` replaces the public RPC.

`backend/scripts/booking-testnet.mjs` takes one booking to a filed dispute on Arbitrum Sepolia, through a running API whose links are https. It filed dispute 261 on court 8 (testnet). `refund` exists because jurors in two earlier testnet disputes did not refund a claim that had no support beyond the payer's word: it files only after the booked time has passed and adds the seller's own statement, sent from the seller's address.

```bash
node backend/scripts/booking-testnet.mjs                                    # file a dispute and submit the evidence
node backend/scripts/booking-testnet.mjs refund                             # dispute after the booked time, with the seller's statement
node backend/scripts/booking-testnet.mjs seller <bookingId>                 # only the seller's statement (TEST_SELLER_KEY, no payer key)
node backend/scripts/booking-testnet.mjs evidence <bookingId> <evidenceUri> # only the evidence transaction
node backend/scripts/booking-testnet.mjs check <bookingId>                  # once ruled: do the payments match?
```

Settings, from the shell: `API_URL`, `BOOKING_ADDRESS`, `TEST_PAYER_KEY` (not for `check` or `seller`), `TEST_SELLER_KEY` (filing and `seller`), and optionally `ARBITRUM_SEPOLIA_RPC_URL`. Filing needs 0.002 ETH and 1 USDC on the payer, 0.0002 ETH on the seller. Never commit a key.

### If a dispute is stuck

Court 8 on Sepolia is moved along by a third-party keeper. If it stops, anyone may make these calls and pay only gas (from the deployed source; not run by us):

| Step | Call |
| --- | --- |
| Draw jurors | `passPhase()` on SortitionModule `0xbAA5068F0bD1417046250A3eDe2B1F27e31383BD` (staking to generating, then to drawing; staking lasts at least 30 minutes), then `draw(disputeId, 10)` on KlerosCore `0xE8442307d36e9bf6aB27F1A009F95CE8E11C3479` |
| Next period | `passPeriod(disputeId)` on KlerosCore: after 15 minutes of evidence; after commit and vote (sooner once all votes are cast); after 22.5 minutes of appeal if nobody funds one |
| Finish | `executeRuling(disputeId)` on KlerosCore |

Only the drawn juror can vote. If it stays silent, the ruling is presumably 0, which pays the seller.

Request and response types for the frontend: `@ethcm/api` (`shared/api`). Deployed in mock mode at https://ethchiangmai-api.vercel.app (Vercel project `ethchiangmai-api`, root directory `backend`).
