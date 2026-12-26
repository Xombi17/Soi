# PromptPay PayFi: build spec

Written 26 Dec 2026, about 13:45 (+07). Demo deadline: **27 Dec 09:00 (+07)**.
Source: PRD v2 (Treasury Model), https://docs.google.com/document/d/10icnyia0-F2f9GICp7eSlITpvgOz_15B/edit
Where this spec and the PRD disagree, this spec records the later decision.

## 1. Product

A user scans a Thai PromptPay QR code and pays in USDC on Optimism. A company then pays the merchant in THB.
**In the hackathon build the THB payout is simulated. No merchant is paid.**

This is a prototype for a regulatory sandbox. It cannot launch in Thailand today (section 9).

- Tracks: PayFi & RWA (main), Kleros "Build the AI Economy" (second).
- Team: three developers.
- Mandatory deliverables (team's statement): verified mainnet contract, public repo, demo video, live stage demo.

## 2. Changes from the PRD

| Topic | PRD | Decision |
|---|---|---|
| QR data | Only `qrHash` reaches the system | Phone sends QR text to a quote API. The contract accepts only a signed quote |
| Funds | "Escrow/treasury" | Escrow. User can self-refund after 10 minutes |
| Token | USDC or USDT | Native USDC only: `0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85` |
| Backend | Go/Node event listener | Vercel serverless functions; the phone reports the tx hash |
| State | Not specified | Upstash Redis |
| Bridge | Relay/Across, includes Solana | Relay widget, EVM chains only |
| Order ID | `uint256` | `bytes32`, created by the server |
| Slip | Looks like a bank slip | Marked as simulated |
| Thai company | Stated as existing | Not registered. Say "planned" |

## 3. Flow

1. User opens the web app in Chrome on the phone and connects a wallet with WalletConnect.
2. Optional: user bridges funds to Optimism in the Top Up tab.
3. User scans the QR (camera, image upload or pasted text).
4. App parses it. Only EMVCo tag 29 is accepted. Currency must be 764 (THB). If the QR has no amount, the user types one.
5. App calls `POST /api/quote`. Server returns a signed quote, valid for 2 minutes.
6. User signs a USDC permit, then sends `payPromptPay`.
7. App calls `POST /api/settle` with the tx hash.
8. Server verifies the on-chain event, runs the simulated payout, and calls `recordSettlement`.
9. App shows the receipt.

## 4. Contract: `PromptPayTreasury` (Optimism mainnet)

Order states: `None → Paid → Settled` or `Paid → Refunded`.

| Function | Caller | Rules |
|---|---|---|
| `payPromptPay(quote, sig, permit)` | the payer named in the quote | Valid EIP-712 signature from `quoteSigner`; quote not expired; `orderId` unused; `tokenAmount <= 5e6` |
| `recordSettlement(orderId, transRefHash)` | operator | Status `Paid`; before `refundableAt`; sends USDC to treasury |
| `refund(orderId)` | payer after `refundableAt`; operator at any time | Status `Paid`; USDC goes only to the payer |

- Quote fields: `orderId, payer, qrCommitment, thbSatang, tokenAmount, expiry`.
- `refundableAt` = payment time + 10 minutes. Set the delay in the constructor so a test deployment can use 60 seconds.
- `qrCommitment = keccak256(salt, qrPayload)`, random salt per order. An unsalted hash of a phone number can be guessed by brute force.
- Events: `PaymentReceived`, `Settled`, `Refunded`.
- Owner can change `quoteSigner`, operator and treasury, and pause new payments. Refunds are never paused.
- Use OpenZeppelin `SafeERC20`, `EIP712`, `ReentrancyGuard`. If `permit` fails, continue when the allowance is already enough.
- Tooling (assumption): Foundry. Verify on Optimistic Etherscan.

Required tests: bad signature, expired quote, wrong payer, reused `orderId`, over cap, settle twice, settle after deadline, early refund, refund by a stranger, settle after refund.

## 5. Backend (Next.js API routes on Vercel)

| Route | Input | Result |
|---|---|---|
| `POST /api/quote` | `qrPayload, thbAmount, payer` | Parsed merchant (masked), rate, signed quote |
| `POST /api/settle` | `orderId, txHash` | Order status and receipt |
| `GET /api/order/[id]` | | Order status and receipt |

- The server parses the QR and checks the CRC again. It does not trust the phone's parsing.
- Rate: public THB/USDC source, cached briefly, plus 0.4% spread. Fixed fallback rate if the source fails. Show which one was used.
- `settle` checks the receipt: chain 10, our contract address, matching `orderId` and amounts. It can be called again safely.
- A Redis lock (`SET NX` with expiry) stops two calls from paying one order.
- Do not start a payout less than 3 minutes before `refundableAt`. With a real bank, a payout followed by a refund loses money.
- If the app is closed, a "Retry settlement" button on the order page calls `settle` again. The phone keeps `orderId` and tx hash in local storage.
- Secrets in Vercel environment variables only: `QUOTE_SIGNER_KEY`, `OPERATOR_KEY`, RPC URL, Redis. Use a different key from the deployer. Never commit keys.
- **Allowlist:** `quote` accepts only the team's QR codes or wallets. Without this, a stranger could pay real USDC for a payout that never happens.

## 6. Frontend

One clean flow, English, mobile first. Two tabs: **Pay** and **Top Up**.

- Screens: scan, review (THB, USDC, rate, quote countdown, fee comparison), signing, live status, receipt.
- Required failure states: unsupported QR, expired quote, wrong network, not enough USDC or gas, rejected signature, settlement failed with refund countdown, refund done.
- Include a test QR generator.
- Top Up: Relay widget, destination fixed to native USDC on Optimism. Check the current Relay docs before building.
- A bridged user also needs a little ETH on Optimism for gas. Handle or state this.

### Receipt rules (required)

- Large "**SIMULATED: no money was sent**" across the slip, visible in screenshots.
- Reference starts with `TEST`.
- The QR on the slip encodes a plain "simulated" message, not a bank Slip Verify payload.
- No bank names or logos.
- Demo scans only a team-owned or generated QR. Never show this slip to a merchant as payment.

## 7. Kleros and agent track

**Kleros version 2 runs on Arbitrum.** The mainnet escrow on Optimism stays unchanged.

- Separate contract `DisputablePromptPay` on Arbitrum Sepolia, implementing `IArbitrableV2`, with a mock USDC.
- Difference from mainnet: after settlement, funds wait in a dispute window. The payer can dispute and pay the arbitration fee. The ruling decides who receives the funds.
- Agent demo: a script with its own wallet requests a quote for a QR, pays, checks the receipt, and disputes when the simulated payout is marked as failed.
- Demo shows the dispute being created. Do not promise a live ruling.
- Say clearly that this part is on testnet.

Unchecked, verify first: Kleros sponsor rules for this hackathon (testnet allowed?), current V2 contract addresses and fees on Arbitrum Sepolia (https://docs.kleros.io). Ask the Kleros sponsor in the first two hours. Alternative if they require Optimism: Reality.eth with Kleros' cross-chain arbitration proxy, which is considerably more work.

## 8. What is trustless, and what is not

Say: "If we do nothing, you take your money back yourself. No merchant ID is published in readable form."

Do not say the operator cannot take funds. The contract cannot check a bank transfer, so the operator can record a false settlement. That would leave a public record, but the funds would be gone. Proving the bank slip on-chain is future work.

## 9. Legal position and pitch claims

Thailand's SEC banned digital asset business operators from supporting crypto as a means of payment in 2022, and widened the ban in 2024. Regulatory sandboxes are the exception.
Source (law firm summary, not the legal text): https://mahanakornpartners.com/overview-of-the-new-sec-rules-on-using-digital-assets-as-a-means-of-payment-and-sandbox-program-guidelines/

- Pitch: "A prototype for a regulatory sandbox. It cannot launch today. The path is to apply with a licensed partner."
- Remove the PRD claim that a dealer or broker license and 5M THB capital enable this.
- WORPT comparison: verify each figure before showing it. A 1.5% conversion fee appears in public posts; THB 5 per scan, the Ethereum L1 claim and "users must bridge" were not checked.
- "About 0.4%" is our quoted spread in a demo, not a proven cost.

## 10. Schedule

| By | Done means |
|---|---|
| 26 Dec 15:00 | Funds on Optimism (ETH and about $20 USDC); Vercel, Upstash, WalletConnect, RPC and Etherscan keys; ABI, quote format and API shapes frozen; Kleros question asked |
| 18:00 | Contract tested, deployed, verified; `quote` and `settle` work against it |
| 21:00 | One real payment end to end on the demo phone |
| 00:00 | Receipt, failure states, refund, bridge tab |
| 03:00 | **Checkpoint.** Core flow reliable. Apply cuts if not |
| 05:00 | Kleros contract and agent demo |
| 06:00 | Record a full successful run and keep the tx links |
| 08:00 | README and submission done; code frozen |

| Owner | Work |
|---|---|
| Dev 1 | Mainnet contract and tests; then `DisputablePromptPay` |
| Dev 2 | UI, scanner, wallet, receipt, bridge |
| Dev 3 | API routes, rate, Redis, simulated payout; then agent script |

Test the camera and WalletConnect signing on the real demo phone before 18:00.

**Cut order** (proposed; the team agreed all four can go): 1. bridge widget (link out), 2. permit (approve then pay), 3. live rate (fixed, labelled), 4. camera (upload or paste).
**Open decision:** Kleros was not in the agreed cut list. Recommendation: drop it first if the core flow is not reliable at 03:00.

## 11. Acceptance checks

- A real USDC payment on Optimism mainnet reaches `Settled`, visible on the explorer.
- A forced failed payout lets the payer refund after the timer (show on a 60-second test deployment).
- Calling `settle` twice produces one settlement.
- A QR outside the allowlist gets no quote.
- Every slip shows the simulated mark.
- README states what is simulated, what is on testnet, and the legal position.
- A recorded backup exists.

## 12. Demo script (3 minutes)

| Time | Content |
|---|---|
| 0:00–0:30 | Problem and checked WORPT comparison |
| 0:30–1:30 | Scan team QR, review, pay, show explorer |
| 1:30–2:05 | Settlement and marked receipt; refund path |
| 2:05–2:35 | Agent pays and opens a Kleros dispute (testnet) |
| 2:35–3:00 | What is simulated, legal status, sandbox path |

## 13. Not checked

- Official submission deadline, judging criteria and any mainnet requirement were not found on the Devfolio pages read. 09:00 comes from the PRD. Confirm with organizers.
- Prize pages read: https://chiangmai.devfolio.co/ (PayFi & RWA 3,000 USDT; Kleros 3,000 USDT, combinable).
