# 05-02 summary: the agent

Task 1: rules in code, no AI model (Varad, 26 Dec). Task 2: done. Task 3: done, run by Piyush on testnet, court 8.

## Checked

- `pnpm --filter @ethcm/agent test`: 39 passed, no network. `pnpm install --frozen-lockfile`: passes.
- With the booking id and evidence URI check removed, 2 tests fail; restored, all pass.
- Read only on Arbitrum Sepolia, with throwaway keys: chain id, contract code, balances, block time and receipts work through the agent's adapter. The guard's decoding reproduces the bytes of the real `dispute` and `submitEvidence` transactions of dispute 261.

## The testnet run, 26 Dec 20:12 to 20:17

One run, `agent/reports/failed.txt`. The agent booked, waited for the service time, decided "dispute" from the report, filed it and sent the evidence, with no person signing in between. The seller's accept came from the same run with the test seller key, and the evidence says so.

| What | Value |
|---|---|
| Booking id | `0x3d401894c61019a606224249849f95597565d6ed8a5acd90181c78a7b1aa8fea` (1 USDC) |
| Dispute id | **265** |
| approve | `0xd7aded931eef87d214c387484f6212539c4dbd922817836792395e849ec37d50` |
| offer | `0xb843f462907304064ed3a111ad4328963cc611878f0373c8ddbfc7b13fb720a7` |
| accept | `0xace8baecb891afe28de3f29182fb8e50161d099f2cb7f077cd4ecf5253a84269` |
| dispute | `0x663d601850a8628f4a7bc6197c108164fc673d1d9c9224847bf0aab536d1b96a` |
| agent's evidence | `0xfe1cbd403d465ef908d4d129e9b0bfed548694d79d9dbabc7166bf08c5526d60` |
| seller's statement | `0xa662d56d0a86a14da0914b8a8b84eec5ad94e99871809b61d93b14fe56743731` |

Checked apart from Piyush's report, 20:41: all three dispute and evidence txs succeeded, both statements are under 265 from the payer's and the seller's own addresses, `watch-dispute.mjs` says court 8, and the deployed API reads `disputed` with dispute 265.

## Changed in review

- The decision's reason quoted a sentence that is not in the booking terms. It now names the service time, which is.

## Open

The ruling of 265 was not in at 20:41. Once final: `API_URL=https://ethchiangmai-api.vercel.app BOOKING_ADDRESS=0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e node backend/scripts/booking-testnet.mjs check 0x3d401894c61019a606224249849f95597565d6ed8a5acd90181c78a7b1aa8fea`.
