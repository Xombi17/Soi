---
phase: 04-booking-routes-on-arbitrum-evidence-ruling-poller
plan: 02
status: in_progress
subsystem: backend
tags: [kleros, arbitrum-sepolia, protected-booking, abi]
requires:
  - "ProtectedBooking on Arbitrum Sepolia and its ABI in @ethcm/contracts"
provides:
  - "BOOKING_ABI checked against the deployed contract"
  - "3-word dispute extraData, equal to the contract's own"
affects: [backend booking routes, booking-testnet.mjs]
key-files:
  created:
    - backend/test/booking-abi.test.ts
  modified:
    - backend/lib/chain/booking-abi.ts
    - backend/lib/booking.ts
    - backend/test/booking.test.ts
    - backend/test/booking-live.test.ts
    - backend/scripts/smoke.sh
    - backend/README.md
    - backend/CLAUDE.md
actuals:
  tokens: 3843
  tasks: 1
  commits: 3
commits: 3
plan_head_before: 691da93b312fab602dfe493fad1cabe944e580f2
plan_head_after: cfc21a00f9792fa0ad1595f23c50e3759f24fbe0
---

# Phase 4 Plan 02: Deployed booking contract (Task 1 of 4)

What the backend decodes and encodes now matches ProtectedBooking on Arbitrum Sepolia (testnet, court 8), checked by tests and by read-only calls to the chain. Tasks 2 to 4 are not started: Task 2 is Varad's decision.

Contract `0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e`, chain 421614, deploy block 341183149, templateId 216.

## Task commits

- `971a432` Check the booking ABI against the deployed ProtectedBooking
- `16cae54` Encode the dispute kit in the booking extraData
- `cfc21a0` Document the Arbitrum Sepolia booking settings

## Compared signatures

| Compared | Result |
| --- | --- |
| `bookings(bytes32)` outputs, names, types and order (10) | same |
| `BookingStatusChanged(bytes32 indexed bookingId, uint8 status)`, indexed field, topic `0x41531607...2ab28a5` | same |
| Status order: None, Offered, Accepted, Released, Disputed, Ruled, Refunded | same as `BOOKING_STATUSES` |
| `dispute(bytes32,string)`, selector `0x84146b9d` | same; the contract names the second input `_evidenceUri`, ours now does too |
| `offer` and `accept` as used by `booking-testnet.mjs` | same |
| `extraData` | different: ours was 2 words, the contract sends 3 (court 8, 3 jurors, kit 1). Changed |
| Arbitrator `0xE8442307d36e9bf6aB27F1A009F95CE8E11C3479` | same, read on chain |
| Court 8, 3 jurors, USDC `0x75faf114...AA4d`, MAX_AMOUNT 5000000 | same |

`rule()` for rulings 0 to 3, from the source: it returns early when the booking is already ruled, otherwise needs the arbitrator as caller and status Disputed. Only a failing USDC transfer could revert it. Not exercised on chain.

Spec 3.2 still shows 2-word `extraData`. It is a shared file and was not edited.

## What the API returns per status

| Status | `GET /api/booking/:id` |
| --- | --- |
| `none` | `{status, txHashes: []}` |
| `offered`, `accepted`, `released`, `refunded` | `{status, txHashes}` |
| `disputed` | plus `disputeId` |
| `ruled` | plus `disputeId` and `ruling` |

`refunded` comes only from `cancel`. A booking refunded by ruling 2 reads `ruled`.

## `offer`, `accept`, `dispute` against `POST /api/booking`

| Contract requires | Our API | Result |
| --- | --- | --- |
| booking id unused | 32 random bytes | ok |
| seller not zero | allowlisted seller only | ok |
| `0 < amount <= 5000000` | rejects 0 and above 5 USDC | ok |
| `acceptDeadline <= serviceTime` | clamps to `serviceTime` | ok |
| `complaintWindow` in seconds | minutes times 60 | ok |
| accept: the seller, `now <= acceptDeadline` | returns that deadline | ok |
| dispute: payer, Accepted, `now <= serviceTime + complaintWindow` | not checked by the API; the contract enforces it | ok |
| `msg.value >= arbitrationCost(extraData)` | `value` is the cost of the same `extraData` | ok |

No mismatch found. The response does not carry the amount or the seller: the client passes its own, the amount in 6-decimal units, after an `approve`. A `serviceTime` only seconds ahead is accepted by the API and can be offered, but leaves the seller no time to accept.

## `disputeId` 0 and `ruling` 0

Not misread. The contract returns 0 for both before a dispute, and `booking-live.ts` decides by status, not by value. `lib/booking.ts` tests `!== undefined`, so `"0"` and `0` reach the response; `booking-testnet.mjs` tests `=== undefined`. Tests cover dispute id 0 and ruling 0. The frontend does not read this route yet; when it does it must not test these fields for truth.

## Live read (read only, no keys, nothing sent)

A temporary vitest file, deleted afterwards, used `createLiveBooking()` against `https://sepolia-rollup.arbitrum.io/rpc` with a memory store. Latest block 341186323.

