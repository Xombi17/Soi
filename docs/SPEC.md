# PromptPay PayFi + Protected Booking — Build Spec (FINAL, v4)

Written 26 Dec 2026. Hackathon ends **27 Dec 08:00 (+07)** (checked on the Devfolio schedule). Code freeze **07:00**.
This is the only spec. It replaces the PRD and all earlier specs where they differ.
Owners: **Varad** backend · **Shreysh** frontend · **Piyush** blockchain.

## 0. What changed from v3

| # | Change | Why |
| --- | --- | --- |
| 1 | Folders, branches and merge flow now match the repo | v3 described a different layout |
| 2 | QR parser lives in `shared/qr`, owned by frontend | Frontend and backend both claimed it |
| 3 | `Permit`, EIP-712 domain, events and API statuses are now defined | The three parts could not have matched |
| 4 | Settle retry follows the on-chain status | v3 retry got stuck on a `Processing` order |
| 5 | Booking has a `serviceTime`; the complaint window starts there | v3 could release money before the service happened |
| 6 | Payer bears the arbitration fee; no reimbursement | Fee is ETH, escrow holds USDC, and a full refund leaves no seller share |
| 7 | `extraData` uses `abi.encode(uint256 courtID, uint256 minJurors, uint256 disputeKitID)` with dispute kit `1` | KlerosCore reads three 32-byte words; the 2-word form leaves the dispute kit unset and the v3 packed form falls back to court 1. 3-word encoding checked on Arbitrum Sepolia and Arbitrum One (0.00081 ETH) |
| 8 | Agent script added after the core flows | The Kleros track is about AI agents |
| 9 | Bridge removed from scope; booking amount capped at 5 USDC | Bridge had no design; cap limits demo risk |

## 1. Product

Two products, one repo.

**Quick Pay** — a user scans a Thai PromptPay QR and pays in USDC on Optimism. A company then pays the merchant in THB. We simulate the THB payout (no merchant is paid). This is the PromptPay leg, not a WORPT clone: it is self-custodial, 0.4% spread instead of the competitor's 1.5% conversion fee (check before quoting), and refundable by the payer if the payout never happens.

**Protected Booking** — a tourist prepays a Chiang Mai booking (tour, scooter, room, cooking class) in USDC. The seller must accept, money is held until delivery, and the payer has 24 h to complain. A complaint opens a real Kleros dispute; the ruling moves the money (pay seller / refund payer / split).

Tracks: PayFi & RWA (main), Kleros: Build the AI Economy (second, combinable).
Team: Shreysh (FE), Varad (BE), Piyush (BC).
Legal: a prototype for Thailand's TouristDigiPay regulatory sandbox. It cannot launch today. It is not registered.

## 2. Hard facts (checked 26 Dec 2026)

| Fact | Value | Source |
| --- | --- | --- |
| Deadline | 27 Dec 08:00 (+07) | Devfolio schedule |
| Optimism USDC (native) | `0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85`, chain 10 | Circle |
| Arbitrum One USDC (native) | `0xaf88d065e77c8cC2239327C5EDb3A432268e5831`, chain 42161 | Circle / Arbitrum docs |
| KlerosCore Arbitrum One | `0x991d2df165670b9cac3B022f4B68D65b664222ea` | Kleros deployment addresses (contract code checked by RPC) |
| KlerosCore Arbitrum Sepolia | `0xE8442307d36e9bf6aB27F1A009F95CE8E11C3479`, chain 421614 | same |
| Court 34 Agentic Commerce Court | Arbitrum One, feeForJuror 0.00027 ETH, hidden votes, parent court 33 (ask the sponsor whether booking disputes fit its policy) | Kleros docs |
| Court 8 | same court on Sepolia testnet | kleros-x402 README |
| Cost per dispute | 3 jurors × 0.00027 ETH = 0.00081 ETH ≈ $1.26 at ETH $1,557 | agents.kleros.builders + Coinbase spot |
| Court speed | 275 disputes finalised, median 48 min to appeal period, fastest 18m48s | agents.kleros.builders (page shows a partial-read warning; treat as indicative) |
| WORPT fees | 1.5% conversion (incl. VAT), 1 USDC per withdrawal, QR payment 5 THB waived to 31 Mar 2028, 50 THB/mo after 3 idle months | worpt.com/fee (**not confirmed**: check in a browser before showing) |
| Sandbox | TouristDigiPay, SEC + BOT, licensed DA operators only | SEC news 11966, 18 Aug 2025 |

