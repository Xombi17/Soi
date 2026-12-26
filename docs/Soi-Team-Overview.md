# Soi | Pending work and team dependencies

**Baseline** · `work` at `d29c969` · **Target** · A repeatable mobile testnet demo of Quick Pay and Protected Bookings, including recovery, disputes and the agent.

## How much work is pending right now?

This is a snapshot of the checked-out source and team records. No builds, deployed services, open PRs or court outcomes were independently checked. “Recorded” means a team member logged the outcome. “Unverified” means the snapshot lacks proof of completion.

| Owner | Roadmap phases marked done | Unchecked phases | Estimated remaining testnet effort |
|---|---:|---:|---:|
| Varad · Backend and agent | 3 of 5 | 2 | 8–13 person-days |
| Shreysh · Frontend and QR | 2 of 5 | 3 | 12–19 person-days |
| Piyush · Contracts and deployments | 2 of 5 | 3 | 4–8 person-days |
| **Total** | **7 of 15** | **8** | **24–40 person-days** |

The eight unchecked phases include deployed code and conditional mainnet scope. They cannot establish a percentage of engineering work remaining. Estimates sum the 15 proposed tasks across the three individual plans, including integration and verification. One person-day is one focused working day. With three people working in parallel, the frontend alone needs roughly 2½–4 working weeks. Reviews, external approvals, wallet access and court waiting time can extend the calendar. Expansion features and mainnet are excluded.

### Current inventory of all eight unchecked roadmap phases

| Original phase | Evidence already present | Outstanding or uncertain today |
|---|---|---|
| Backend 4 | Arbitrum Sepolia booking adapter and evidence routes. Handover records court 8 case **261**. | Live ruling through the API remains unverified. Evidence submission lacks payer authorization. |
| Backend 5 | Settlement retries, locking and a single payout record exist. State records the first subplan complete. | Standalone agent demo absent. Telegram fee and link issues remain. Deployed payment and restart evidence incomplete in this snapshot. |
| Frontend 3 | Camera, upload, paste, QR generator, wallet provider, quote checks, payment storage and settlement helpers exist. | Payment, wallet and receipt screens still depend on demo state. End-to-end phone payment unverified. |
| Frontend 4 | Booking, claim and ruling screens exist on fixtures. | Live offer, seller acceptance, release, cancellation, evidence, dispute and distribution display are disconnected. |
| Frontend 5 | Demo error states and retry controls exist. | Mobile coverage across wallet returns, interrupted sessions, empty activity and unavailable services unverified. |
| Blockchain 3 | Optimism Sepolia Treasury deployment and both refund timing checks recorded. | Integration against the deployed API unverified. Mainnet portion deferred. |
| Blockchain 4 | ProtectedBooking, shared ABI and template exist. Team records court 8 case **260**. | Dashboard visibility and final ruling evidence unresolved in the recorded state. Case 260 is separate from 261. |
| Blockchain 5 | Conditional Arbitrum One deployment in the original roadmap. | Outside this testnet release. No sponsor confirmation assumed. |

**Largest outstanding dependency** · The phone UI still simulates the core transactions. The backend and contracts have more integration work completed than the visible app suggests. No evidence here supports estimating the product as a precise percentage complete.

**Evidence base** · `docs/SPEC.md` §§3–4, `.planning/workstreams/{backend,frontend,blockchain}/{ROADMAP,STATE}.md`, `handover.md`, folder-level `CLAUDE.md` files and source paths below. The frontend route notes lag the live helper code.

---

## What to build next, in order

These stages coordinate the three roles. IDs below are new planning labels, independent of the original roadmap numbers. Keep this planning snapshot on `work`. No branch switch, deployment or application edit is part of this document.

| Stage | Varad | Shreysh | Piyush | Evidence needed to close the stage |
|---|---|---|---|---|
| 1 · Establish boundaries | V1 API fixtures and modes | S1 Wallet and mode routing | P1 Deployment manifest | The same fixture identifies the same chain, token, contract and amount in all three layers. |
| 2 · Pay once | V2 Quote and settlement | S2 Mobile checkout | P2 Payment events and approvals | One allowlisted scan produces one confirmed payment and one simulated receipt. |
| 3 · Recover safely | V3 Restart and reconciliation | S3 Resume, history and refunds | P3 Refund boundaries | Refresh, disconnect or restart never requires a second payment. Both refund paths work. |
| 4 · Protect bookings | V4 Evidence and ruling API | S4 Two-wallet booking and dispute UI | P4 Court evidence and payout splits | One accepted booking releases, another cancels while unaccepted after expiry, a third reaches dispute and ruling. |
| 5 · Prove the release | V5 Agent and operational checks | S5 Phone testing and polish | P5 Contract regression and evidence | Test record, remaining exceptions and rollback settings are attached to the handover. |

