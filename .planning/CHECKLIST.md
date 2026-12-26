# Team checklist

Written 26 Dec, 17:00 (+07), from all three branches. Code freeze 27 Dec 07:00, deadline 08:00. Tick a line only after it has been run. Your own `ROADMAP.md` has the detail.

## Do now

**Varad**
- [x] Run the testnet payment: `backend/README.md`, "Testnet payment"
- [x] Make two Arbitrum Sepolia wallets: payer with 3 test USDC and 0.005 ETH, seller with a little ETH
- [x] Get `varad` into `mergedTest`, then `main`: the others need phase 4 and `@ethcm/contracts`
- [x] Kleros track rules: read from the official brief, see "Judging" below
- [x] Put Quick Pay on testnet on the deployed backend (booking is live there already)
- [x] Agent script on testnet, after booking works (dispute 265, ruling 2, payer refunded 1 USDC)

**Piyush**
- [x] Say yes or no to the `bookings` getter and `BookingStatusChanged` (Shreysh has agreed)
- [x] `ProtectedBooking` with tests, on Arbitrum Sepolia, **by midnight** (Piyush's report)
- [ ] Dispute template with labelled answers and an `/ipfs/` policy
- [x] Send the address, deploy block and ABI in `@ethcm/contracts`
- [x] Test on the 60 s deploy: refund after the timer works, refund during Processing reverts, refund after the timeout works
- Mainnet: out of scope until the demo

**Shreysh**
- [x] Wallet and Quick Pay on the real API: built and switched off (`NEXT_PUBLIC_QUICKPAY=mock`); no real payment from the app
- [ ] Record the app walkthrough for the backup video
- [ ] Scan a QR with the camera on a real phone, at https://ethchiangmai.vercel.app
- [x] Booking screens on the real contract: built and switched off (`NEXT_PUBLIC_BOOKING=mock`)
- [ ] Say yes or no to the backend flag `BOOKING_MODE` (your code does not change)

## Decide together
1. Pay with any token is only simulated, but the landing page says it is swapped. Suggested: USDC only, or label it "simulated".
2. Top Up is not in the spec. Suggested: hide it.
3. Decided by Varad, 26 Dec: testnet only for now. Mainnet is out of scope until the demo. At 19:10: the website stays on demo data for now, with no real testnet payments from the app, and Piyush alone runs everything on chain (he has the wallets and test ETH).
4. README: done. Submission text and demo script: Piyush, in `docs/`. Still open: who records the backup video (suggested: Shreysh the app, Varad the API and terminal) and who submits.
5. `BOOKING_MODE` is in use: `live` on the deployed API, on Arbitrum Sepolia. Varad and Piyush agree; Shreysh's yes is a formality, his code does not change.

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
| Real USDC payment on Optimism reaches `Settled` | Testnet: done through our backend (`03-03-SUMMARY.md`). Not from the app yet. Mainnet out of scope |
| `markProcessing` and `recordSettlement` hashes recorded | Testnet: recorded, in `blockchain/README.md` and `03-03-SUMMARY.md` |
| Refund timing works on the 60 s deploy | Done on testnet by Piyush (`blockchain/README.md`) |
| Settling twice gives one settlement | Done on testnet: settled twice, one `Settled` event |
| QR outside the allowlist gets no quote | Done, passes on the deployed API |
| Every slip shows SIMULATED and `DEMO-` | On the app's demo screens. Check again with real receipts |
| One booking: offer, accept, dispute, ruling | Testnet: done through our API (dispute 261, court 8, ruling 1, seller paid). The refund case, 262, ruled 2 at 20:36: payer refunded |
| README states what is simulated, legal position, WORPT comparison | Done, facts checked against their sources on 26 Dec |
| Recorded backup of both flows | Not started |

## Judging
Read 26 Dec from https://chiangmai.devfolio.co/prizes (track details are in the page data) and the opening slides.

**Kleros: Build the AI Economy**, stacks on any main track. Prizes 1500, 900 and 600 USD.
- Theme: AI agents that hire, pay and trade with each other, with Kleros settling disputes.
- Only condition: Kleros does a real job, for example a ruling decides who gets paid. The brief requires neither mainnet nor a particular AI model, and says nothing on whether testnet is enough.
- Scored 25% each: use of Kleros (the ruling really changes what happens), creativity, usefulness, working demo (runs end to end).

**PayFi & RWA**: problem and real-world value 30%, implementation and usability 30%, innovation 20%, sustainability 15%, presentation 5%. Ties go to the first two.

**Eligibility first:** no fake features, data or results. Say what existed before and what was built this weekend.