## 3. Frozen interfaces

Changing anything in section 3 needs all three people to agree. Change it here first.

```
frontend/            Shreysh  Next.js app: screens, wallet, camera, receipt
shared/qr/           Shreysh  EMVCo parser (tag 29, CRC16) used by frontend and backend
backend/             Varad    Next.js API-only app: routes, ChainClient, rate, Redis, payout sim, scripts/smoke.sh
shared/api/          Varad    request and response types
agent/               Varad    agent demo script
blockchain/          Piyush   Foundry: contracts, tests, deploy scripts
shared/contracts/    Piyush   ABIs (copied by script), addresses.json, EIP-712 types
```

Each folder under `shared/` is its own package with its own `package.json`: `@ethcm/qr`, `@ethcm/api`, `@ethcm/contracts`.

`shared/contracts/addresses.json`: per network: chain id, contract addresses, token address, court id. Keep a replaced address under `previous`. ABIs are copied from `blockchain/out` by a script and never edited by hand.

Feature flags, so a half-working feature can be switched off:

```
frontend:  NEXT_PUBLIC_QUICKPAY=off|mock|live
           NEXT_PUBLIC_BOOKING=off|mock|live
backend:   CHAIN_MODE=mock|live
```

`mock` means fixtures with no wallet and no contract; `live` means real.

### 3.1 Quick Pay contract — `PromptPayTreasury` (Optimism, chain 10)

```
enum Status { None, Paid, Processing, Settled, Refunded }

struct Quote {
 bytes32 orderId; // server-generated, unique
 address payer;
 bytes32 qrCommitment; // keccak256(salt, qrPayload) — salted, never the raw payload
 uint256 thbSatang; // quote amount, THB × 100
 uint256 tokenAmount; // USDC 6-dec units, <= 5e6
 uint256 expiry; // unix seconds, <= 2 minutes after signing
}

struct Permit {
  uint256 deadline;       // 0 = no permit, use existing allowance
  uint8 v; bytes32 r; bytes32 s;   // USDC permit for exactly q.tokenAmount
}

// EIP-712 domain: name "PromptPayTreasury", version "1", chainId, verifyingContract
// Type: Quote(bytes32 orderId,address payer,bytes32 qrCommitment,uint256 thbSatang,uint256 tokenAmount,uint256 expiry)

event PaymentReceived(bytes32 indexed orderId, address indexed payer, bytes32 qrCommitment,
                      uint256 thbSatang, uint256 tokenAmount, uint256 refundableAt);
event ProcessingStarted(bytes32 indexed orderId, uint256 processingAt);
event Settled(bytes32 indexed orderId, address indexed treasury, uint256 tokenAmount, bytes32 transRefHash);
event Refunded(bytes32 indexed orderId, address indexed payer, uint256 tokenAmount, address caller);

function orders(bytes32 orderId) external view returns
  (address payer, uint256 tokenAmount, uint64 refundableAt, uint64 processingAt, Status status);

function payPromptPay(Quote calldata q, bytes calldata sig, Permit calldata p) external
function markProcessing(bytes32 orderId) external // operator only
function recordSettlement(bytes32 orderId, bytes32 transRefHash) external // operator only
function refund(bytes32 orderId) external
```

- `payPromptPay`: caller == q.payer; EIP-712 sig from `quoteSigner`; `block.timestamp <= q.expiry`; status None; `tokenAmount <= 5e6`; `thbSatang > 0`. Sets `Paid`; `refundableAt = now + refundDelay`.
 Permit is optional: try permit; if it fails, continue when the allowance is already enough.
