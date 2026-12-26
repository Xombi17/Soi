# Soi | Varad · Backend, shared API and agent

**Baseline** · `work` at `d29c969` · Mobile testnet release

**Estimated effort** · 8–13 person-days. Paths are relative to the repository root. Proposed additions are explicitly labeled.

## Scope

- Optimism Sepolia **11155420** for Quick Pay and Arbitrum Sepolia **421614** for bookings. Preserve the **5 USDC** limits and QR and seller allowlists. No mainnet changes or real THB transfers.
- Distinguish mock, off and testnet modes. Show the active network before a signature. Keep demo top-ups, swaps, time jumps and fake transaction outcomes out of testnet flows.
- Keep amounts in integer base units internally and decimal strings across the API. Use seconds on chain and convert to milliseconds once at UI boundaries.
- Every simulated receipt carries **SIMULATED: no money was sent** and a `DEMO-` reference. Clearly distinguish the test token transfer from the simulated merchant payout.

Stage references use V for Varad (backend), S for Shreysh (frontend) and P for Piyush (contracts). The number identifies the shared delivery stage. All three owners must agree before changing section 3 of `docs/SPEC.md`.

## Implementation order

### V1 · Establish service readiness and fixtures — 1 day

- [ ] Compare `backend/lib/env.ts`, `backend/lib/chain/`, `backend/lib/store/index.ts` and the health route with P1. Document separate payment and booking modes. Require explicit supported testnet IDs for this deployment and durable storage for deployed live mode. Keep memory storage available for local mocks.
- [ ] Check RPC identity, configured contract code, storage reachability and operator gas readiness. Keep internal errors and credentials out of public health responses.
- [ ] Use `shared/api/src/index.ts` to prepare fixtures for a valid quote, expired quote, busy settlement, settled order awaiting receipt, refund, booking and ruling. Identify any proposed evidence authorization changes early.
- **Acceptance** · A wrong chain or missing durable store cannot silently become a working live deployment. Shreysh can exercise success and failure fixtures without a wallet.

### V2 · Prove quote-to-receipt settlement — 2–3 days

- [ ] In `backend/lib/rate.ts` and `quote.ts`, verify spread rounding, quote expiry, allowed QR identity, the 5 USDC boundary and source fallback. Agree on how fallback rates appear to users. Retain the rate used at signing.
- [ ] Trace the same order through `backend/lib/chain/live.ts` and `settle.ts`. Confirm the transaction matches the order and Treasury before advancing. Preserve the existing lock, chain-state checks and single simulated payout record.
- [ ] Extend `backend/test/quote.test.ts`, `rate.test.ts` and `settle.test.ts` for concurrent settlement, late mining and receipt retrieval after a temporary storage error. Provide S2 a sanitized response from the deployed testnet flow when available.
- **Acceptance** · Repeating settlement for a confirmed order returns the same reference. The receipt matches the signed amounts and payment hash.

### V3 · Recover after interruption — 2–3 days

- [ ] In `backend/lib/store/redis.ts` and `settle.ts`, test restarting before and after the payout record is written, including lock expiry. Re-read chain state before each retry. Treat refunded orders as final.
- [ ] Add a bounded reconciliation job if background recovery is required. Persist order ID, transaction hash, attempt count and next check. Reuse settlement logic. Stop automatically on final status, escalate repeated failures and retain unresolved records beyond the ordinary seven-day quote TTL.
- [ ] Decide retention separately for quotes, open orders and finalized receipts. Document what can be recovered after expiry. Avoid collecting raw QR payloads for activity history.
- **Acceptance** · Two workers and a restart still produce at most one reference. A temporarily missing receipt is recoverable without another wallet signature.

### V4 · Authorize evidence and reconcile rulings — 2–4 days

- [ ] Agree the evidence request format with both teammates before editing `shared/api/src/index.ts`. Bind the payer's authorization to booking, network, contract, evidence digest, expiry and a one-use challenge. Verify the payer against chain state before allocating any evidence slot.
- [ ] Update `backend/lib/booking.ts` and evidence routes to deduplicate identical submissions, preserve authorized retries and check the agreed terms. Document the public nature of evidence. Keep referenced documents available through open proceedings.
- [ ] In `backend/lib/chain/booking-live.ts`, reconcile case 261 against P4. Provide Shreysh with the current fee in wei, status, ruling and the event reference for actual distributions. Test absent rulings and unavailable RPC responses.
- **Acceptance** · An unrelated wallet consumes no evidence capacity. A valid retry returns the original evidence URI. A confirmed ruling matches the correct booking and event.

### V5 · Finish the agent and release checks — 1–2 days

- [ ] In `agent/n8n/tourist-concierge.ts`, format wei as ETH, correct links to `/bookings/{id}/dispute`, disclose the payer bears the fee and send the user to the app to approve evidence. Show preparation failures accurately.
- [ ] Add the standalone demo script under `agent/`. Read booking terms, prepare a claim, request explicit wallet approval and track a testnet filing. Keep secrets outside the repository. Disable unsupported receipt notifications until a verified event source exists.
- [ ] Run the backend checks in the verification section below. Capture the actual case ID, API status and remaining external waits.
- **Acceptance** · Agent and UI show the same booking and fee. A declined signature leaves the case unfiled. A successful filing is traceable to a confirmed transaction.

## Verification

Run from the repository root with dependencies installed. These checks are planned. Record mock and testnet results separately.

~~~bash
pnpm --filter @ethcm/backend test
pnpm --filter @ethcm/backend typecheck
pnpm --filter @ethcm/backend build
bash backend/scripts/smoke.sh
~~~

Run the backend typecheck, build and smoke checks sequentially. Keep the smoke test on its local mock target. Testnet wallet actions require a separately authorized test session.

**Handover record** · Revision · environment · device · scenario · expected result · observed result · sanitized transaction or fixture ID · remaining blocker · owner. Record mock, local-chain and public-testnet evidence separately.
