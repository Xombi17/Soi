# Soi (`ETHCHiangMAi`) — PromptPay PayFi & Protected Booking

Scan a Thai PromptPay QR code and pay in **tUSD** on Optimism (TestUSD, the same token used by Bridge & Convert). Legacy Protected Booking contracts on Arbitrum are being retired.

Built for **ETHChiangMai 2026** (PayFi & RWA main track; Kleros: Build the AI Economy track).

| Resource | URL | Status |
| --- | --- | --- |
| **Web App (Website)** | https://ethchiangmai.vercel.app | Deployed on Vercel — **live on testnets**. [/demo](https://ethchiangmai.vercel.app/demo) and [/live](https://ethchiangmai.vercel.app/live) need no login or wallet; paying and booking need a free account and a wallet with test funds |
| **API** | https://ethchiangmai-api.vercel.app | Deployed on Vercel — **live on testnets** (Optimism Sepolia + Arbitrum Sepolia), simulated THB payouts |
| **API Health** | https://ethchiangmai-api.vercel.app/api/health | JSON status (`ok`, `chain`, `contract`, `mode`) |
| **Build Spec** | [docs/SPEC.md](docs/SPEC.md) | Frozen interfaces, states, and acceptance checks |
| **Flow Monitor** | [blockchain/flow-gui/](blockchain/flow-gui/) | Local read-only dashboard reading both testnets via public RPC |