- `markProcessing`: only operator. Requires `Paid`. Sets `Processing`, `processingAt = now`. **The backend must not start the payout until this tx is confirmed.** From here the payer cannot refund.
- `[v3]` `recordSettlement`: only operator. Requires `Processing`. **Sets status to Settled, then `safeTransfer(tokenAmount, treasury)` in the same tx.** Emits `Settled(orderId, treasury, tokenAmount, transRefHash)`. Nothing is recorded unless the USDC moves.
- `[v3]` `refund`:
 - payer: `(Paid && now >= refundableAt)` **or** `(Processing && now > processingAt + processingTimeout)`;
 - operator: `Paid` or `Processing` at any time;
 - sets `Refunded`, transfers USDC to payer. Refunds are never paused.
- Constructor args: `usdc`, `treasury`, `quoteSigner`, `operator`, `refundDelay` (600 s; 60 s in the test deploy), `processingTimeout` (600 s).
- Owner: `setQuoteSigner`, `setOperator`, `setTreasury`, `setRefundDelay`, `setProcessingTimeout`, `pause` (new payments only).
- `transRefHash = keccak256(bytes(ref))`, for example of `DEMO-0001`.
- OpenZeppelin SafeERC20, EIP712, ReentrancyGuard.
- Tests (all required): bad sig · expired quote · wrong payer · reused orderId · over cap · settle before Processing reverts · settle twice → one settlement · early refund reverts · refund by stranger reverts · payer refund after refundDelay · refund during Processing reverts · refund after processingTimeout succeeds · settle after refund reverts · **settlement transfers USDC to treasury (balance check)**.

### 3.2 Protected Booking contract — `ProtectedBooking` (Arbitrum One; Sepolia as fallback)

```
enum Status { None, Offered, Accepted, Released, Disputed, Ruled, Refunded }

event BookingStatusChanged(bytes32 indexed bookingId, uint8 status);

function offer(bytes32 bookingId, address seller, uint256 amount, uint64 serviceTime,
               uint64 acceptDeadline, uint64 complaintWindow, bytes32 termsHash) external
function accept(bytes32 bookingId) external // seller
function release(bytes32 bookingId) external // payer, or anyone after complaintWindow
function dispute(bytes32 bookingId, string calldata evidenceUri) external payable // payer only
function rule(uint256 disputeID, uint256 ruling) external // arbitrator only
function cancel(bytes32 bookingId) external // payer, after acceptDeadline, if Offered
function bookings(bytes32 bookingId) external view returns (
    address payer, address seller, uint256 amount, uint64 serviceTime, uint64 acceptDeadline,
    uint64 complaintWindow, bytes32 termsHash, uint256 disputeId, uint256 ruling, uint8 status
)
```

- `bookings`: view getter in the field order above; `status` is the `uint8` enum index. Check `status` before treating `disputeId` or `ruling` as unset, because `0` is a valid value for both.
- `BookingStatusChanged(bookingId, status)`: emitted on every status change (offer, accept, release, dispute, rule, cancel).

- `offer`: payer transfers `amount` USDC in (approve first). `amount <= 5e6`; `acceptDeadline <= serviceTime`. Defaults: accept within 24 h, complaint window 24 h after `serviceTime`.
- `accept`: seller only; requires Offered and `now <= acceptDeadline` → `Accepted`.
- `release`: payer anytime after Accepted; or anyone when `now > serviceTime + complaintWindow` → `Released`: USDC → seller.
- `dispute`: payer only; requires Accepted and `now <= serviceTime + complaintWindow`; `msg.value >= arbitrator.arbitrationCost(extraData)`; calls `arbitrator.createDispute{value: cost}(3, extraData)`; refunds any ETH above the cost; status `Disputed`; stores disputeID; emits `DisputeRequest(arbitrator, disputeID, templateId)`.
- `rule`: only arbitrator. `numberOfChoices = 3`, choice 0 is "refuse to arbitrate".
 - `ruling 0 or 1` → pay seller in full;
 - `ruling 2` → refund payer in full;
 - `ruling 3` → split 50/50.
 - The payer always bears the ETH arbitration fee. Show this before they file.
 - emits `Ruled(bookingId, ruling, sellerPaid, payerPaid)`.
