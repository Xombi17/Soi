# Soi | Shreysh · Frontend and shared QR

**Baseline** · `work` at `d29c969` · Mobile testnet release

**Estimated effort** · 12–19 person-days. The longest workstream. Reuse the existing screens and live helpers.

## Scope

- Optimism Sepolia **11155420** for Quick Pay and Arbitrum Sepolia **421614** for bookings. Preserve the **5 USDC** limits and QR and seller allowlists. No mainnet changes or real THB transfers.
- Distinguish mock, off and testnet modes. Show the active network before a signature. Keep demo top-ups, swaps, time jumps and fake transaction outcomes out of testnet flows.
- Keep amounts in integer base units internally and decimal strings across the API. Use seconds on chain and convert to milliseconds once at UI boundaries.
- Every simulated receipt carries **SIMULATED: no money was sent** and a `DEMO-` reference. Clearly distinguish the test token transfer from the simulated merchant payout.

Stage references use V for Varad (backend), S for Shreysh (frontend) and P for Piyush (contracts). The number identifies the shared delivery stage. All three owners must agree before changing section 3 of `docs/SPEC.md`.

## Implementation order

### S1 · Separate demo and wallet-backed flows — 1–2 days

- [ ] Extend `frontend/lib/flags.ts` with independent booking mode. Update `frontend/app/layout.tsx` and `frontend/components/live/provider.tsx` so either live feature can mount the wallet provider. Hide disabled entry points and guard direct URLs.
- [ ] Add Arbitrum Sepolia to `frontend/lib/live/wagmi.ts`. Scope balances, allowances and pending requests by account and chain. Keep Quick Pay on Optimism Sepolia. Handle network switch refusal, wallet return and account changes.
- [ ] Separate `frontend/lib/store.tsx` fixture actions from live routes. In `frontend/app/wallet/page.tsx`, display actual token and gas balances. Hide unsupported demo funding and swapping controls in testnet mode.
- **Acceptance** · Check all nine mode pairs. The mock-only experience makes no wallet request. Booking-only live mode can connect independently.

### S2 · Wire scan, review, sign and settle — 3–5 days

- [ ] Preserve camera, image and paste input in `frontend/app/scan/page.tsx`. Use `shared/qr/src/index.ts` for validation. For variable-amount QRs collect satang exactly. Let the backend enforce the live amount cap and merchant allowlist.
- [ ] In `frontend/app/pay/page.tsx`, replace live timer transitions with a proposed checkout hook under `frontend/lib/live/`. Call `requestQuote` and `checkQuote`. Show masked recipient, THB, exact USDC debit, spread, fee estimate, source and countdown. Do not apply the spread twice.
- [ ] Use P2's supported approval path. Refresh an expiring quote after approval and require renewed consent for changed terms. Persist the order before wallet handoff and the hash immediately after submission. Block duplicate taps.
- [ ] Call `settleUntilDone` only for the identified payment. Use confirmed statuses to drive progress. Update `frontend/app/receipt/page.tsx` to use API receipt fields instead of the fixed rate, hardcoded shop and current in-memory order.
- **Acceptance** · A supported phone scans an allowlisted QR, pays once and opens the matching testnet receipt. Wallet rejection, wrong network and expired quotes never show success.

### S3 · Resume history and expose refunds — 2–3 days

- [ ] Use `frontend/lib/live/payments.ts`, `use-payments.ts` and `chain.ts` to reload pending orders by account and network. Preserve unresolved records when trimming the 20-entry cache. Restore from `readOrder` and known hashes before searching logs.
- [ ] Treat a polling timeout or exhausted log search as unknown. The current search covers a bounded block range. Provide “Check status” and transaction lookup without resubmitting payment. Handle unavailable browser storage.
- [ ] Add direct receipt lookup by order ID and wallet activity rows. Replace the demo timer with P3's exact chain rules. Recheck status before refund, wait for confirmation and refresh balances.
- **Acceptance** · Refresh after signing, interrupt settlement, reconnect and switch wallets. No duplicate payment, wrong-account action or premature refund is offered.

### S4 · Connect both sides of bookings — 4–6 days

- [ ] Add typed booking reads and preparation calls in `frontend/lib/live/api.ts` using V4's agreed responses. Add a booking contract adapter using P1's shared ABI and deployment metadata.
- [ ] In `frontend/app/bookings/new/page.tsx`, display seller, terms, service time in Thailand and local time, acceptance deadline and complaint window. Confirm terms hash and amount before approval and offer. Save the booking ID by network and account.
- [ ] Connect `frontend/components/bookings.tsx` and `frontend/app/bookings/[id]/page.tsx` to confirmed status. Support seller acceptance via a shareable detail URL, payer cancellation after missed acceptance and release under contract rules. Warn before irreversible early release.
- [ ] In the dispute and ruling pages under `[id]/`, preview public evidence, get payer authorization, refresh the fee and submit the dispute. Show pending court status. Decode the matching `Ruled` event for actual amounts. Preserve ruling zero as a valid outcome.
- **Acceptance** · Two distinct wallets complete the offer and acceptance. Separate fixtures cover expiry, cancellation, release, dispute and every ruling. Record live and fixture results separately.

### S5 · Finish phone usability and regressions — 2–3 days

- [ ] Check mobile Safari and Chrome, camera denial, photo upload, paste, wallet deep links, slow RPC, offline return, empty activity and unknown booking IDs. Keep focus visible and announce status changes.
- [ ] Add regression tests beside existing `frontend/lib/live/*.test.ts`. Add browser journey coverage under a proposed `frontend/e2e/` folder. Update `frontend/ROUTES.md` and `frontend/CLAUDE.md` to match tested modes.
- **Acceptance** · Every enabled action has a working outcome or an explained recovery path. Record browser, device, build and test IDs in the verification section below.

## Verification

Run from the repository root with dependencies installed. These checks are planned. Record mock and testnet results separately.

~~~bash
pnpm --filter @ethcm/qr test
pnpm --filter frontend test
pnpm --filter frontend typecheck
pnpm --filter frontend build
~~~

**Handover record** · Revision · environment · device · scenario · expected result · observed result · sanitized transaction or fixture ID · remaining blocker · owner. Record mock, local-chain and public-testnet evidence separately.
