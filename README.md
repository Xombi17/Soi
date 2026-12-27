<div align="center">

<img src="frontend/public/icons/icon-192.png" width="84" alt="Soi icon" />

# Soi

**One wallet. Scan like a local.**

Scan a Thai PromptPay QR and pay from your own crypto wallet.<br/>
If a prepaid service goes wrong, a Kleros court decides who gets the money.

[**Open the app**](https://soi-eth.vercel.app) · [**Android APK**](https://github.com/Xombi17/Soi/releases/download/android-v1.0-build2/Soi.apk) · [**Watch the money move**](https://soi-eth.vercel.app/live) · [**Kleros disputes**](https://soi-eth.vercel.app/demo) · [**Demo video**](https://youtu.be/baAMjOs7_Ls)

*Built at ETHChiangMai 2026 · Tracks: **PayFi & RWA** and **Kleros: Build the AI Economy***

</div>

![Soi home page](docs/images/home.jpg)

> **Testnet prototype.** Soi runs on Optimism Sepolia and Arbitrum Sepolia with test money. The baht payout is simulated: **no baht reaches a shop.**

## The problem

We landed in Thailand with international cards and no cash. The small shops we went to did not take our cards. 7-Eleven had a card minimum of about 200 baht, far more than the snacks we wanted, and our bus left in ten minutes. We went to sleep hungry.

Every one of those shops could be paid another way: the PromptPay QR on the counter. It works for anyone with a Thai bank account, and leaves out most visitors.

## What Soi does

| | |
| --- | --- |
| **Scan to pay** | Scan the PromptPay QR a shop already has. See the baht, the rate and the 0.4% fee before you confirm, then pay from your own wallet on Optimism. |
| **A refund you control** | The payment waits in a smart contract. If it is not settled in time, you take the money back on-chain yourself, without asking us. |
| **Kleros disputes** | For services paid ahead, the money sits in escrow. If the service never happens, a Kleros court rules and the contract pays out. |
| **An agent that goes to court** | Our agent booked a tour, read a report that it was not delivered, filed a Kleros dispute and got its money back, with nobody signing in between. |
| **Bridge & Convert** | Turn test ETH on Ethereum Sepolia into tUSD, the test dollar Soi pays with, in one flow. |

## Try it

| Link | What you see | Needs |
| --- | --- | --- |
| [soi-eth.vercel.app/live](https://soi-eth.vercel.app/live) | Payments and disputes step by step, with real records replayed from both chains | Nothing |
| [soi-eth.vercel.app/demo](https://soi-eth.vercel.app/demo) | The agent's dispute, the rulings and a traced payment | Nothing |
| [soi-eth.vercel.app](https://soi-eth.vercel.app) | The app: scan, pay, bridge, activity | A free account and a wallet with test funds |
| [Soi.apk](https://github.com/Xombi17/Soi/releases/download/android-v1.0-build2/Soi.apk) ([release notes](https://github.com/Xombi17/Soi/releases/tag/android-v1.0-build2)) | The same app, installed on an Android phone | Android 6 or later, Chrome, and allowing the install |
| [mysoi-api.vercel.app/api/health](https://mysoi-api.vercel.app/api/health) | The live API: chain, contract and mode | Nothing |

### Demo video

[![Watch the Soi demo video](https://img.youtube.com/vi/baAMjOs7_Ls/hqdefault.jpg)](https://youtu.be/baAMjOs7_Ls)

**[Watch the demo on YouTube](https://youtu.be/baAMjOs7_Ls)**

## Four cases, four rulings

We took four test bookings to Kleros court 8 on Arbitrum Sepolia. Each ruling was carried out by our contract, not by us.

| Dispute | Ruling | What the contract did | See it |
| --- | --- | --- | --- |
| **265**, filed by the agent | 2 | Refunded the traveller 1.00 USDC | [Ruling page](https://soi-eth.vercel.app/bookings/0x3d401894c61019a606224249849f95597565d6ed8a5acd90181c78a7b1aa8fea/ruling) · [Transaction](https://sepolia.arbiscan.io/tx/0x292e99131c4900dbb1b70515272b483e7ba878cc0e928efade8616feca61df1e) |
| **262** | 2 | Refunded the traveller 0.10 USDC | [Ruling page](https://soi-eth.vercel.app/bookings/0x2685f9ab4549993360daefe70ed8f51fec5e8fa509d0cd16da55175b3321266d/ruling) · [Transaction](https://sepolia.arbiscan.io/tx/0x8e97e5cef5faf02c850fee986d0c959d601037ee621db370e75dffafc06598e2) |
| **261** | 1 | Paid the seller 1.00 USDC | [Ruling page](https://soi-eth.vercel.app/bookings/0x2f269ab924cd90e28ad27e45bc97b234de36b799e755f8f9550c3b5f984fc756/ruling) · [Transaction](https://sepolia.arbiscan.io/tx/0xae7aee96051c1447cea7d48126b249890a57d100b124a5de16621c2612f4da13) |
| **260** | 0 | No decision, so it paid the seller 0.10 USDC | [Ruling page](https://soi-eth.vercel.app/bookings/0x48a5b6f947dec5695439e4428678efb6f6a9c08cda346d82dbdfb5761fa506c6/ruling) · [Transaction](https://sepolia.arbiscan.io/tx/0x20a83f06267617e7180124d380be1d38eecd6c42dca052e60e45fa8a7b88cf22) |

We ran both the payer and the seller wallets. On this testnet court, one AI juror has cast the votes so far.

![A Kleros ruling in Soi](docs/images/ruling.jpg)

## Architecture

```mermaid
flowchart TB
  subgraph Client["Traveller's phone or laptop"]
    Web["Soi web app<br/>Next.js 16 · React 19 · wagmi"]
    Wallet["Own wallet<br/>MetaMask or WalletConnect"]
  end
  Agent["Autonomous agent<br/>Node · viem · fixed rules"]
  subgraph Cloud["Vercel"]
    API["Soi API<br/>Next.js route handlers · Zod"]
  end
  Redis[("Upstash Redis<br/>orders, terms, evidence")]
  Auth["Firebase Auth"]
  Rates["Coinbase and CoinGecko<br/>THB rates"]
  Payout["Baht payout<br/>simulated"]
  subgraph OP["Optimism Sepolia"]
    Treasury["PromptPayTreasury<br/>tUSD"]
    Swap["EthToTusdSwap"]
  end
  subgraph ARB["Arbitrum Sepolia"]
    Booking["ProtectedBooking<br/>USDC escrow"]
    Kleros["Kleros v2 · court 8"]
  end
  Worm["Wormhole bridge<br/>from Ethereum Sepolia"]

  Web <--> Wallet
  Web --> API
  Web --> Auth
  API --> Auth
  API <--> Redis
  API --> Rates
  API --> Payout
  API -->|settle| Treasury
  Wallet -->|pay or refund| Treasury
  Wallet -->|bridge ETH| Worm --> Swap
  Wallet -->|dispute| Booking
  Agent --> API
  Agent -->|book, release or dispute| Booking
  Booking <-->|dispute and ruling| Kleros
```

### How a payment works

```mermaid
sequenceDiagram
  actor T as Traveller
  participant W as Soi app
  participant A as Soi API
  participant C as PromptPayTreasury
  T->>W: Scan the PromptPay QR
  W->>A: Ask for a price
  A-->>W: Quote signed with EIP-712, valid for 2 minutes
  T->>C: Pay tUSD from own wallet
  A->>C: Check the payment, mark it processing
  A->>A: Record the simulated baht payout
  A->>C: Settle, tUSD moves to the treasury
  A-->>W: Receipt with a DEMO reference
  Note over T,C: Not settled in time? The traveller calls refund on the contract.
```

### How a dispute works

```mermaid
sequenceDiagram
  actor P as Payer or agent
  participant B as ProtectedBooking
  participant S as Seller
  participant K as Kleros court
  P->>B: Lock USDC, with a hash of the booking terms
  S->>B: Accept before the deadline
  alt The service happened
    P->>B: Release the money to the seller
  else Something went wrong
    P->>B: Dispute, with evidence and the court fee
    B->>K: Create the dispute
    S->>K: Answer with evidence
    K->>B: Ruling
    B->>B: Pay the seller, refund the payer, or split
  end
```

## Tech stack

| Layer | Built with |
| --- | --- |
| **Contracts** | Solidity 0.8.28, Foundry, OpenZeppelin 5.6.1, Kleros v2 |
| **Web app** | Next.js 16, React 19, TypeScript 7, wagmi 3, viem 2, MetaMask Connect, WalletConnect, Firebase Auth, GSAP |
| **API** | Next.js 16 route handlers, viem 2, Zod 4, Upstash Redis, jose |
| **Agent** | Node.js, viem. Fixed rules in code, not an AI model |
| **Shared packages** | PromptPay QR parser with no dependencies, API types, contract ABIs and EIP-712 helpers |
| **Networks** | Optimism Sepolia, Arbitrum Sepolia, Ethereum Sepolia through Wormhole |
| **Delivery** | pnpm workspaces, GitHub Actions, Vercel |

## Deployed contracts

| Contract | Network | Address |
| --- | --- | --- |
| `PromptPayTreasury` (tUSD) | Optimism Sepolia | [`0x023cb527983155E6cC88E36063FDFEef32Ced9e3`](https://sepolia-optimism.etherscan.io/address/0x023cb527983155E6cC88E36063FDFEef32Ced9e3) |
| `TestUSD` (tUSD) | Optimism Sepolia | [`0x4c14629dAfF3CBd8968F42c574eDb278986CFB96`](https://sepolia-optimism.etherscan.io/address/0x4c14629dAfF3CBd8968F42c574eDb278986CFB96) |
| `EthToTusdSwap` | Optimism Sepolia | [`0xA7a1aD526859d81B8C0507a9ef408d0fA6466859`](https://sepolia-optimism.etherscan.io/address/0xA7a1aD526859d81B8C0507a9ef408d0fA6466859) |
| `ProtectedBooking` | Arbitrum Sepolia | [`0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e`](https://sepolia.arbiscan.io/address/0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e) |
| `PromptPayTreasury` (USDC, used until 27 Dec) | Optimism Sepolia | [`0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0`](https://sepolia-optimism.etherscan.io/address/0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0) |

The first tUSD payment went from paid to settled in 8 seconds: [paid](https://sepolia-optimism.etherscan.io/tx/0x9cf3e9ba790f9f25eb04e9dc59193de1c093246bd8f861100beae1a2d46e21f1), [settled](https://sepolia-optimism.etherscan.io/tx/0x02ff14024deeba9b7381398dc8e0a23bd070c3f616f92cfcfc84d43c051d96ab). Deploy blocks, ABIs and Kleros settings are in [`shared/contracts`](shared/contracts/).

## Tracks

**PayFi & RWA.** Soi brings stable-value tokens to the QR code Thailand already uses. The shop changes nothing, the traveller keeps their own keys, and the price is signed so it cannot move between the quote and the payment.

**Kleros: Build the AI Economy.** The ruling is what moves the money. Our agent holds its own wallet, files its own dispute with evidence, and collects its own refund. A guard limits it to one network, three known contracts and a small spending cap, and it signs nothing when a report is unclear.

## What is real and what is simulated

| Real, on testnets | Simulated |
| --- | --- |
| Payments, settlement and refunds in the contracts | The baht payout. No shop or bank is paid |
| Signed quotes at a market rate | The traveller check. No identity is verified |
| Kleros disputes, evidence, rulings and payouts | The service in each test booking |
| The bridge from Ethereum Sepolia and the swap to tUSD | tUSD's value. It is our own test token |

Two limits to know about: the contract cannot see a bank transfer, so our operator records each settlement; and payments accept only the team's own test QR codes. Soi is not licensed and is not part of Thailand's TouristDigiPay sandbox. A real launch needs a licensed Thai payout partner.

## Run it locally

You need Node.js 24 or later, pnpm 12.8.1, and [Foundry](https://getfoundry.sh) for the contracts. The app and API start in practice mode, with no keys.

```bash
pnpm install

pnpm --filter frontend dev            # http://localhost:3000
pnpm --filter @ethcm/backend dev      # http://localhost:3001

# Tests
pnpm --filter frontend test
pnpm --filter @ethcm/backend test
pnpm --filter @ethcm/agent test
pnpm --filter @ethcm/contracts test
pnpm --filter @ethcm/qr test
cd blockchain && forge test
```

To use the testnets, copy each folder's `.env.example` to `.env.local` and fill it in. The variables are explained in [`backend/README.md`](backend/README.md) and [`blockchain/README.md`](blockchain/README.md).

## Project layout

| Folder | What is in it |
| --- | --- |
| [`frontend/`](frontend/) | Web app and landing page, and the Android wrapper. Screens: [`ROUTES.md`](frontend/ROUTES.md) |
| [`backend/`](backend/) | API: quotes, settlement, receipts, bookings, evidence, bridge |
| [`blockchain/`](blockchain/) | Contracts, Foundry tests, deploy scripts and a read-only flow monitor |
| [`agent/`](agent/) | The autonomous agent |
| [`shared/`](shared/) | QR parser, API types, contract addresses and ABIs |
| [`docs/`](docs/) | Specification, demo script, privacy and security notes |

## Tests

1,239 automated tests run on every change: 984 for the API, 139 for the web app, 63 for the agent, 40 for the QR parser and 13 for the contract helpers. The Solidity contracts have their own Foundry suite in [`blockchain/test`](blockchain/test/).

## Team

| | Built |
| --- | --- |
| **Varad Joshi** · [@Xombi17](https://github.com/Xombi17) | API, settlement and the agent |
| **Shreysh Nair** · [@shreyshNair](https://github.com/shreyshNair) | Web app, design and the QR parser |
| **Piyush Utkar** · [@404Piyush](https://github.com/404Piyush) | Smart contracts, Kleros and the bridge |