- `extraData = abi.encode(uint256(courtID), uint256(minJurors), uint256(1))` (three 32-byte words: court ID, minimum jurors, dispute kit `1` classic; **never** `encodePacked`): **court 34, 3 jurors on Arbitrum One** (0.00081 ETH); **court 8, 3 jurors on Sepolia**.
- Dispute template registered against the DisputeTemplateRegistry (One `0x0cFBaCA5C72e7Ca5fFABE768E135654fB3F2a5A2`, Sepolia `0xe763d31Cb096B4bc7294012B78FC7F148324ebcb`): title "Did the seller deliver the booking as described?", mapping returns amount, seller, termsHash, evidenceUri.
- **Interface version check (do this at BC-P0, 2 min):** the published `@kleros/kleros-v2-contracts` npm package declares `event DisputeRequest(IArbitratorV2 indexed _arbitrator, uint256 indexed _arbitratorDisputeID, uint256 _templateId)` (3 args), while the docs page shows a 5-arg version with `_externalDisputeID` and `_templateUri`. Import the interface from the installed package and let `forge build` tell you which one you have — do not hand-copy the event from the docs.
- **Timebox 90 min on template registration.** If it is not working, fork `kleros-x402` (MIT, deployed on Arbitrum Sepolia: escrow `0x3e1e17725899ce96AF5C95b9f95a9c74588cf622`, court 8, 3 jurors, 10-min dispute window) and wrap the booking flow around its operator instead.
- Tests: offer → accept → release · offer → cancel after deadline · release blocked before complaintWindow unless payer · dispute with insufficient fee reverts · dispute by non-payer reverts · rule(1/2/3) moves the right USDC · rule(0) pays seller · double dispute reverts.

### 3.3 API (Varad owns; frontend codes against these shapes from Phase 1)

```
POST /api/quote {qrPayload, thbAmount?, payer}
 -> {quote:{orderId,payer,qrCommitment,thbSatang,tokenAmount,expiry},
     merchant:{maskedId}, rate:{thbPerUsdc, source, spreadBps}, signature}

POST /api/settle {orderId, txHash}
 -> {status, receipt?:{ref:"DEMO-0001", thb, usdc, rate, txHash, transRefHash}}

GET  /api/order/:id -> {status, receipt?}
     status: "quoted"|"paid"|"processing"|"settled"|"refunded"

POST /api/booking {itemRef, seller, amountUsdc, serviceTime, acceptMinutes?, complaintMinutes?}
 -> {bookingId, termsHash, termsUri, serviceTime, acceptDeadline, complaintWindow}
GET  /api/booking/:id -> {status, disputeId?, ruling?, txHashes:[]}
     status: "none"|"offered"|"accepted"|"released"|"disputed"|"ruled"|"refunded"
GET  /api/booking/:id/terms -> the terms text that termsHash covers
POST /api/booking/:id/evidence {text} -> {evidenceUri}
POST /api/booking/:id/dispute {evidenceUri} -> {arbitrationCost, extraData, tx:{to,data,value,chainId}}

GET  /api/health -> {ok, chain, contract, mode}

Errors: HTTP 4xx/5xx with {error:{code, message}}
codes: BAD_QR, NOT_ALLOWED, QUOTE_EXPIRED, OVER_CAP, TX_NOT_FOUND, BUSY, CHAIN_ERROR
```

- All ids are random `bytes32` hex. Amounts in `quote` are decimal strings.
- Frontend sends `offer`, `accept`, `release`, `cancel` and `dispute` transactions from the user's wallet.
- Server re-parses the QR with `shared/qr` and re-checks the CRC (tag 29 only, currency 764).
- Rate: public THB/USDC source, cached, +40 bps spread; fixed fallback rate; response says which was used.
- `POST /api/settle` follows the **on-chain status**, so every retry is safe:
 1. verify the receipt: chain 10, our contract, `PaymentReceived` matching order and amount;
 2. take Redis lock `order:<id>:settle` (SET NX EX 150); if held, return the current status;
 3. read `orders(orderId)`. `Settled` or `Refunded`: return it. `Paid`: send `markProcessing` and wait for it to be mined; if it fails, stop with no payout. `Processing`: continue;
 4. run the simulated payout once: store `payout:<orderId>` with SET NX and reuse the stored `DEMO-%04d` ref on every retry;
 5. send `recordSettlement(orderId, transRefHash)`;
 6. release the lock and return the receipt.