> **Prototype notice:** All contracts are deployed on **testnets only** (Optimism Sepolia and Arbitrum Sepolia). No real money moves, and every THB merchant payout is **simulated**. See [Simulated vs. On-Chain & Legal Status](#simulated-vs-on-chain--legal-status).

---

## Products

### Quick Pay (`PromptPayTreasury` — Optimism Sepolia)

- Users scan or paste a Thai PromptPay EMVCo QR code (tag 29, currency `764` THB), validated on both client and server via [`@ethcm/qr`](shared/qr/).
- The backend quotes a mid-market THB/USD rate (Coinbase/CoinGecko, cached with a fallback) and applies a **40 bps (0.4%) spread** into `tokenAmount` (capped at `5 tUSD`).
- Quotes are EIP-712 signed by `quoteSigner` with a salted `qrCommitment` (`keccak256(salt, qrPayload)`) and expire within 2 minutes.
- Optional EIP-2612 permit support falls back automatically to an existing ERC-20 allowance.
- If the operator does not process or settle an order, the payer can call `refund(orderId)` on-chain after `refundDelay` (or after `processingTimeout` once `Processing`).

### Protected Booking (`ProtectedBooking` — Arbitrum Sepolia)

- Tourists escrow bookings (tours, scooter rentals, rooms, classes; capped at `5 USDC`) in USDC on Arbitrum.
- The seller must accept before `acceptDeadline` (`<= serviceTime`); otherwise the payer can cancel for a refund.
- Once accepted, funds remain locked until the payer releases them or `serviceTime + complaintWindow` passes.
- Within the complaint window, the payer can open a real **Kleros v2** dispute (Court `8` on Arbitrum Sepolia, 3 jurors, classic dispute kit `1`, fee `0.00081 ETH` paid by the payer).
- Rulings execute directly on-chain: `0` or `1` pays the seller, `2` refunds the payer, and `3` splits 50/50.

---

## Architecture & State Flows

```mermaid
flowchart LR
  subgraph QP["Quick Pay (Optimism Sepolia)"]
    Q0[None] -->|payPromptPay| Q1[Paid]
    Q1 -->|markProcessing| Q2[Processing]
    Q2 -->|"recordSettlement (tUSD to treasury)"| Q3[Settled]
    Q1 -->|"refund (payer after refundDelay / operator)"| Q4[Refunded]
    Q2 -->|"refund (payer after processingTimeout / operator)"| Q4
  end
```

```mermaid
flowchart LR
  subgraph PB["Protected Booking (Arbitrum Sepolia)"]
    B0[None] -->|offer| B1[Offered]
    B1 -->|accept| B2[Accepted]
    B1 -->|"cancel (after acceptDeadline)"| B5[Refunded]
    B2 -->|"release (payer / after complaintWindow)"| B3[Released]
    B2 -->|"dispute (+ ETH arbitration fee)"| B4[Disputed]
    B4 -->|"Kleros rule (0/1 seller, 2 payer, 3 split)"| B6[Ruled]
  end
```

---

## Repository Structure

| Folder | Package / Stack | Purpose | Deploy Target |
| --- | --- | --- | --- |
| [`frontend/`](frontend/) | `frontend` (Next.js 16, React 19, wagmi, viem) | Landing page and mobile-first web app (Soi UI). Route map: [frontend/ROUTES.md](frontend/ROUTES.md) | Vercel (`ethchiangmai`) |
| [`backend/`](backend/) | `@ethcm/backend` (Next.js API, viem, Upstash Redis, Zod) | Quote signing, idempotent settlement, booking terms/evidence/dispute API. Guide: [backend/README.md](backend/README.md) | Vercel (`ethchiangmai-api`) |
| [`blockchain/`](blockchain/) | `@ethcm/blockchain` (Foundry, Solc 0.8.28, OZ 5.6.1, Kleros v2) | `PromptPayTreasury` and `ProtectedBooking` contracts, tests, deploy scripts, and read-only flow monitor. Guide: [blockchain/README.md](blockchain/README.md) | Optimism Sepolia, Arbitrum Sepolia |
| [`shared/qr/`](shared/qr/) | `@ethcm/qr` (zero-dep TypeScript) | EMVCo PromptPay parser (tag 29, CRC-16, THB) shared by frontend and backend | Workspace package |
| [`shared/api/`](shared/api/) | `@ethcm/api` (TypeScript types) | Spec §3.3 request/response wire types | Workspace package |
| [`shared/contracts/`](shared/contracts/) | `@ethcm/contracts` (viem) | `addresses.json`, generated ABIs (`sync-abi.mjs`), and EIP-712 quote helpers | Workspace package |
| [`agent/`](agent/) | `@ethcm/agent` (Node, viem) and an n8n workflow | Autonomous agent that follows fixed rules (not an AI model): books, reads a delivery report, then releases the money or files a Kleros dispute. Guide: [agent/README.md](agent/README.md). Also a Telegram bot draft (`n8n/`) | Local |
| [`docs/`](docs/) | Markdown | Build spec ([docs/SPEC.md](docs/SPEC.md)) and submission notes | — |

---

## Smart Contracts (Testnet)

Testnet deployments only. **No mainnet contracts are deployed.** Canonical addresses, deploy blocks, Kleros configuration, and generated ABIs live in [`shared/contracts/`](shared/contracts/) (`addresses.json`).

| Contract | Network | Chain ID | Address | Deploy Block |
| --- | --- | --- | --- | --- |
| `PromptPayTreasury` (tUSD) | Optimism Sepolia | `11155420` | [`0x023cb527983155E6cC88E36063FDFEef32Ced9e3`](https://sepolia-optimism.etherscan.io/address/0x023cb527983155E6cC88E36063FDFEef32Ced9e3) | `53255891` |
| `PromptPayTreasuryUsdc` (legacy) | Optimism Sepolia | `11155420` | [`0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0`](https://sepolia-optimism.etherscan.io/address/0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0) | `53236130` |
| `ProtectedBooking` | Arbitrum Sepolia | `421614` | [`0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e`](https://sepolia.arbiscan.io/address/0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e) | `341183149` |

Supporting testnet contracts and parameters:

- **Optimism Sepolia tUSD (TestUSD):** `0x4c14629dAfF3CBd8968F42c574eDb278986CFB96` (`refundDelay`: `60s`, `processingTimeout`: `600s`, cap: `5 tUSD`). Legacy USDC: `0x5fd84259d66Cd46123540766Be93DFE6D43130D7`.
- **Arbitrum Sepolia USDC (legacy booking only):** `0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d` (cap: `5 USDC`; booking is being removed)
- **KlerosCore (Arbitrum Sepolia, Court `8`, 3 jurors, dispute kit `1`):** `0xE8442307d36e9bf6aB27F1A009F95CE8E11C3479`
- **DisputeTemplateRegistry (Arbitrum Sepolia):** `0xe763d31Cb096B4bc7294012B78FC7F148324ebcb` (template ID `216`)
- **EvidenceModule (Arbitrum Sepolia):** `0xA88A9a25cE7f1d8b3941dA3b322Ba91D009E1397`

Full deployment transactions, smoke tests, and dispute hashes are documented in [blockchain/README.md](blockchain/README.md).

---

## API Overview

Base URL: **`https://ethchiangmai-api.vercel.app`** (CORS allows `https://ethchiangmai.vercel.app` and `http://localhost:3000`).

| Method & Path | Description |
| --- | --- |
| `GET /api/health` | Quick Pay chain ID, treasury contract address, mode (`mock` or `live`), and key/RPC check (`503` if misconfigured in live mode) |
| `POST /api/quote` | Validate PromptPay QR against allowlist, fetch THB/USD rate (+40 bps spread), return EIP-712 signed quote |
| `POST /api/settle` | Idempotent settlement driven by on-chain order status (`markProcessing` -> simulated payout -> `recordSettlement`) |
| `GET /api/order/:id` | Read order status (`quoted`, `paid`, `processing`, `settled`, `refunded`) and simulated receipt |
| `POST /api/booking` | Create booking terms and return `bookingId`, `termsHash`, `termsUri`, and deadlines |
| `GET /api/booking/:id` | Read booking status (`none` to `ruled`/`refunded`), `disputeId`, `ruling`, and tx hashes |
| `GET /api/booking/:id/terms` | Exact bytes covered by `termsHash` |
| `POST /api/booking/:id/evidence` | Store juror evidence JSON (up to 20 slots per booking) and return `evidenceUri` |
| `POST /api/booking/:id/dispute` | Return arbitration cost, 3-word `extraData`, and unsigned `dispute` transaction for the payer's wallet |

Money amounts are transmitted as **decimal strings** (never floats). Errors return `{ "error": { "code", "message" } }` using `BAD_QR`, `NOT_ALLOWED`, `QUOTE_EXPIRED`, `OVER_CAP`, `TX_NOT_FOUND`, `BUSY`, or `CHAIN_ERROR`. Rate limits per IP/minute: `quote` 20, `booking` 10, `evidence` 10. See [backend/README.md](backend/README.md) for payload details, evidence submission instructions, and retry semantics.

---

## Verification & On-Chain Evidence

- **Smart contract tests:** **64 Foundry tests** pass in `blockchain/` (27 `PromptPayTreasury`, 28 `ProtectedBooking`, 9 `EthToTusdSwap`) covering EIP-712 quote signatures, optional permit fallback, refund timing rules, pause and role controls, booking lifecycle, dispute fees, rulings `0–3`, split rounding, idempotency, template registration, and 3-word `extraData`.
- **Shared contract tests:** **13 `@ethcm/contracts` tests** verify the EIP-712 typehash/digest vector, signer recovery, addresses/checksums, and ABI sync.
- **Optimism Sepolia (on-chain):** Smoke payments and live-backend settlements reached `Settled` with USDC transferred to the treasury. Refund timing was verified on the 60-second test deployment (early refund reverted; refund after `refundDelay` succeeded; refund during `Processing` reverted; refund after `processingTimeout` succeeded), and team signer/operator keys and `600s` timeout were restored afterward.
- **Arbitrum Sepolia (on-chain):** Smoke booking (`0.1 USDC`) completed `offer` -> `accept` -> `release`. Court `8` dispute `260` ruled `0` (seller paid `0.10 USDC`, payer `0.00`). Court `8` dispute `261`, filed through the live API, ruled `1`: the contract paid the seller the full `1 USDC` ([ruling tx](https://sepolia.arbiscan.io/tx/0xae7aee96051c1447cea7d48126b249890a57d100b124a5de16621c2612f4da13)), and `GET /api/booking/:id` shows it. Dispute `262`, a claim filed after the service time with a non-delivery statement from the seller, ruled `2`: the contract refunded the payer the full `0.1 USDC` ([ruling tx](https://sepolia.arbiscan.io/tx/0x8e97e5cef5faf02c850fee986d0c959d601037ee621db370e75dffafc06598e2)).
- **Autonomous agent (on-chain):** on 26 Dec 2026 the agent booked for `1 USDC` through the live API, waited for the service time, read a report saying the service was not delivered, and filed Court `8` dispute `265` with its evidence, with no person signing in between ([dispute tx](https://sepolia.arbiscan.io/tx/0x663d601850a8628f4a7bc6197c108164fc673d1d9c9224847bf0aab536d1b96a)). Court `8` ruled `2` at 22:12 (+07) and the contract refunded the payer the full `1 USDC` ([ruling tx](https://sepolia.arbiscan.io/tx/0x292e99131c4900dbb1b70515272b483e7ba878cc0e928efade8616feca61df1e)). It follows fixed rules in code and is not an AI model; **63 offline tests** cover it.
- **Who played whom:** the team ran both the payer and the seller wallets in these test bookings. The rulings came from Kleros and the payouts from the contract, not us. On this testnet court, one AI juror cast all three votes in disputes `260`, `261` and `262`.
- **Demo script and submission draft:** [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md), [docs/SUBMISSION.md](docs/SUBMISSION.md).
- **Read-only Flow Monitor:** Serve [`blockchain/flow-gui/`](blockchain/flow-gui/) locally to inspect live contract config checks, state diagrams, dispute periods, and event timelines directly from public testnet RPCs (no wallet or writes):

  ```bash
  python3 -m http.server 4173 --bind 127.0.0.1
  # Open http://127.0.0.1:4173/blockchain/flow-gui/
  ```

---

## Simulated vs. On-Chain & Legal Status

- **Real on-chain (testnets):** USDC custody and transfers, EIP-712 quote verification, state transitions, refund timing rules, arbitration fee forwarding, and Kleros Court `8` rulings that move escrowed testnet USDC.
- **Simulated / demo layer:**
  - **THB payouts are simulated.** No merchant or bank is paid. Receipts use sequential `DEMO-####` references, say "Never show this as proof of payment" and state under Details that the payout is simulated, with no bank names, logos, or Mini-QR codes.
  - **Hosted web app mode:** `https://ethchiangmai.vercel.app` runs Quick Pay and Protected Booking on testnets. Accounts use Firebase (email or Google). A ฿1 test payment made on a laptop settled as `DEMO-0004` and opens on `/demo`. The bookings and disputes above came from our scripts, API and agent; a payment from a phone, and a booking signed in the web app, have not been recorded yet. A local build without `NEXT_PUBLIC_QUICKPAY=live` and `NEXT_PUBLIC_BOOKING=live` uses in-memory sample data.
  - **Traveller check is simulated.** Photos stay on the device and are wiped, nobody's identity is verified, and only the outcome word is stored with the account. **No real KYC or AML:** no identity, sanctions, PEP, wallet-risk, or transaction-monitoring checks are performed. The "sanctions list" and "risk review" lines are acted-out demo steps; testnet block lists and limits are demo controls only. See [AML/KYC demo controls](docs/AML-DEMO.md) for exactly what is and is not implemented.
  - **Token scope:** Quick Pay settles in **tUSD** (TestUSD) on Optimism Sepolia through the existing tUSD treasury, the same token produced by **Bridge & Convert** (test ETH on Ethereum Sepolia → Wormhole testnet Executor → tUSD on OP Sepolia). "Pay with any token" exists only in a local sample build. Legacy Protected Booking contracts on Arbitrum Sepolia still use test USDC while bookings are being removed. Circle CCTP / Move USDC is out of scope and removed.
  - **Allowlist:** Quotes and bookings accept only allowlisted test QR proxy IDs and seller addresses.
- **Payload security and privacy:** Hosted traffic uses HTTPS/HSTS; live builds reject non-local `http://` API/RPC/origin URLs. Account names, simulated traveller-check outcomes, booking terms and evidence are encrypted at rest in Redis with AES-256-GCM (`DATA_ENCRYPTION_KEY`, required in live/production). Sensitive GETs use `Cache-Control: no-store`, scanned QR payloads and dispute drafts stay in memory only, and the frontend ships a CSP (`script-src` still needs `'unsafe-inline'` for Next.js static pages). Evidence and terms remain public through juror links and on-chain dispute data by design. Bridge conversions must match a server-issued quote and are signed into raw transactions before broadcast (retries rebroadcast the same bytes); optional `GET /api/cron/bridge` finishes pending requests with `CRON_SECRET`. Signed-in people link wallets with a `personal_sign` message (no transaction) so `/activity` merges Quick Pay payments, Protected Bookings and Bridge & Convert rows across devices; it has cursor pagination, CSV export and partial-refund display for split rulings, and backfills old local records only after ownership checks. Full details, retention and residual risks: [Payload security & encryption](docs/PRIVACY-SECURITY.md).
- **Trust model:** If the operator does nothing, the payer can reclaim escrowed funds after `refundDelay` (or `processingTimeout` once `Processing`) without permission. However, `PromptPayTreasury` cannot verify an off-chain bank transfer — `recordSettlement` releases USDC on the operator's call, leaving a public on-chain record rather than cryptographic proof of THB payout.
- **Legal position:** This is a hackathon prototype for the use case of Thailand's [**TouristDigiPay**](https://www.sec.or.th/EN/Pages/Shortcut/TouristDigiPay.aspx) sandbox, in which SEC-licensed digital asset operators, together with e-money providers, convert foreign tourists' digital assets to baht for spending in Thailand. We are not a participant: this prototype is **not licensed or registered**, is not approved to operate, and must never be used to pay real merchants.

### Comparison with WORPT

Quick Pay explores a self-custodial, lower-spread PromptPay leg rather than cloning WORPT:

| Dimension | Soi Prototype (Quick Pay) | WORPT |
| --- | --- | --- |
| Status | Testnet hackathon prototype (simulated THB payout) | Live for foreign tourists in the TouristDigiPay sandbox ([announcement, 26 Oct 2026](https://www.prnewswire.com/apac/news-releases/worpt-now-available-under-thailands-tourist-digipay-regulatory-sandbox-302919257.html)) |
| Who runs it | A smart contract plus our operator; no licence | Waanx (SEC-licensed exchange and broker) and Wipay (e-money provider licensed by the Bank of Thailand) |
| Where funds sit | In the user's own wallet until payment, then in the contract until settlement or refund | Deposited in the WORPT app, converted to a baht e-money balance |
| Conversion cost | `0.4%` (`40 bps`) spread in the quote, plus network fees | `1.5%` conversion fee (incl. VAT) |
| QR payment fee | None | `0 THB` (regular `5 THB`, covered by WORPT through 31 Mar 2028) |
| If the payout fails | The payer can take the USDC back on-chain after a timer | Not stated on its fee page |
| Protected bookings | `ProtectedBooking` escrow with Kleros v2 disputes | Not mentioned in the sources linked here |

*WORPT fees are from [worpt.com/fee](https://www.worpt.com/fee), read on 26 Dec 2026; check again before quoting them. Our spread is a demo setting, not a commercial price: it covers no licence, compliance or bank payout costs.*

---

## Local Development

### Prerequisites

- **Node.js `>=24`** (see `.nvmrc`)
- **pnpm `12.8.1`** (pinned in `package.json`)
- **[Foundry](https://getfoundry.sh)** (for `blockchain/`)

> Note: `@walletconnect/ethereum-provider` is pinned to `2.21.8` in `frontend/package.json`. Do not upgrade it without checking `pnpm install` across the workspace.

### Install & Run

```bash
pnpm install

# Frontend (http://localhost:3000, defaults to demo mode)
pnpm --filter frontend dev
pnpm --filter frontend typecheck && pnpm --filter frontend test && pnpm --filter frontend build

# Backend (http://localhost:3001, defaults to mock mode with in-memory store)
pnpm --filter @ethcm/backend dev
pnpm --filter @ethcm/backend typecheck && pnpm --filter @ethcm/backend test && pnpm --filter @ethcm/backend build
backend/scripts/smoke.sh   # run after build; exercises all routes against a local mock server

# Smart contracts & shared ABI checks
cd blockchain && forge build && forge test && forge fmt --check
cd ..
pnpm --filter @ethcm/contracts typecheck && pnpm --filter @ethcm/contracts test
node shared/contracts/scripts/sync-abi.mjs --check

# Shared QR parser & API types
pnpm --filter @ethcm/qr test
pnpm --filter @ethcm/api typecheck
```

### Feature Flags & Environment

Copy each folder's `.env.example` into `.env.local` (never commit real keys or `.env` files). See [backend/README.md](backend/README.md) and [blockchain/README.md](blockchain/README.md) for all variables.

| Variable | Values | Default | Notes |
| --- | --- | --- | --- |
| `NEXT_PUBLIC_QUICKPAY` | `off` \| `mock` \| `live` | `mock` | Frontend build-time flag. `live` requires `NEXT_PUBLIC_API_URL` (and optional `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID`). |
| `NEXT_PUBLIC_BOOKING` | `off` \| `mock` \| `live` | `mock` | Frontend build-time flag for Arbitrum Sepolia booking screens. `live` requires `NEXT_PUBLIC_API_URL`; `off` disables `/bookings` routes. |
| `CHAIN_MODE` | `mock` \| `live` | `mock` | Backend Quick Pay mode. Required in Vercel production. `live` needs Redis, RPC, treasury address, signer key, and operator key. |
| `BOOKING_MODE` | `mock` \| `live` | `CHAIN_MODE` | Backend Protected Booking mode. `live` needs Redis, `BOOKING_ADDRESS`, `BOOKING_FROM_BLOCK`, `ARBITRUM_RPC_URL`, and `PUBLIC_API_URL`. |

---

## Team & Contributing

| Person | Role | Branch | Owned Folders |
| --- | --- | --- | --- |
| Varad | Backend | `varad` | `backend/`, `shared/api/`, `agent/` |
| Shreysh | Frontend | `shreysh` | `frontend/`, `shared/qr/` |
| Piyush | Blockchain | `piyush` | `blockchain/`, `shared/contracts/` |

Branch workflow: feature branch -> PR -> `mergedTest` -> test -> PR -> `main` (merge commits only; never commit directly to `main`). See [CONTRIBUTING.md](CONTRIBUTING.md) and [AGENTS.md](AGENTS.md).
