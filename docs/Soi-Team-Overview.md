# Soi | Team overview and pending work

**Audit baseline** · `main` at `70bbe30`, `varad` at `b493bf9`, `shreysh` at `01ee04f`, and `piyush` already contained in `main`. The earlier effort estimate predates the testnet implementation. This snapshot tracks specific open checks.

[Varad · Backend and agent](Soi-Varad-Plan.md) · [Shreysh · Frontend](Soi-Shreysh-Plan.md) · [Piyush · Blockchain](Soi-Piyush-Plan.md) · [Original build spec](SPEC.md)

## What to do first

1. **Shreysh wires payer evidence signing into the browser dispute form.** The backend requires two authorization headers. The browser on both `main` and `shreysh` still sends only the text. Varad supplies a known-good request and Piyush supplies the testnet contract, known booking and event references. This resolves the confirmed integration gap.
2. **Run one shared testnet acceptance session.** Use a physical phone for scan → wallet → payment → receipt and two wallets for booking → seller acceptance → signed evidence → dispute → ruling. Compare the browser and API payouts against the ruling event. Varad can verify the Telegram replies in parallel when a test bot workflow and chat are available.
3. **Finish the account integration before enabling login enforcement.** Merge and verify the Firebase browser and API work together. Keep `AUTH_REQUIRED` off until the authenticated and guest flows work.
4. **Decide whether the demo needs payments over 5 USDC.** If it does, Piyush's replacement testnet treasury comes first. Varad and Shreysh then coordinate API and frontend configuration, legacy order access and an above-cap settlement test.

## Current status by workstream

| Owner | Done or merged | Pending |
|---|---|---|
| Varad | Testnet quote and settlement, Redis and operator health checks, durable payment recovery, signed and deduplicated evidence, event-backed ruling payouts, agent CLI and Telegram workflow changes. A local integration test covers signed evidence through the Telegram payout reply. | Live n8n/Telegram delivery. Browser evidence integration support. Accounts API is on `varad` and needs browser integration and release checks. |
| Shreysh | QR scanner, wallet checkout, receipt, payment tracking and refund controls, booking screens and ruling view. Latest branch also has simpler checkout and a simulated traveller check. | Browser evidence signing and payout cross-check. Physical-phone Quick Pay and the browser booking lifecycle. Firebase login and the visitor quote-preview change. Checkout and traveller-check branch changes still need integration. |
| Piyush | Optimism Sepolia Treasury and Arbitrum Sepolia ProtectedBooking, shared ABI and deployment data, Kleros court 8 and template. The team recorded rulings 0, 1 and 2, including a full 1 USDC payer refund for dispute 265. | Support the browser acceptance session. Live ruling 3 still lacks recorded testnet proof. The current Quick Pay treasury has a 5 USDC cap. Replacement and cutover depend on the team's demo decision. |

## Release checks still open

| Check | Lead | Evidence to record |
|---|---|---|
| Browser evidence authorization | Shreysh + Varad | Original payer signs, same claim returns the same URI on retry, wrong wallet is rejected, and the dispute transaction is prepared after successful evidence submission. |
| Phone payment and recovery | Shreysh + Varad | Physical scan, wallet confirmation, reload or reconnect, one payment and one simulated receipt. Record device, order ID and transaction hash. |
| Two-wallet booking and ruling | Shreysh + Piyush + Varad | Offer, seller acceptance, dispute and ruling references. Confirm amounts against the mined event and record fixture and live results separately. |
| Live Telegram | Varad | Record replies to `/booking` and `/dispute` for a known test booking. Verify the visible payouts and the booking-specific form link. |
| Account rollout | Varad + Shreysh | Email and Google sign-in, browser CORS, guest quote preview, account deletion and agent/service authentication. |

GitHub CI for the audit baseline passed shared package, backend, frontend and agent checks and both Vercel deploy jobs. CI's health probes do not exercise browser signing, Telegram delivery or Foundry tests. [CI run](https://github.com/Xombi17/ETHCHiangMAi/actions/runs/51992135955)

## Scope decisions and deferred work

- The testnet milestone covers Quick Pay and Protected Booking. THB payouts remain simulated and use `DEMO-` references and the existing simulation disclosure.
- Optimism mainnet is deferred. Arbitrum One and court 34 remain conditional on sponsor and team approval. The [deployment manifest](../shared/contracts/addresses.json) records both testnet deployments.
- Bridge and seller automation code are merged behind switches. Their recorded acceptance still needs an in-app testnet transfer and an on-chain seller-agent acceptance.
- Accounts and the traveller check are follow-on work. The traveller check result is simulated. The backend and browser branches must be integrated before enabling auth enforcement.
- The original interface spec predates evidence authorization headers and the optional payout response. Use the [current API contract](../backend/README.md#authorize-an-evidence-submission) for the browser integration and reconcile the frozen spec through the team review process.

## Product expansion after the testnet milestone

This is a proposed sequence for the earlier product recommendations. None of these items is counted as unfinished testnet work. Select and estimate one increment at a time after the preceding acceptance checks pass.

| Order | Varad | Shreysh | Piyush | Outcome to verify |
|---|---|---|---|---|
| 1 · Durable activity and reminders | Add authenticated paginated history, event deduplication and opt-in delivery under `backend/`. | Add activity filters, receipt lookup, Thai and English status text and notification preferences under `frontend/app/`. | Define finality and event replay rules for both networks. | A second device recovers the same authorized history. One deadline produces one reminder. |
| 2 · Merchant tools and requests | Add verified merchant profiles, scoped staff access, expiring requests and reconciliation reports. | Add merchant dashboard, dynamic QR, shareable request, seller inbox and availability. | Confirm request-to-order mapping with existing events before proposing any contract change. | An allowlisted request can be completed once and appears in both histories. |
| 3 · Concierge and discovery | Add consent-based lookups under `agent/` and a verified listing API. | Build a nearby map, seller profile, booking reviews and user-reviewed AI action previews. | Verify proof of completed booking used for review eligibility. | The assistant explains a booking from current data and cannot release funds on its own. |
| 4 · Travel utilities | Add group ledgers, exports, categories and budgets. | Build split bills, trip summaries, currency preferences and offline read-only receipt views. | Confirm reimbursements stay separate from merchant settlement. | Split totals reconcile exactly and cached status is visibly dated. |
| 5 · Easier wallets | Evaluate sponsorship budgets, abuse controls and provider reliability. | Prototype passkey onboarding, recovery and network-aware balance aggregation. | Assess smart-account compatibility, approval scope and gas sponsorship on testnet. | Users see total costs, limits and a tested recovery path before adopting the new wallet. |
| 6 · Marketplace and policies | Version service terms, availability, cancellation rules and deposit records. | Build search, participant selection, rescheduling, partial-refund previews and calendar integration. | Model partial distributions, mutual cancellation and escrow invariants before a new deployment. | Both parties see identical terms and every outcome conserves escrowed funds. |

### Separate commercial decisions

Start payout partner research in parallel if commercialization is a goal. Real THB transfers require a qualified partner, legal and compliance review, liquidity, verified provider reconciliation, support procedures and explicit release approval. The simulated payout record alone cannot establish real settlement.

Defer loyalty, recurring payments, broader QR networks, cross-chain execution and insurance until merchant demand, economics and partner responsibilities are validated. Each needs a separate design and estimate.