- Set the route's maximum duration on Vercel high enough for two transactions, and check the plan's limit.
- A real bank version needs more: a refund after `processingTimeout` could follow a completed payout. The mock payout makes this harmless now.
- Allowlist: quote and booking accept only the team's QR codes and sellers.
- Keys: `QUOTE_SIGNER_KEY`, `OPERATOR_KEY`, RPC URLs, Redis. Operator key differs from deployer key. Never committed.

### 3.4 Receipt rules

- Large "SIMULATED: no money was sent" across the slip, visible in a screenshot.
- Ref format `DEMO-0001` (`DEMO-` prefix, sequential). No Mini-QR, no bank logo or bank name, no realistic `transRef`. If a QR is needed, it encodes a plain text "demo" string, not a Slip Verify payload.
- Never show the slip to a merchant as payment.

## 4. Work split

| Person | Stream | Git branch | GSD workstream | Folders |
| --- | --- | --- | --- | --- |
| Varad | Backend | `varad` | `backend` | `backend/`, `shared/api/`, `agent/` |
| Shreysh | Frontend | `shreysh` | `frontend` | `frontend/`, `shared/qr/` |
| Piyush | Blockchain | `piyush` | `blockchain` | `blockchain/`, `shared/contracts/` |

This split holds for the first build. Later the team may swap or share folders; record the change in `AGENTS.md` first.

### 4.1 Piyush: blockchain

| Phase | Window | Deliverable | Done means |
| --- | --- | --- | --- |
| 1 | 14:00-15:00 | Foundry project, interfaces from section 3, `addresses.json`, `foundry.toml` | `forge build` clean |
| 2 | 15:00-18:30 | `PromptPayTreasury` and all tests in 3.1 | `forge test` green (14 tests) |
| 3 | 18:30-22:00 | Deploy to Optimism Sepolia, then mainnet; verify; export ABI | code on both; `addresses.json` updated; team keys set |
| 4 | 22:00-03:30 | `ProtectedBooking`, tests, dispute template, on Arbitrum Sepolia | tests green; one court 8 dispute visible on the testnet dashboard |
| 5 | 03:30-05:00 | If the sponsor confirms: Arbitrum One, court 34 | dispute id recorded |

### 4.2 Varad: backend

| Phase | Window | Deliverable | Done means |
| --- | --- | --- | --- |
| 1 | 14:00-15:00 | App scaffold, `shared/api` types, `ChainClient` and mock, `/api/health` | health returns the mode |
| 2 | 15:00-18:30 | All routes on the mock client: quote, settle, order, booking, dispute; rate; receipts; allowlist | `backend/scripts/smoke.sh` passes on mock |
| 3 | 18:30-22:30 | Real Optimism client, settle sequence, Redis lock, deploy to Vercel | one real payment reaches `Settled` |
| 4 | 22:30-03:00 | Booking routes on Arbitrum, evidence, ruling poller | dispute tx confirmed; ruling shows |
| 5 | 03:00-05:00 | Retry and failure states, then agent script | restart mid-`Processing` gives no double payout; agent files a testnet dispute |

### 4.3 Shreysh: frontend

| Phase | Window | Deliverable | Done means |
| --- | --- | --- | --- |
| 1 | 14:00-15:00 | App scaffold, route map, `shared/qr` parser with tests (**backend needs it in phase 2**) | parser passes on 5 real Thai QR payloads |
| 2 | 15:00-18:30 | All screens on fixtures, including failure states | click-through demo with no wallet or network |
| 3 | 18:30-22:30 | WalletConnect, real pay flow, camera/upload/paste, receipt, test QR generator | pays the deployed contract on the demo phone |
| 4 | 22:30-03:00 | Booking screens live, dispute status, ruling screen, evidence | shows Disputed to Ruled with the split |
| 5 | 03:00-05:00 | Mobile polish, empty and error states | no dead buttons |

