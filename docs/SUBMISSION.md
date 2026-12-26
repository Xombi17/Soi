# Devfolio submission draft — Soi

Draft updated 27 Dec 2026, 03:40 (+07).
Open item before submitting: add the video URL. All four disputes are final; dispute 265 ruled 2 at 22:12:18 +07 (payer refunded 1.00 USDC). The demo script is in [`DEMO_SCRIPT.md`](DEMO_SCRIPT.md).

## Form fields

- **Project name:** Soi — PromptPay PayFi & Protected Booking
- **Tagline:** Scan Thai PromptPay QRs and pay in USDC on Optimism; protect Chiang Mai bookings with on-chain escrow and real Kleros rulings.
- **Tracks:** PayFi & RWA (main); Kleros: Build the AI Economy (sponsor track, combinable)
- **Team:** Piyush — Blockchain · Varad — Backend · Shreysh — Frontend
- **Website:** https://ethchiangmai.vercel.app (live on testnets). No login or wallet needed: https://ethchiangmai.vercel.app/demo and https://ethchiangmai.vercel.app/live. The wallet, payments and bookings need a free account.
- **Live testnet API:** https://ethchiangmai-api.vercel.app · [health](https://ethchiangmai-api.vercel.app/api/health)
- **Code:** https://github.com/Xombi17/ETHCHiangMAi
- **Contracts:** [ProtectedBooking on Arbitrum Sepolia](https://sepolia.arbiscan.io/address/0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e) · [PromptPayTreasury on Optimism Sepolia](https://sepolia-optimism.etherscan.io/address/0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0)
- **Video:** [link to be added — human screen recording still needed]

## Description

### What it is

**Soi** is a two-product testnet prototype built at ETHChiangMai 2026: **Quick Pay** and **Protected Booking**, sharing a TypeScript monorepo and Foundry contracts.

**Quick Pay** lets a tourist scan a Thai PromptPay EMVCo QR code and pay in USDC on Optimism. The frontend and backend validate the QR, the API signs an EIP-712 quote capped at 5 USDC with a 0.4% spread, and `PromptPayTreasury` receives USDC. The operator marks processing, records settlement and sends USDC to the treasury in the same transaction. If settlement does not happen, the payer can call `refund` on-chain after a timer, without asking the operator. The merchant's THB payout is simulated; no bank is paid.

**Protected Booking** lets a tourist prepay for a Chiang Mai booking in USDC on Arbitrum Sepolia. The seller must accept before the deadline; otherwise the payer can cancel for a refund. After the service time, the payer can release the money, or dispute it through a real Kleros v2 Court 8 dispute. The contract executes the ruling: 0 or 1 pays the seller, 2 refunds the payer, and 3 splits the escrow. Fees are paid by the payer and escrow is capped at 5 USDC per booking.

### Why it matters

Thailand's TouristDigiPay sandbox is about converting a foreign tourist's digital assets into baht for local spending, with licensed operators. Existing incumbent WORPT charges a 1.5% conversion fee and runs through a custodial app (fee checked on `worpt.com/fee` on 26 Dec 2026). Our prototype explores a self-custodial PromptPay leg with a 0.4% spread and a merchant-payout refund guarantee enforced by code — and extends the same idea to tourist bookings through escrow and Kleros arbitration.

This is a hackathon prototype, **not registered or licensed**, and cannot launch today. Mainnet is out of scope.

### What is real vs simulated

- **Real on testnets:** test USDC custody, transfers and refunds; EIP-712 quote verification; refund timers; Kleros Court 8 disputes, rulings and payouts executed by the contract; the live API running on Optimism Sepolia and Arbitrum Sepolia.
- **Simulated:** all THB payouts (no merchant or bank is paid); receipts label every slip `SIMULATED: no money was sent` and use `DEMO-####`; the traveller check is acted out (photos stay on the device, nobody's identity is verified; only a simulated outcome word is stored). **No real KYC or AML:** no identity, sanctions, PEP, wallet-risk, or transaction-monitoring checks are performed. Payments accept **USDC only**. tUSD is our own test token, not USDC or USDT, and cannot be spent in Soi. Demo controls (testnet block list, caps, audit log) are described in `docs/AML-DEMO.md` and are not compliance features.
- **No mainnet deployment.** No real money moves.

### Four real Kleros cases on Court 8 (Arbitrum Sepolia)

These are actual disputes filed against our deployed `ProtectedBooking` contract, not mock data. We ran both test wallets (payer and seller) in these demonstrations; Kleros and the contract determined and executed the outcomes. Disputes 260, 261 and 262 were decided in **Kleros court 8 on testnet, where an AI juror (`0x2453…d8C6`) cast all three votes**. All four disputes now have final rulings: 260 → 0, 261 → 1, 262 → 2, 265 → 2.

| Dispute | How it was filed | Final ruling | What the contract paid |
| --- | --- | --- | --- |
| **260** | Contract-level test booking (0.10 USDC) | **0** — AI juror voted to refuse (evidence had no booking terms) | Seller 0.10 USDC, payer 0 |
| **261** | Live backend API (1.00 USDC); claim had no proof | **1** — seller wins | Seller 1.00 USDC, payer 0 |
| **262** | Refund path (0.10 USDC); claim + seller statement confirmed non-delivery | **2** — refund the payer | Seller 0, payer 0.10 USDC |
| **265** | Autonomous agent's 1.00 USDC booking; report said service not delivered | **2** — refund the payer | Seller 0, payer 1.00 USDC |

- 265 ruling/payout tx: `0x292e99131c4900dbb1b70515272b483e7ba878cc0e928efade8616feca61df1e` (block `341250768`, 22:12:18 +07; ruling 2, seller 0, payer 1,000,000 raw USDC = 1.00; USDC Transfer from ProtectedBooking to payer)
- 262 ruling tx: `0x8e97e5cef5faf02c850fee986d0c959d601037ee621db370e75dffafc06598e2`
- 261 ruling tx: `0xae7aee96051c1447cea7d48126b249890a57d100b124a5de16621c2612f4da13`
- 260 ruling tx: `0x20a83f06267617e7180124d380be1d38eecd6c42dca052e60e45fa8a7b88cf22`
- 265 dispute tx: `0x663d601850a8628f4a7bc6197c108164fc673d1d9c9224847bf0aab536d1b96a`

### The autonomous agent — fixed rules, not an AI model

For the Kleros track we built **an autonomous agent that follows fixed rules** in code; it is **not an AI model** and uses no LLM. After the service time, it reads a delivery report:

- delivered = yes → release the money to the seller;
- delivered = no → file a Kleros dispute with evidence and ask for a full refund;
- missing, repeated, unknown or contradictory report → stop and sign nothing.

Every transaction it signs is guarded to Arbitrum Sepolia (chain 421614), three known contracts, and at most 1 USDC and 0.002 ETH of value per run. On 26 Dec at 20:12–20:17 (+07), with no person signing in between, it booked the “Doi Suthep sunrise tour” for 1 USDC through the API, the accept was sent with our test seller key, waited for the service time, read `Service delivered: no`, filed **dispute 265**, and submitted its evidence. Both test wallets — the agent's payer wallet and the seller wallet — are ours. We disclose that the seller accept came from the same run using the test seller key, and the evidence says so. **On 26 Dec at 22:12:18 (+07), Kleros court 8 ruled 2: the contract refunded 1.00 USDC to the payer and paid the seller 0.00.** The Ruled/payout transaction is `0x292e99131c4900dbb1b70515272b483e7ba878cc0e928efade8616feca61df1e` (block `341250768`).

### What we built this weekend / how it works

- **Smart contracts:** Solidity 0.8.28, Foundry, OpenZeppelin 5.6.1 and `@kleros/kleros-v2-contracts` 2.0.0-rc.2. `PromptPayTreasury` (EIP-712, optional EIP-2612 permit fallback, role controls, pause) and `ProtectedBooking` (3-word `extraData` with dispute kit 1, constructor-registered labelled dispute template, non-reverting idempotent `rule()`, exact `bookings` getter and `BookingStatusChanged` events). A small `EthToTusdSwap` turns test ETH into our test token tUSD. **64 Foundry tests** (27 + 28 + 9) pass.
- **Shared packages:** `@ethcm/contracts` exposes `addresses.json`, generated ABIs (sync checked) and EIP-712 helpers, with **13 tests**; `@ethcm/qr` parses PromptPay EMVCo QR payloads; `@ethcm/api` defines wire types.
- **Backend:** Next.js API-only app with quote signing, idempotent settlement, Redis locks, rate limits, allowlists, booking routes, evidence URIs, dispute transaction building and ruling polling. Accounts use Firebase ID tokens checked by our API, with request limits on every open route. Demo-only testnet controls include a simulated traveller-check gate (when `AUTH_REQUIRED=on`), bridge caps (0.01 ETH/tx, 0.02 ETH/day per wallet/account, 0.05 ETH/day global), a static demo block list, a pause switch and an admin audit log (`docs/AML-DEMO.md`); none of these are real KYC/AML. Account names, traveller outcomes, booking terms and evidence are encrypted at rest (AES-256-GCM, `DATA_ENCRYPTION_KEY`), sensitive GETs are `no-store`, logs redact payloads/tokens, and live builds require HTTPS for API/RPC/origin URLs; see `docs/PRIVACY-SECURITY.md`. Signed-in accounts can link wallets with `personal_sign`; `/api/activity` then syncs Quick Pay, Protected Booking and bridge history across devices with pagination and CSV export. **981 backend tests** pass. Deployed on Vercel (testnet live).
- **Agent:** deterministic Node/viem script with a strict per-transaction guard; **63 offline tests** pass.
- **Frontend:** Next.js / React / wagmi / viem app in the Soi visual language, covering wallet, scan, pay, receipts, refunds, booking lifecycle and dispute evidence. It has email and Google login, a simulated traveller check and MetaMask Connect for phones. The hosted site runs on testnets; judges can use `/demo` and `/live` without a login, wallet or funds. Scanned QR payloads and dispute drafts stay in memory only, and a CSP header is enforced. `/activity` links wallets by signed message, syncs history across devices, paginates, exports CSV and shows split-ruling refunds clearly. **138 website tests** pass.
- **Read-only flow monitor:** static page reading both testnet RPCs (`eth_call`, `eth_getLogs`, `eth_blockNumber`) with state maps, live dispute periods, config checks and transaction links. No wallet or writes.

### On-chain evidence and links

- `PromptPayTreasury`: `0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0` (Optimism Sepolia, chain 11155420). Live API settlements reached `Settled`; refund-after-timer, refund-during-Processing revert and refund-after-timeout were verified on-chain.
- `ProtectedBooking`: `0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e` (Arbitrum Sepolia, chain 421614). Kleros Court 8, minimum 3 jurors, classic dispute kit 1, template 216; in disputes 260–262, Kleros court 8 on testnet, where an AI juror (`0x2453…d8C6`) cast all three votes.
- Flow monitor locally: `python3 -m http.server 4173 --bind 127.0.0.1` → `http://127.0.0.1:4173/blockchain/flow-gui/`.
- Full deployment transactions, test results and evidence: `blockchain/README.md`, `shared/contracts/addresses.json`, and `docs/DEMO_SCRIPT.md`.

### What existed before and what we built this weekend

All product code — contracts, tests, deploy scripts, shared packages, API, frontend, agent and flow monitor — was written during ETHChiangMai 2026 (26–27 Dec 2026); there was no pre-existing product, user base or production data. We used standard open-source dependencies (Next.js, Foundry, OpenZeppelin, Kleros v2 contracts, viem, wagmi, Upstash Redis, Vercel). All testnet funds came from faucets/team wallets; we ran both the payer and seller test wallets. Mainnet was intentionally out of scope.

### What's next

- Finish phone testing of the testnet app: camera scan, MetaMask signing, a payment from a phone, and a booking signed in the app.
- Integrate a licensed Thai e-money/payout partner and pursue the TouristDigiPay sandbox path before any mainnet or real THB launch.
- Add dynamic dispute-template mappings and evaluate Arbitrum One / Court 34 once Kleros confirms policy and eligibility.
- Expand from the 0.4% demo spread model to a sustainable, licensed payout economics; keep all simulated features clearly labelled.

### Team

- **Piyush** — blockchain, Solidity contracts, Foundry tests, Kleros integration, deployments, flow monitor
- **Varad** — backend API, chain clients, Redis settlement/booking flows, agent
- **Shreysh** — frontend, QR parser, product design and booking/payment UX
