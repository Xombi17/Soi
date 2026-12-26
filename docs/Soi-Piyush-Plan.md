# Soi | Piyush · Blockchain and contract deployment

**Audit baseline** · `main` at `70bbe30`. All commits on `piyush` and `piyush-sync` are in `main`.

[Team overview](Soi-Team-Overview.md) · [Original build spec](SPEC.md) · [Blockchain state](../.planning/workstreams/blockchain/STATE.md) · [Deployment manifest](../shared/contracts/addresses.json)

## Done

- [x] PromptPayTreasury on Optimism Sepolia and ProtectedBooking on Arbitrum Sepolia. Shared ABIs, addresses and deployment blocks are published in `shared/contracts/`.
- [x] Treasury quotes, approvals and refund time boundaries are implemented. The team recorded both refund paths on Optimism Sepolia.
- [x] ProtectedBooking supports offer, acceptance, release, cancellation, disputes and verdict distribution. Court 8 and its dispute template are deployed on Arbitrum Sepolia.
- [x] Team records show ruling 0 for dispute 260, ruling 1 for 261, and ruling 2 for 262 and 265. Dispute 265 refunded 1 USDC to the payer. Split behavior is covered by contract and backend fixtures.
- [x] Dispute 265 documentation and the contract activity GUI are merged.

## 1. First · Support the signed-evidence browser test

- [ ] Give Shreysh and Varad the current Arbitrum Sepolia booking address, chain ID, ABI and a known booking with event references. Confirm the payer wallet, `termsHash` and case ID match that booking.
- [ ] During the shared acceptance session, verify that the buyer and seller operate distinct wallets and that the dispute and evidence receipts belong to the correct booking and court. Compare `Ruled` values and transfers with the API and UI.
- [ ] Record a live ruling 3 if a suitable court case is available. Keep the odd-unit fixture as repeatable coverage and the live split as a separate verification item.

**Done when** · The team can trace the app's ruling and exact distribution to the matching event and transaction. Any case still waiting on court is recorded as pending.

## 2. Decide and prepare the Quick Pay cap change

- [ ] Confirm whether the demo needs above-5-USDC payments. The 5 USDC cap was part of the testnet baseline, and the current Treasury still enforces it. The requested removal requires a new testnet deployment.
- [ ] If approved, update and test `blockchain/src/PromptPayTreasury.sol`, deploy the replacement on Optimism Sepolia, verify the contract, and publish its address, deploy block and shared ABI. Leave the ProtectedBooking cap in place.
- [ ] Record the prior treasury, new configuration and rollback path in `shared/contracts/addresses.json`. Coordinate a payment above 5 USDC and a recovery check on an old order with Varad and Shreysh before cutover.

## 3. Close contract release checks

- [ ] Rerun Foundry and ABI checks for any contract change. GitHub CI for the audit baseline runs shared ABI tests but has no Foundry job.
- [ ] Keep Optimism mainnet deferred for the testnet milestone. Arbitrum One court 34 remains conditional on sponsor and team approval. Any production payout requires a separate commercial decision.

## Verification

Run `forge build`, `forge test` and `forge fmt --check` from `blockchain/`. From the repo root run `pnpm --filter @ethcm/contracts typecheck`, `pnpm --filter @ethcm/contracts test` and `node shared/contracts/scripts/sync-abi.mjs --check`. Record the network, contract revision and sanitized transaction identifiers for any testnet action.