```
smoke getBooking: {"status":"released","termsHash":"0x4c94867f267a9e3e78128b06a3d69d4f03180b9f1d28b0ce4daf8e622a73f7e1","txHashes":["0xf3bc47fb7f4d27dd6040801812469a47d30b6a6873bc8aef6b0606b7cb0279ab","0xc87b2f1daf0d3b7c7d8d7b02a0f2a100ad16df0ff8bc9b49da24f309afd71a8e","0x07a6e652f5ad103674687af745d2fa1ba0e048c0757fd9cd2dd953bae3f74f3d"]}
smoke GET body: {"status":"released","txHashes":["0xf3bc47fb7f4d27dd6040801812469a47d30b6a6873bc8aef6b0606b7cb0279ab","0xc87b2f1daf0d3b7c7d8d7b02a0f2a100ad16df0ff8bc9b49da24f309afd71a8e","0x07a6e652f5ad103674687af745d2fa1ba0e048c0757fd9cd2dd953bae3f74f3d"]}
smoke raw bookings(): ["0x86C23956e64C9Af42Df26a83765102da10F0aFe1","0x8D4e6059DCF8c3773c353c30F9b1c0AE5f98e795","100000","1798452814","1798283614","86400","0x4c94867f267a9e3e78128b06a3d69d4f03180b9f1d28b0ce4daf8e622a73f7e1","0","0",3]
unknown getBooking: {"status":"none","termsHash":"0x0000000000000000000000000000000000000000000000000000000000000000","txHashes":[]}
our dispute extraData: "0x000000000000000000000000000000000000000000000000000000000000000800000000000000000000000000000000000000000000000000000000000000030000000000000000000000000000000000000000000000000000000000000001"
contract extraData(): the same 96 bytes
our dispute arbitrationCost / value / to / chainId: ["810000000000000","810000000000000","0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e",421614]
2-word extraData cost, for comparison: "810000000000000"
unoffered dispute refused: ["NOT_ALLOWED","the booking on chain does not carry these terms"]
logged errors: 0
```

The arbitration cost is 0.00081 ETH. To build that tx for a booking never offered on chain, the terms-hash check was stood aside for that one call.

Simulations with `eth_call`, using a booking made by our `createBooking`:

```
offer with our values: ERC20: transfer amount exceeds allowance   (every require before the USDC pull passed)
offer amount 5000001: bad amount
offer amount 0: bad amount
offer deadline after service: deadline after service
offer reusing the smoke id: booking exists
accept by the seller (state override: Offered): succeeds
our dispute tx, unchanged (state override: Accepted): succeeds
our dispute tx, 1 wei short (same override): insufficient fee
```

The override writes the booking into the contract's storage for that one call only. It shows the contract and KlerosCore take our calldata and value; it is not a mined transaction.

## `booking-testnet.mjs`

Agrees with the deployed contract: `offer` and `accept` signatures, argument order, dispute selector, USDC address, deadlines taken from the API, fee limit above the 0.00081 ETH cost. It does not build `extraData`. Not changed. Its EvidenceModule address is not part of this contract and was not checked here.

## Checks

- `pnpm -r typecheck`: passed.
- `pnpm -r test`: backend 557 (22 files), contracts 12, frontend 22, qr 40; 0 failed. Backend was 551 before.
- `pnpm --filter @ethcm/backend build`: passed.
- `backend/scripts/smoke.sh`: `smoke: 19 checks, 0 failed`, exit 0.
- Swapping `disputeId` and `ruling` in the getter failed 2 of the 6 tests in `booking-abi.test.ts`; restored, 6 passed.

## Deviations from plan

1. The ABI is a typed copy held to the package JSON by `booking-abi.test.ts`, not imported from `@ethcm/contracts` (D-10): a JSON import loses viem's types, and the treasury ABI already works this way.
2. New test file `backend/test/booking-abi.test.ts`, not in the plan's list.
3. `package.json`, `next.config.ts`, the lockfile and `booking-live.ts` needed no change.
4. `booking-live.test.ts` now passes 3-word `extraData` in its cost test.
5. `backend/README.md` and `backend/CLAUDE.md` updated now instead of in Task 3, because they said the contract did not exist.
6. The precondition names `origin/main` or `origin/mergedTest`; neither local ref has the ABI. It reached `varad` by a direct merge of `origin/piyush` (`8dbbac8`), made before this run.
7. `STATE.md`, `ROADMAP.md`, `handover.md` and `CHECKLIST.md` not touched: the coordinator updates them after review.

## Noted, outside this task

- The dispute template's data mappings are `[]` (`blockchain/script/templates/booking-mappings.json`), while spec 3.2 says they return amount, seller, termsHash and evidenceUri. Jurors therefore see terms and claim only through the Evidence event, so `submitEvidence` must be sent in Task 3.

## Next

Task 2: Varad approves the deploy and the test spending.

## Self-Check: PASSED

The created file exists and `971a432`, `16cae54`, `cfc21a0` are ancestors of HEAD.