### 4.4 Merge and rollback

- Each person works only on their own branch and folders. Merges go **one person at a time**: your branch → pull request → `mergedTest` → test → pull request → `main`.
- Merge at the end of each phase. Before starting, run `git merge origin/main`. Merge commits only, no rebase or squash.
- After merging, tag it: `merge/<workstream>-p<N>`.
- Rollback: `git revert -m 1 <merge commit>` on a branch, then merge that through the same path.
- Contract rollback is a config change: point back to the previous address.
- A merge must pass what exists so far: `forge test`, `smoke.sh`, `pnpm -r build`, one click-through.
- Dependencies: each app installs into its own `package.json`. For a `pnpm-lock.yaml` conflict see `CONTRIBUTING.md`.

### 4.5 Funds (before 18:00)

Optimism: ETH and USDC for deploy and demo. Arbitrum (testnet first; One if used): ETH for gas and arbitration fees, and USDC for bookings. Testnet USDC from the Circle faucet.

### 4.6 Checkpoints

| Time | What is true | If not true |
| --- | --- | --- |
| 18:30 | contract tests green; mock API done; screens on mock | cut booking screens from the demo, cut permit |
| 22:30 | real payment end to end, recorded | record the video on mock, keep live for stage |
| 03:30 | testnet dispute created; booking flow live | demo Quick Pay only; show the created case |
| 05:00 | court 34 dispute (if allowed) | use Sepolia court 8 and say so |
| 07:00 | frozen; README, video and submission done | submit what passes at 07:30; deadline 08:00 |

## 5. Road map of states

```
QUICK PAY (Optimism mainnet, native USDC)
 None --payPromptPay--> Paid --(operator) markProcessing--> Processing --(operator) recordSettlement [USDC -> treasury]--> Settled
 \--(payer, after refundDelay)--> Refunded
 \--(operator, anytime)--> Refunded
 Processing --(payer, after processingTimeout)--> Refunded

PROTECTED BOOKING (Arbitrum One, court 34)
 None --offer--> Offered --accept--> Accepted --release--> Released (USDC -> seller)
 Accepted --dispute(fee)--> Disputed --Kleros ruling--> Ruled (pay / refund / split)
 Offered --cancel, after acceptDeadline--> Refunded
```

## 6. What is trustless and what is not

Say: "If the operator does nothing, the payer takes the money back without asking us."
Do not say the operator cannot take funds. The contract cannot verify a bank transfer; `recordSettlement` moves funds on the operator's word. That leaves a public record, not a guarantee.
Protected Booking disputes are real (court 34 on Arbitrum One). The THB payout is simulated.

## 7. Not checked / open questions for the Kleros sponsor (ask in hour one)

1. Does a court-34 ruling on Arbitrum One count, or is testnet (court 8) accepted? This decides BC-P4.
2. Is a court-34 dispute eligible for the track if the template is custom? (It is registered in our constructor.)

## 8. Acceptance checks before 07:00

- [ ] A real USDC payment on Optimism reaches `Settled`, visible on the explorer; treasury balance increased.
- [ ] `markProcessing` + `recordSettlement` tx hashes recorded; `recordSettlement` moves USDC in the same tx.
- [ ] Payer refund after the timer works on a 60-second test deployment; refund during Processing reverts; refund after processingTimeout works.
- [ ] Calling settle twice produces one settlement and one payout record.
- [ ] QR outside the allowlist gets no quote.
- [ ] Every slip shows SIMULATED + `DEMO-0001`; no Mini-QR, no bank name.
- [ ] One Protected Booking: offer → accept → dispute → ruling (court 8 or 34, state which) → funds moved per ruling.
- [ ] README states what is simulated, what is testnet, the legal position, and the WORPT comparison with a link to the fee page.
- [ ] A recorded backup of both flows exists.
