# Demo script — Soi (ETHChiangMAi 2026)

Last updated: 27 Dec 2026, 03:40 (+07). Run time: about 4 minutes.
Main order: **262 (refund) → 265 (agent refund) → 261 (seller wins)**; Quick Pay at the end if there is time.

## Before the demo

Start the read-only flow monitor from the repository root:

```bash
python3 -m http.server 4173 --bind 127.0.0.1
# open http://127.0.0.1:4173/blockchain/flow-gui/
```

Have these tabs open:

1. **Flow monitor:** `http://127.0.0.1:4173/blockchain/flow-gui/`
2. **Website (live on testnets):** `https://ethchiangmai.vercel.app/demo` and `/live` need no login. To show the wallet, log in beforehand with a verified account and finish the traveller check once.
3. **API health:** `https://ethchiangmai-api.vercel.app/api/health`
4. The transaction links in [Demo evidence](#demo-evidence) below.

Do a hard refresh of the flow monitor. It reads Optimism Sepolia and Arbitrum Sepolia public RPCs directly and has an automatic backup RPC. At 22:36 (+07) it showed:

- Quick Pay: **6 orders** — 4 settled, 2 refunded.
- Protected Booking: **5 bookings** — 4 ruled, 1 released.
- Disputes **260, 261, 262 and 265 all ruled** (rulings 0, 1, 2, 2). All **13 contract settings match**.

Read the live sentence on the page rather than memorising counts — they can change.

### Facts to keep straight

- **Testnets only.** No mainnet deployment. No real THB payout.
- **We ran both test wallets (payer and seller) in every booking and payment shown.** Kleros and the contracts determined and executed the outcomes; we did not choose the rulings or write the payouts.
- **Kleros court 8 on testnet, where an AI juror (`0x2453…d8C6`) cast all three votes in disputes 260, 261 and 262.** The contract maps ruling 0 or 1 to seller-paid, 2 to payer refund, 3 to split.
- The agent is **“an autonomous agent that follows fixed rules”** — it is **not an AI model**. Its rules live in code.
- **Simulated:** THB merchant payouts, `DEMO-####` receipts and the traveller check (nobody's identity is verified; only a simulated outcome word is stored). **No real KYC or AML:** no identity, sanctions, PEP, wallet-risk, or transaction-monitoring checks are performed; testnet block-list and limit controls are demo-only (see `docs/AML-DEMO.md`). tUSD is our own test token: never call it USDT. **Real on testnet:** USDC escrow/refunds, Kleros Court 8 rulings, and the contract executing those rulings.

## Opening (15 seconds)

> “A tourist scans a Thai PromptPay QR and pays USDC on Optimism; the baht payout is simulated in this hackathon build. For Chiang Mai bookings, USDC is held in escrow on Arbitrum Sepolia until the service is delivered — or until Kleros court 8 decides who gets it. Everything here is testnet. Both the payer and seller wallets are ours; the Kleros rulings and contract payouts are real testnet activity.”

Point at the two maps on the flow monitor. Then move to **Disputes**.

## 1. Dispute 262 — the tourist gets their money back (about 75 seconds)

Point at **dispute 262** in the Disputes table (Ruled — “Payer was refunded”). Open the **Ruled** transaction link.

> “First, a refund case. A tourist escrows **0.10 USDC** for a Chiang Mai booking. The seller accepts. The service time passes and the booking is not delivered. The tourist files a refund claim and evidence; the seller’s own statement from the seller test wallet also confirms non-delivery.
>
> **Kleros court 8 on testnet, where an AI juror cast all three votes — ruling 2, refund the payer.** The contract executed the ruling: **0.10 USDC went back to the tourist**, the seller received 0.00. This is real testnet USDC moving because of a Kleros ruling.
>
> As with every case today, we ran both test wallets — the payer and the seller. The ruling came from Kleros and the payout was executed by the contract.”

**Proof:** ruling tx `0x8e97e5ce…598e2` — ruling 2, seller paid 0, payer paid 100,000 raw USDC (0.10). Payer received it.

## 2. Dispute 265 — the agent does it by itself (about 75 seconds)

Point at **dispute 265** in the Disputes table (Ruled — “Payer was refunded”). Open the **Ruled/payout** transaction link.

> “Second, the agent. This is an **autonomous agent that follows fixed rules**. It is **not an AI model** — there is no LLM in the decision path. Its rules are in code:
>
> - service delivered: yes → release the money to the seller;
> - service delivered: no → file a Kleros dispute and submit evidence asking for a full refund;
> - missing, repeated or contradictory report → stop and sign nothing.
>
> Every transaction it signs is checked against three fixed rules: Arbitrum Sepolia chain 421614, the known contracts, and at most 1 USDC and 0.002 ETH of value per run.
>
> At 20:12 (+07) it booked the Doi Suthep sunrise tour for **1 USDC** through our API, approved USDC and offered the booking. The seller’s accept was sent in the same run with our test seller key. It waited until the service time passed, read the report — ‘Provider arrived: no; Service delivered: no’ — and at 20:17 it filed **dispute 265** and submitted its evidence. Nobody signed in between.
>
> The agent used our payer test wallet and the accept used our seller test wallet; both test wallets are ours.”

**Result (final at 22:12:18 +07):** Kleros Court 8 ruled **2 — the payer was refunded 1.00 USDC**. The contract's Ruled transaction returned the full 1.00 USDC escrow to the agent's payer wallet; the seller received 0.00.

**Proof:** ruling/payout tx `0x292e99131c4900dbb1b70515272b483e7ba878cc0e928efade8616feca61df1e` (block `341250768`, 22:12:18 +07) — ruling 2, seller paid 0, payer paid 1,000,000 raw USDC (1.00), with the USDC Transfer from ProtectedBooking to payer `0x86C239…aFe1`. Booking `0x3d401894…8fea`; dispute tx `0x663d6018…b96a`; agent evidence tx `0xfe1cbd40…6d60`; seller statement tx `0xa662d56d…3731`. The dispute was filed and both evidence statements were submitted from the payer and seller test wallets.

## 3. Dispute 261 — the seller wins when the claim has no proof (about 50 seconds)

Point at **dispute 261** (Ruled — “Seller was paid”). Open the **Ruled** transaction link.

> “Third — Kleros is not a refund button. A **1.00 USDC** booking went through our live backend API. The payer claimed a problem, but there was no proof beyond the claim. **Kleros court 8 on testnet, where an AI juror cast all three votes, ruled 1 — the seller wins**, and the contract paid the seller the full **1.00 USDC**.
>
> Again, we ran both test wallets. The payer did not automatically get a refund; Kleros decided, and the contract followed the ruling.”

**Proof:** ruling tx `0xae7aee96…da13` (ruling 1; seller paid 1.00 USDC). Backend booking id `0x2f269ab9…fc756`.

## Quick Pay (optional, 20–30 seconds)

If there is time, point at the Quick Pay map (6 orders: 4 settled, 2 refunded).

> “Quick Pay is the first half: scan a Thai PromptPay QR, receive an EIP-712-signed quote, and pay USDC on Optimism Sepolia. If settlement does not happen, the payer can take the USDC back on-chain after the timer. We verified both refund paths on a 60-second test deployment. The THB payout is simulated. The website and the API both run on these test networks.”

## Optional: testnet AML-style demo controls (60 seconds)

> “These are demo-only testnet controls, not real KYC or AML. The simulated traveller check is now enforced by the backend when `AUTH_REQUIRED=on`; bridge amounts are capped at 0.01 ETH per transaction and 0.02 ETH per wallet/account per day; a static demo block list rejects listed addresses; and an admin-only audit log records allowed, blocked, pending and paid events. No real identity, sanctions or transaction-monitoring service is involved.”

Show: `/bridge` → `/verify` redirect for a new account; `0.02` input rejected; blocked address message; `GET /api/admin/audit` with the admin key. Details and exact commands are in `docs/AML-DEMO.md`.

## Close (15 seconds)

> “That’s Soi: testnet USDC, real Kleros rulings, and an autonomous agent that follows fixed rules. No mainnet, no real THB payout and no bank connection. The site, API, repository and contract addresses are in the README; the flow monitor stays on screen and refreshes itself. Questions?”

## Backup plan

- **Flow monitor empty or RPC down:** reload; it tries the backup RPC automatically. If both fail, it keeps the last snapshot and marks it “Not updating”. If the page never loaded, open the Arbiscan links from [Demo evidence](#demo-evidence) and `blockchain/README.md`.
- **Page server stopped:** run `python3 -m http.server 4173 --bind 127.0.0.1` from the repo root again.
- **265 has already ruled:** the Ruled/payout row is in the evidence table below and on the monitor.
- **No wallet transaction is needed for this demo.** Everything is read-only; do not touch the treasury keys or the shared payer wallet during the demo.

## Demo evidence

### Protected Booking disputes — Arbitrum Sepolia, Kleros Court 8

Contract: [`0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e`](https://sepolia.arbiscan.io/address/0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e) · USDC: `0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d` · Template 216.

| Case | What it shows | Booking | Ruling | Payout | Key transaction |
| --- | --- | --- | --- | --- | --- |
| **262** | Tourist refunded | `0x2685f9ab…21266d` | **2** | Seller 0, payer **0.10 USDC** | [Ruled tx](https://sepolia.arbiscan.io/tx/0x8e97e5cef5faf02c850fee986d0c959d601037ee621db370e75dffafc06598e2) |
| **265** | Agent files by itself; ruling 2 — refund the payer | `0x3d401894…aa8fea` | **2** | Seller 0, payer **1.00 USDC** | [Ruled/payout tx](https://sepolia.arbiscan.io/tx/0x292e99131c4900dbb1b70515272b483e7ba878cc0e928efade8616feca61df1e) |
| **261** | Seller wins, claim had no proof | `0x2f269ab9…fc756` | **1** | Seller **1.00 USDC**, payer 0 | [Ruled tx](https://sepolia.arbiscan.io/tx/0xae7aee96051c1447cea7d48126b249890a57d100b124a5de16621c2612f4da13) |
| **260** | AI juror voted to refuse (evidence had no booking terms); seller paid | `0x48a5b6f9…506c6` | **0** | Seller **0.10 USDC**, payer 0 | [Ruled tx](https://sepolia.arbiscan.io/tx/0x20a83f06267617e7180124d380be1d38eecd6c42dca052e60e45fa8a7b88cf22) |

For disputes 260, 261 and 262, Kleros court 8 on testnet, where an AI juror (`0x2453…d8C6`) cast all three votes.

265 filing: [dispute tx](https://sepolia.arbiscan.io/tx/0x663d601850a8628f4a7bc6197c108164fc673d1d9c9224847bf0aab536d1b96a) · [agent evidence tx](https://sepolia.arbiscan.io/tx/0xfe1cbd403d465ef908d4d129e9b0bfed548694d79d9dbabc7166bf08c5526d60) · [seller statement tx](https://sepolia.arbiscan.io/tx/0xa662d56d0a86a14da0914b8a8b84eec5ad94e99871809b61d93b14fe56743731).

Full transaction lists: `blockchain/README.md`. API status for 261 and 265: `https://ethchiangmai-api.vercel.app/api/booking/<bookingId>`.

### Quick Pay

- Contract: [`PromptPayTreasury` on Optimism Sepolia](https://sepolia-optimism.etherscan.io/address/0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0) (`0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0`)
- USDC: `0x5fd84259d66Cd46123540766Be93DFE6D43130D7`
- Live API health: `https://ethchiangmai-api.vercel.app/api/health`
- Deploy, payment, settlement and refund-timing transactions: `blockchain/README.md`.

## Q&A cheat sheet

| Question | Answer |
| --- | --- |
| Is the THB payout real? | **No.** THB payouts are simulated; receipts say `SIMULATED: no money was sent` and use `DEMO-####`. Testnet USDC and Kleros rulings are real. |
| Are the agent and the users AI? | The agent is an **autonomous agent that follows fixed rules in code** — not an AI model. Both payer and seller wallets are our test wallets; no third-party users. |
| Are these real Kleros cases? | Yes — Kleros court 8 on testnet on Arbitrum Sepolia, where an AI juror cast all three votes in 260–262. All four disputes have final rulings: 260 = 0, 261 = 1, 262 = 2, 265 = 2 (the agent's case refunded the payer 1.00 USDC). |
| Why not mainnet? | Mainnet is out of scope. This is an unlicensed prototype for the use case of Thailand's TouristDigiPay sandbox; a production launch needs a licensed partner and compliance. |
| Why did 260 and 261 both pay the seller? | The contract maps rulings 0 and 1 to seller-paid, 2 to payer refund, 3 to split. In 260 the AI juror voted to refuse because the evidence had no booking terms (ruling 0, which the contract pays to the seller); 261 was ruling 1 on the merits. |
| What is actually on chain? | USDC custody/transfers/refunds on Optimism Sepolia and Arbitrum Sepolia, Kleros arbitration-fee payment, Court 8 rulings, and escrow payouts. |
