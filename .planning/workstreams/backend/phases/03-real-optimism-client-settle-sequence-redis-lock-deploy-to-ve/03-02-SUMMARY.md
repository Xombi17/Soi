---
phase: 03-real-optimism-client-settle-sequence-redis-lock-deploy-to-ve
plan: 02
subsystem: chain
tags: [viem, optimism, treasury, settle, health]
status: complete

requires:
  - phase: 02-02
    provides: "ChainClient interface, mock client, settle sequence, routes"
provides:
  - "Live TreasuryClient for PromptPayTreasury on OP Mainnet and OP Sepolia"
  - "Live-mode /api/health that checks the chain id and the contract code"
affects: [backend 03-01, backend 03-03, backend phase 4, blockchain deploy]

tech-stack:
  added: []
  patterns:
    - "viem's receipt waiter hides RPC failures: after its timeout, ask once more"
    - "The live client is tested with a custom viem transport; health with a stubbed fetch"

key-files:
  created:
    - backend/lib/chain/live.ts
    - backend/lib/chain/treasury-abi.ts
    - backend/test/chain-live.test.ts
  modified:
    - backend/lib/chain/index.ts
    - backend/app/api/health/route.ts
    - backend/test/health.test.ts
    - backend/.env.example

key-decisions:
  - "After a payment receipt timeout, one direct lookup separates TX_NOT_FOUND from CHAIN_ERROR"
  - "Replacement detection is off for operator writes too"
  - "Live booking methods throw CHAIN_ERROR until phase 4"

requirements-completed: [SPEC-4.2-P3]

actuals:
  tokens: 9700
  tasks: 2
  commits: 2
commits: 2
plan_head_before: 35f8a097278caab3e684265884222a1f34177f10
plan_head_after: 71e4858f49df75f1c01cf389c714ba82ab6bd02a

duration: 7min
completed: 2026-12-26
---

# Phase 3 Plan 02: Live Optimism client Summary

**`CHAIN_MODE=live` now verifies payments and sends `markProcessing` and `recordSettlement` on the spec 3.1 contract, and health reports whether that contract is really there. Nothing was sent to any network; the contract address is still to come from Piyush.**

## Commits

| Task | Commit | What |
| --- | --- | --- |
| 1 | `01a7bff` | `live.ts`, `treasury-abi.ts`, `getChain()`, `.env.example`, tests |
| 2 | `71e4858` | live health check and tests |

## Checks

- `pnpm -r typecheck`: exit 0.
- `pnpm -r test`: 14 files, 309 tests passed (256 before this plan).
- `pnpm -r build`: exit 0.
- `backend/scripts/smoke.sh`: 19 checks, 0 failed.
- Built server, `CHAIN_MODE=live`, `https://sepolia.optimism.io`, throwaway operator key:
  - address with no code: 503 `ok:false`
  - control, predeploy `0x4200000000000000000000000000000000000006` (has code): 200 `ok:true`
  - control, same address with `TREASURY_CHAIN_ID=10`: 503 `ok:false`

## must_haves and their tests

| Truth | Tests (`backend/test/`) |
| --- | --- |
| Accepted only for our contract's exact `PaymentReceived` | `chain-live`: "accepts the exact payment", "rejects a payment with another %s" (all five), "rejects the right event from another contract", "rejects a reverted tx" |
| An RPC failure is CHAIN_ERROR, never TX_NOT_FOUND | `chain-live`: "says CHAIN_ERROR, not TX_NOT_FOUND, when %s fails", "says CHAIN_ERROR when the RPC is down", "does not call an order expired while the RPC is down" |
| Writes resolve only when mined with success and visible | `chain-live`: "sends markProcessing ...", "sends recordSettlement ...", "fails when the tx reverts on chain", "gives up after 30 s ...", "resolves only once reads show the new status", "fails if reads never show the new status" |
| Live health ok only on the right chain with code | `health`: "is ok when ...", "is 503 with the RPC ...", "is 503 without %s", "is 503 with a null contract ..." |

The revert, timeout and never-visible tests drive `markProcessing`; `recordSettlement` uses the same function.

## Deviations from Plan

**1. [Rule 1 - Bug] viem's receipt waiter reports a dead RPC as "not found"**
`waitForTransactionReceipt` swallows errors from its first lookup and from block polling, so with the RPC down it ends in the same timeout error. Mapping that to TX_NOT_FOUND would break the second must_have. After a timeout the client now calls `getTransactionReceipt` once. Confirmed by removing it: the "RPC down" test then fails.

**2. [Rule 1 - Bug] Replacement detection off for operator writes**
The plan asks for `checkReplacement: false` only on verification. With it on, a write wait could return the receipt of another order's tx on the same nonce.

**3. [Rule 3] Small additions for health**
`createLiveChain` returns `ChainClient` plus `check()`; `lib/chain` also exports `getLiveChain`, `configuredChain` and `configuredTreasury`. The booking stub reports chain 42161 and the zero address. `GET` became async, so `health.test.ts` awaits it.

## Requests for other owners

**`lib/errors.ts` (03-01):** `errorResponse` returns early for `ApiException` and logs nothing, so the `cause` of every live CHAIN_ERROR is lost. Please log CHAIN_ERROR and its cause through the sanitized logger; those causes carry the RPC URL.

## Facts for backend/CLAUDE.md and README.md

- Live settings: `TREASURY_ADDRESS`, `OPTIMISM_RPC_URL`, `OPERATOR_KEY`, and `QUOTE_SIGNER_KEY` for quotes. `OPERATOR_KEY` must differ from `QUOTE_SIGNER_KEY`.
- `TREASURY_CHAIN_ID`: unset means 10 (mainnet); 11155420 for OP Sepolia.
- Settings are read once per process: restart after changing one.
- Live health: 200 only if the RPC is on that chain and the address has code, answered within 5 s. It does not check the operator's role or gas, the quote signer, or Redis.
- Live booking: `GET /api/booking/:id` and dispute answer CHAIN_ERROR until phase 4. Create, terms and evidence still work.
- `lib/chain/treasury-abi.ts` is a copy of spec 3.1, to be replaced by `@ethcm/contracts`.
- The trap "`CHAIN_MODE=live` is not implemented" is stale: remove it.

## Settle safety notes

No path found that pays out before `markProcessing` is mined, or pays twice. Limits worth knowing:

- "already known" means the node already holds that exact tx. Sending again with a new nonce, as the plan says, can leave a second tx that reverts on chain and a CHAIN_ERROR that clears on retry. The contract's status check prevents any double effect.
- The three nonce attempts have no pause between them. If the RPC's pending count lags, two or more orders settling at once can exhaust them; a retry is safe.
- A slow or hanging RPC can push a settle past the 120 s route limit planned in 03-01. The next call resumes from the chain status, after the 150 s lock expires.
- The RPC's chain id is checked by health, not per payment (spec 3.3 step 1 says "chain 10"). A wrong RPC cannot accept a `markProcessing` signed for the configured chain, so it cannot start a payout.

## Not verified

- No transaction was sent: nonce error texts, gas estimation, `eth_fillTransaction` and receipt timing are tested only against the fake RPC.
- No deployed contract: the ABI is checked against the spec text only.
- Not run on Vercel.

## Next

03-03 needs Piyush's address and ABI, the operator set on the contract, and gas on the operator account.

## Self-Check: PASSED

The three created files exist; `01a7bff` and `71e4858` are in the branch history.
