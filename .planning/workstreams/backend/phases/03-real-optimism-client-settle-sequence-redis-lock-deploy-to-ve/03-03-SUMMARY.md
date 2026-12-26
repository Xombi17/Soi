---
phase: 03-real-optimism-client-settle-sequence-redis-lock-deploy-to-ve
plan: 03
subsystem: api
status: complete
completed: 2026-12-26
requirements-completed: [SPEC-4.2-P3]
---

# Phase 3 Plan 03: deploy and testnet payment Summary

**One payment on Optimism Sepolia went through our backend to `Settled`. Test USDC only; the THB payout is SIMULATED: no money was sent.** Task 4, the mainnet payment, is out of scope until the demo (Varad, 26 Dec).

Tasks 1 and 3 have their own notes: `03-03-TASK1-NOTES.md`, `03-03-TASK3-NOTES.md`. Task 2, the deploy, is in the backend `STATE.md`.

## The payment, 26 Dec about 17:50

Varad ran `backend/scripts/pay-testnet.mjs` against a local live-mode server with real Redis. 20 THB for 0.592739 USDC, ref `DEMO-0001`.

| What | Value |
|---|---|
| Order id | `0xf318a3c05d717dc0c5f06e560adac88548cf23cbfa157f6527540fab9d286675` |
| approve | `0x8f1bcbb39bf6dc01e07b8b650c7705a597ffd0565f27365dc8da614d99545c5e` |
| PaymentReceived | `0x94ab1238d463aefc252f03891c54054aebb5722b506e0ff1511802d9c12ebdb9` |
| ProcessingStarted | `0x67e22ddbbad5afe55f8f0c1ce41c8222356c5403f7834338200e2fddfeec9ed3` |
| Settled | `0x78dab7f8df8204f05f0d32b87e103707a0db8293a4061914fa3ce44b016a34b1` |

Checked on chain apart from the script: order status 3 (settled), one of each event for this order although settle was called twice, both settlement txs sent by the team operator. Live health passed with the real keys before the payment.

## Not verified
- Quick Pay on the deployed API: it is still on mock.
- A payment from the app.
- A real restart in mid-Processing (tests only, plan 05-01).
