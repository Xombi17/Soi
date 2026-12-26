# Soi | Varad · Backend, shared API and agent

**Audit baseline** · `main` at `70bbe30`, `varad` at `b493bf9`.

[Team overview](Soi-Team-Overview.md) · [Original build spec](SPEC.md) · [Backend state](../.planning/workstreams/backend/STATE.md)

## Done

- [x] Live Optimism Sepolia quotes and settlement, quote allowlist, Redis lock and one simulated payout per order. A recorded testnet checkout reached settlement with a matching receipt.
- [x] Durable verified payment records for retry after restart or quote expiry. Live health checks Redis and the operator's ETH balance.
- [x] Arbitrum Sepolia booking API, payer-authorized evidence and retry deduplication. The payer signature binds the booking, chain, contract, claim digest and expiry.
- [x] Booking status returns the contract ruling and optional `rulingPayout` from a matching mined event. Existing public evidence links remain usable.
- [x] The testnet runner and agent CLI sign evidence. Telegram hands dispute filing to the app and displays verified payout fields. Signed-evidence-to-Telegram integration passed locally with fixtures.
- [x] Accounts API is built on `varad`. The branch handover records tests against Firebase with temporary accounts.

## 1. First · Unblock Shreysh's browser dispute

- [ ] Share a known-good signed request and a booking fixture. Use `backend/lib/evidence-message.ts`, `backend/README.md` and the continuous test in `backend/test/booking-live.test.ts` as references.
- [ ] Verify the browser sends `X-Evidence-Expires-At` and `X-Evidence-Signature` with the exact text it signs. Check browser CORS, repeat submission of the same claim, expiry and wrong-wallet rejection.
- [ ] Confirm that `GET /api/booking/:id` returns its ruling even when payout details are unavailable, and that exact decimal payout amounts agree with the testnet event when present.

**Done when** · A payer can submit evidence from the browser, retry without a second evidence record, and proceed to dispute review.

## 2. Verify live Telegram

- [ ] Run the checked-in `agent/n8n/tourist-concierge.ts` workflow with an authorized test bot and chat. A local replay of dispute 265 rendered ruling 2, buyer `1.000000 USDC`, seller `0.000000 USDC`, and the dispute form link. Live delivery has not been verified.
- [ ] Send `/booking <bookingId>` and `/dispute <bookingId>`. Compare the reply with the deployed API and ruling transaction. Check that the link opens the expected booking's form.
- [ ] Leave settlement notifications pending until there is an actual receipt event sender.

## 3. Integrate and validate accounts

- [ ] Coordinate `backend/app/api/me`, bearer token handling and browser screens with Shreysh. Use the [accounts frontend contract](https://github.com/Xombi17/ETHCHiangMAi/blob/varad/.planning/workstreams/backend/phases/07-accounts/07-FRONTEND.md).
- [ ] Verify Google login, request refresh across browser origins, real Redis deletion and the agent's scoped authentication. Keep `AUTH_REQUIRED` off until the UI and guest quote-preview path pass.
- [ ] Record the rollout and rollback settings after a coordinated test.

## 4. Coordinate the treasury change if approved

- [ ] Wait for Piyush's replacement address and deployment block. Coordinate the API, runner and frontend. Preserve access to existing orders under the old treasury namespace.
- [ ] Settle one allowlisted payment above 5 USDC and retry an old order before switching the shared testnet deployment. Keep the booking cap separate.
- [ ] Verify the deferred seller-agent acceptance when the feature is enabled for a test.

## Verification

Run `pnpm --filter @ethcm/backend test`, `typecheck`, `build`, `bash backend/scripts/smoke.sh`, and `pnpm --filter @ethcm/agent test`. Record live proof separately from mocked results.
