# Soi | Shreysh · Frontend and shared QR

**Audit baseline** · `main` at `70bbe30`, `shreysh` at `01ee04f`.

[Team overview](Soi-Team-Overview.md) · [Original build spec](SPEC.md) · [Frontend state](../.planning/workstreams/frontend/STATE.md)

## Done

- [x] PromptPay parser and QR inputs for camera, image and pasted text. Published QR fixtures pass. A physical shop scan remains a separate acceptance check.
- [x] Testnet wallet checkout, dynamic quote, approval, payment tracking, retry, refund controls and receipt screens.
- [x] Live Protected Booking screens for offer, seller acceptance, release, cancellation, dispute review and ruling display.
- [x] Simpler checkout and the simulated traveller-check UI exist on `shreysh`. Their branch changes are awaiting integration.

## 1. First · Sign evidence from the original payer wallet

- [ ] Update `frontend/components/live/booking/dispute.tsx` and `frontend/lib/live/booking/api.ts`. Both audited branches send just the evidence text. The API requires the [payer authorization headers and exact message](../backend/README.md#authorize-an-evidence-submission).
- [ ] Use the booking's chain and contract, the exact UTF-8 text sent to the API, and an expiry no more than five minutes ahead. Show the public evidence preview and obtain the payer's wallet signature. Handle rejection, account changes and expired signatures without filing the dispute.
- [ ] Retry the same claim with valid authorization and keep its original evidence URI. Prepare the dispute and show the fee after the evidence submission succeeds. Require the separate wallet transaction confirmation to file.
- [ ] Verify the ruling screen against `rulingPayout` and the matching event. Preserve ruling 0 and exact decimal amounts. If event-backed payouts are unavailable, show the ruling and mark amounts unavailable.

**Done when** · The Telegram dispute button opens the correct form, the original payer signs evidence from the browser, and an authorized retry keeps the same URI.

## 2. Close device and booking acceptance checks

- [ ] On a physical phone, scan an allowlisted QR, connect the wallet, pay, reopen the receipt and verify the hash. Test camera denial with upload and paste as fallbacks.
- [ ] Interrupt settlement once and verify refresh or reconnect resumes the original order. Check the refund control against the chain's eligibility.
- [ ] Use separate buyer and seller wallets to offer and accept a booking. File a dispute with signed evidence and compare the ruled result with the API and event. Use separate bookings for release and expired acceptance.
- [ ] Recheck mobile wallet return, empty states, offline recovery and reduced motion after the checkout changes are integrated.

## 3. Integrate Firebase and the traveller check

- [ ] Add the account screens and send Firebase ID tokens to the API as specified in [Varad's frontend handoff](https://github.com/Xombi17/ETHCHiangMAi/blob/varad/.planning/workstreams/backend/phases/07-accounts/07-FRONTEND.md).
- [ ] Move the visitor-facing price request in `frontend/lib/flow/price.ts` to `POST /api/quote/preview`. Verify guest preview, verified checkout and booking, token refresh and account deletion before enabling `AUTH_REQUIRED`.
- [ ] Keep the traveller-check result labelled as simulated. Reconcile the UI's stored status with the account API before rollout.

## 4. Verify optional features after core acceptance

- [ ] Run one testnet transfer from `/move` when the bridge flag is enabled for testing.
- [ ] If a replacement treasury is approved, switch the checkout config with Varad and preserve recovery links for payments on the prior deployment.

## Verification

Run `pnpm --filter @ethcm/qr test` and frontend `test`, `typecheck` and `build`. Include mock and live-mode builds. Record physical-device and wallet results alongside automated results.
