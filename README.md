# ETHCHiangMAi: PromptPay PayFi

A user scans a Thai PromptPay QR code and pays in USDC on Optimism. In the hackathon build, the THB payout to the merchant is **simulated**.

Built for ETHChiangMai 2026. Spec: [.plans/promptpay-payfi-spec.md](.plans/promptpay-payfi-spec.md)

## Folders

| Folder | What goes in it | Deploys to |
| --- | --- | --- |
| [frontend/](frontend/) | Mobile web app | Vercel |
| [backend/](backend/) | Quote, settle and order API | Vercel (separate project) |
| [blockchain/](blockchain/) | Smart contracts, tests, deploy scripts | Optimism, Arbitrum Sepolia |
| [shared/](shared/) | What the parts agree on: ABIs, API shapes, addresses | (used by the others) |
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
