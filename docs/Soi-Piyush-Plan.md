# Soi | Piyush · Contracts and shared deployment metadata

**Baseline** · `work` at `d29c969` · Mobile testnet release

**Estimated effort** · 4–8 person-days. Existing testnet deployments are the starting point. Contract edits and redeployment are conditional on confirmed mismatches.

## Scope

- Optimism Sepolia **11155420** for Quick Pay and Arbitrum Sepolia **421614** for bookings. Preserve the **5 USDC** limits and QR and seller allowlists. No mainnet changes or real THB transfers.
- Distinguish mock, off and testnet modes. Show the active network before a signature. Keep demo top-ups, swaps, time jumps and fake transaction outcomes out of testnet flows.
- Keep amounts in integer base units internally and decimal strings across the API. Use seconds on chain and convert to milliseconds once at UI boundaries.
- Every simulated receipt carries **SIMULATED: no money was sent** and a `DEMO-` reference. Clearly distinguish the test token transfer from the simulated merchant payout.

Stage references use V for Varad (backend), S for Shreysh (frontend) and P for Piyush (contracts). The number identifies the shared delivery stage. All three owners must agree before changing section 3 of `docs/SPEC.md`.

## Implementation order

### P1 · Reconcile deployments — ½–1 day

- [ ] Compare `shared/contracts/addresses.json` with deployment records for both networks. Check chain IDs, token addresses and decimals, contract code, deployment blocks, court and template ID.
- [ ] Run the ABI synchronization check against compiled artifacts. If stale, regenerate with `shared/contracts/scripts/sync-abi.mjs` and review the diff. Verify both consumers use matching events and function arguments.
- **Handoff** · Provide V1 and S1 with a compact network table and sample transaction/event pairs. Report differences before changing any active target.

### P2 · Confirm the Quick Pay signing path — 1–2 days

- [ ] Trace `blockchain/src/PromptPayTreasury.sol` against the shared typed-data helpers, backend quote and frontend ABI. Check payer, amount, expiry, chain and contract domain using one common fixture.
- [ ] Review `blockchain/test/PromptPayTreasury.t.sol` for permit support, existing allowance, approval fallback, expiry and duplicate order handling. Add tests only for uncovered paths.
- [ ] Supply a decoded `PaymentReceived` event with order ID and amounts. Verify which approval method the deployed test token supports.
- **Acceptance** · Backend and UI agree on the same payment event. Unsupported permit behavior has a tested approval fallback.

### P3 · Specify exact refund eligibility — 1–2 days

- [ ] Read current Treasury parameters. Recorded testnet delays were 60 seconds and 600 seconds. Keep values dynamic. Test each boundary immediately before, at and after the relevant timestamp.
- [ ] For the payer, `Paid` permits refund when block time is **at least** `refundableAt`. For `Processing`, it must be **strictly greater than** `processingAt + processingTimeout`. Settled and refunded orders are final.
- [ ] Check competing settlement and refund transactions in local tests. Confirm exactly one terminal outcome and supply S3 with the expected event and status for each path.
- **Acceptance** · UI eligibility agrees with local contract results at all six time boundaries, including equality. Historical testnet results remain labeled as historical.

### P4 · Match booking outcomes to court records — 1–2 days

- [ ] Compare `blockchain/src/ProtectedBooking.sol` and `blockchain/test/ProtectedBooking.t.sol` with the acceptance, cancellation, release and complaint deadlines. Give S4 the allowed role and exact comparison for each action.
- [ ] Check court 8 case 260 against its originating booking. Coordinate with Varad on the separate case 261. Record chain, contract, booking ID, dispute ID, transaction, evidence URI and observed court status for each.
- [ ] Supply decoded fixtures for rulings 0–3, including odd base-unit amounts. Confirm buyer plus seller distribution equals escrowed USDC. Keep ETH court cost separate. Check repeat callback handling.
- **Acceptance** · Each outcome maps to its own booking and exact amounts. A pending court remains marked pending. A fixture cannot close the live-ruling check.

### P5 · Freeze the tested contract baseline — ½–1 day

- [ ] Run the verification commands below and compare generated artifacts, deployment records and public explorer references. Review the final consuming builds for address drift.
- [ ] Record the tested revision, outstanding court waits and any unsupported deployment targets in the blockchain state and handover. If a contract correction is necessary, scope migration and obtain deployment authorization separately.
- **Acceptance** · The team can reproduce every reference against the correct testnet. No mainnet work, role changes or delay changes are required to run the demo.

## Verification

Run from the repository root with dependencies installed. These checks are planned. Record mock and testnet results separately.

~~~bash
(cd blockchain && forge build && forge test && forge fmt --check)
pnpm --filter @ethcm/contracts typecheck
pnpm --filter @ethcm/contracts test
node shared/contracts/scripts/sync-abi.mjs --check
~~~

**Handover record** · Revision · environment · device · scenario · expected result · observed result · sanitized transaction or fixture ID · remaining blocker · owner. Record mock, local-chain and public-testnet evidence separately.