### First work session

1. **Piyush** publishes the existing two testnet deployment records and representative decoded events. **Varad** supplies mock HTTP responses and the mode matrix. **Shreysh** isolates the demo store and wires the wallet shell. These can start together.
2. Agree on whether any response fields must change. Preserve existing wire types wherever possible. All three owners must agree before changing section 3 of `docs/SPEC.md`. Varad owns `shared/api/`, Piyush owns `shared/contracts/`, Shreysh owns `shared/qr/`.
3. Use the same allowlisted QR, masked recipient, THB amount and seller across fixtures. Record IDs, timestamps, decimals and expected statuses without private keys, seed phrases or raw personal QR data.
4. Start payment integration with fixtures while deployment checks run. Start investigating the two existing court cases immediately. Recorded or local fixtures can unblock UI development, but a missing live ruling stays open in the release record.

### Rules shared by every stage

- Optimism Sepolia **11155420** for Quick Pay and Arbitrum Sepolia **421614** for bookings. Preserve the **5 USDC** limits and QR and seller allowlists. No mainnet changes or real THB transfers.
- Distinguish mock, off and testnet modes. Show the active network before a signature. Keep demo top-ups, swaps, time jumps and fake transaction outcomes out of testnet flows.
- Keep amounts in integer base units internally and decimal strings across the API. Use seconds on chain and convert to milliseconds once at UI boundaries.
- Every simulated receipt carries **SIMULATED: no money was sent** and a `DEMO-` reference. Clearly distinguish the test token transfer from the simulated merchant payout.
- For later implementation, keep role changes in owned folders. Integrate shared definitions before consumers, one PR at a time through `mergedTest`. Record test evidence in the owner's workstream state and handover. No automatic merge to main.

---

## Verification and handover

### Local commands for the implementation team

Run from the project root with dependencies and Foundry available. These commands are proposed checks. They were not run for this planning document.

~~~bash
# Varad
pnpm --filter @ethcm/backend test
pnpm --filter @ethcm/backend typecheck
pnpm --filter @ethcm/backend build
bash backend/scripts/smoke.sh

# Shreysh
pnpm --filter @ethcm/qr test
pnpm --filter frontend test
pnpm --filter frontend typecheck
pnpm --filter frontend build

# Piyush
(cd blockchain && forge build && forge test && forge fmt --check)
pnpm --filter @ethcm/contracts typecheck
pnpm --filter @ethcm/contracts test
node shared/contracts/scripts/sync-abi.mjs --check
~~~

Run the backend typecheck, build and smoke checks sequentially. Keep the smoke test on its local mock target. Testnet wallet actions require a separately authorized test session.

### Shared acceptance record

Replace “Open” with pass, fail or waiting and attach sanitized evidence. Open means this release has not been signed off against the plan.

| Scenario | Lead and witness | Required proof | Status |
|---|---|---|---|
| Mode isolation | Shreysh + Varad | Nine flag pairs, UI state and API network match | Open |
| Mobile scan to receipt | Shreysh + Varad | Order ID, payment hash, exact amounts, one DEMO reference | Open |
| Duplicate request and restart | Varad + Piyush | Same reference after concurrent retry and process restart | Open |
| Phone disconnect | Shreysh + Varad | Resume original order after refresh without a second signature | Open |
| Each refund path | Piyush + Shreysh | Boundary tests, receipt and balance changes | Open |
| Booking completion and cancellation | Shreysh + Piyush | Distinct booking IDs and correct role restrictions | Open |
| Evidence authorization | Varad + Shreysh | Unrelated wallet rejected, authorized retry deduplicated | Open |
| Court decision | Piyush + Varad + Shreysh | Matching case, event, API status and displayed split | Open |
| Agent | Varad + Shreysh | Correct ETH amount, working link, approved filing and cancellation test | Open |

**Stop conditions** · Disable the affected live entry point for a chain mismatch, duplicate debit, misleading receipt, unavailable durable store or incorrect refund action. Preserve access to existing order status and recovery. Restore the last tested configuration, reconcile pending orders and rerun the failed scenario. Never silently replace an in-progress testnet order with a mock one.

**Handover format** · Revision · environment · device · scenario · expected result · observed result · sanitized transaction or fixture ID · remaining blocker · owner. Record mock, local-chain and public-testnet evidence separately.

---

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
