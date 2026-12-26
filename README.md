# ETHCHiangMAi: PromptPay PayFi

A user scans a Thai PromptPay QR code and pays in USDC on Optimism. In the hackathon build, the THB payout to the merchant is **simulated**.

Built for ETHChiangMai 2026. Spec: [docs/SPEC.md](docs/SPEC.md). Agents and people: start with [AGENTS.md](AGENTS.md)

## Folders

| Folder | What goes in it | Deploys to |
| --- | --- | --- |
| [frontend/](frontend/) | Mobile web app | Vercel |
| [backend/](backend/) | Quote, settle and order API | Vercel (separate project) |
| [blockchain/](blockchain/) | Smart contracts, tests, deploy scripts | Optimism, Arbitrum Sepolia |
| [shared/](shared/) | QR parser, API types, ABIs, addresses | (used by the others) |
| [agent/](agent/) | Agent demo script for the Kleros track | Runs locally |
| [docs/](docs/) | Demo script and submission notes | |

## Branches

| Branch | Purpose |
| --- | --- |
| `main` | Stable code. Changes arrive only by pull request from `mergedTest` |
| `mergedTest` | Combine and test everyone's work before it goes to `main` |
| `piyush` | Piyush's work |
| `shreysh` | Shreysh's work |
| `varad` | Varad's work |

## Workflow

Read [CONTRIBUTING.md](CONTRIBUTING.md) before your first commit.

## Setup

Needs Node 24 (`.nvmrc`), pnpm 12 and [Foundry](https://getfoundry.sh). Each folder's README lists its environment variables.

## Smart contracts (testnet)

Testnet only. Mainnet is out of scope for now; no mainnet contracts are deployed.

| Contract | Network | Address | Deploy block |
| --- | --- | --- | --- |
| `PromptPayTreasury` | Optimism Sepolia (`11155420`) | `0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0` | `53236130` |
| `ProtectedBooking` | Arbitrum Sepolia (`421614`) | `0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e` | `341183149` |

Supporting addresses:
- Optimism Sepolia USDC: `0x5fd84259d66Cd46123540766Be93DFE6D43130D7`
- Arbitrum Sepolia USDC: `0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d`
- KlerosCore (Arbitrum Sepolia, court 8, 3 jurors): `0xE8442307d36e9bf6aB27F1A009F95CE8E11C3479`
- DisputeTemplateRegistry (Arbitrum Sepolia): `0xe763d31Cb096B4bc7294012B78FC7F148324ebcb`; template ID `216`
- Addresses, generated ABIs and EIP-712 helpers: [`shared/contracts/`](shared/contracts/) (`@ethcm/contracts`). Deploy and smoke tx hashes are in [`blockchain/README.md`](blockchain/README.md).

### What is tested

- **55 Foundry tests pass** in `blockchain/`: 27 for `PromptPayTreasury` (EIP-712 quote signatures, optional permit fallback, refund rules, pause, operator/owner controls) and 28 for `ProtectedBooking` (offer/accept/release/cancel, dispute fee and caller checks, rulings 0–3, split rounding, duplicate ruling idempotency, template registration and 3-word `extraData`).
- **12 `@ethcm/contracts` tests pass**: EIP-712 typehash/digest vector and signer recovery, addresses/checksum/ABI checks, deployed address resolution.
- **Optimism Sepolia on-chain:** smoke payment reached `Settled` (txs in `blockchain/README.md`); refund timing checked on the live 60-second deployment — early refund reverted, refund after `refundDelay` succeeded, refund during `Processing` reverted, refund after `processingTimeout` succeeded. Team quote signer/operator keys and timeout were restored after the test.
- **Arbitrum Sepolia on-chain:** smoke booking `0.1 USDC` completed offer → accept → release; Court 8 disputes `260` and `261` were created with evidence submitted (ruling pending at time of writing).
- **Flow check GUI:** [`blockchain/flow-gui/`](blockchain/flow-gui/) is a read-only local blueprint dashboard that reads both testnets directly via public RPC and verifies live contract config/events (`eth_call`, `eth_getLogs`, `eth_blockNumber`; no wallet or writes). Run `python3 -m http.server 4173 --bind 127.0.0.1` from the repo root and open `http://127.0.0.1:4173/blockchain/flow-gui/`.

### What is simulated

- **THB payout is simulated.** No merchant or bank is paid; the backend simulates the PromptPay payout and returns `SIMULATED: no money was sent` receipts with `DEMO-####` references.
- **No real money or mainnet.** All contract calls above are on Optimism Sepolia and Arbitrum Sepolia; testnet USDC and testnet ETH only.
- **Not simulated on-chain:** USDC custody, state transitions, refund rules, dispute fee forwarding and Kleros Court 8 rulings are real testnet contract behavior; a ruling moves escrowed USDC on Arbitrum Sepolia.
- **Backend/frontend demo layer:** QR parsing/allowlist, quote signing/rates, simulated token payouts and receipt rendering happen off-chain; "pay with any token" is demo-only and contracts accept USDC only.
