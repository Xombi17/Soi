# Team checklist

Written 26 Dec, 17:00 (+07), from all three branches. Code freeze 27 Dec 07:00, deadline 08:00. Tick a line only after it has been run. Your own `ROADMAP.md` has the detail.

## Do now

**Varad**
- [ ] Run the testnet payment: `backend/README.md`, "Testnet payment"
- [ ] Make two Arbitrum Sepolia wallets: payer with 3 test USDC and 0.005 ETH, seller with a little ETH
- [x] Get `varad` into `mergedTest`, then `main`: the others need phase 4 and `@ethcm/contracts`
- [ ] Ask the Kleros sponsor: does a testnet court 8 ruling count, or an open dispute on court 34?
- [ ] Put the deployed backend on testnet (`CHAIN_MODE=live`, `BOOKING_MODE=mock`) once the payment works
- [ ] Agent script on testnet, after booking works

**Piyush**
- [x] Say yes or no to the `bookings` getter and `BookingStatusChanged` (Shreysh has agreed)
- [x] `ProtectedBooking` with tests, on Arbitrum Sepolia, **by midnight** (Piyush's report)
- [ ] Dispute template with labelled answers and an `/ipfs/` policy
- [ ] Send the address, deploy block and ABI in `@ethcm/contracts` (on `piyush` and `varad`; still to reach `main`)
- [ ] Test on the 60 s deploy: refund after the timer works, refund during Processing reverts, refund after the timeout works
- [ ] Mainnet only after the testnet payment, and only if the team says yes

**Shreysh**
- [ ] Connect a wallet (WalletConnect), on Optimism Sepolia first
- [ ] Quick Pay on the real API: quote, approve, `payPromptPay`, settle, receipt. **By 22:30**
- [ ] Scan a QR with the camera on a real phone, at https://ethchiangmai.vercel.app
- [ ] Booking screens on the real contract, with the second evidence transaction
- [ ] Say yes or no to the backend flag `BOOKING_MODE` (your code does not change)

## Decide together
1. Pay with any token is only simulated, but the landing page says it is swapped. Suggested: USDC only, or label it "simulated".
2. Top Up is not in the spec. Suggested: hide it.
3. Mainnet or testnet for the demo. Suggested: decide at 22:00, after testnet works from the app.
4. Who writes the README, records the backup video and submits. Nobody has these yet.

## Deadlines
| Time | Must be true | If not |
| --- | --- | --- |
| 22:30 | A testnet payment from the app reaches `Settled`, and is recorded | Record the demo on mock |
| 00:00 | `ProtectedBooking` on Arbitrum Sepolia | Demo Quick Pay only, show booking on mock |
| 02:00 | Test dispute filed (04:00 at the latest) | Show the open dispute |
| 05:00 | Ruling visible in the app | Show the open dispute |
| 07:00 | Frozen: README, video and submission ready | Submit what works by 07:30 |

## Acceptance checks (spec section 8)
| Check | State |
| --- | --- |
| Real USDC payment on Optimism reaches `Settled` | Testnet only, by Piyush's own script. Not through our backend or app yet |
| `markProcessing` and `recordSettlement` hashes recorded | Testnet, in `blockchain/README.md`. Ours: not yet |
| Refund timing works on the 60 s deploy | Passes in contract tests. Not tried on chain |
| Settling twice gives one settlement | Passes in tests and on the mock. Not tried on chain |
| QR outside the allowlist gets no quote | Done, passes on the deployed API |
| Every slip shows SIMULATED and `DEMO-` | On the app's demo screens. Check again with real receipts |
| One booking: offer, accept, dispute, ruling | No dispute yet. Piyush's smoke booking was offered, accepted and released on testnet |
| README states what is simulated, legal position, WORPT comparison | Only the simulated payout is stated |
| Recorded backup of both flows | Not started |
