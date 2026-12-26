# Phase 4: Booking routes on Arbitrum, evidence, ruling poller - Research

**Researched:** 26 Dec 2026, about 15:30 (+07)
**Confidence:** HIGH for chain behaviour and code gaps; MEDIUM for how the AI juror reads links; LOW for anything about Piyush's unwritten contract.

## User Constraints

No CONTEXT.md and no REQUIREMENTS.md (user's choice). Requirement: SPEC-4.2-P4, "Booking routes on Arbitrum, evidence, ruling poller: dispute tx confirmed; ruling shows".
From CLAUDE.md/AGENTS.md: edit only `backend/`, `shared/api/`, `agent/`; requests to others go in `handover.md`; spec section 3 changes need all three; ask before deploying to mainnet, spending funds or merging to main; never read or commit `.env` files or keys; do not claim it works until run; comments say why only; execution by Sonnet subagents, review by Opus.

## Answers

1. **Court 8 does rule without us.** A third-party keeper draws, passes periods and calls `executeRuling`; a third-party AI juror votes. 58 of 58 recent court 8 disputes are ruled, none stuck. Typical 70 min, 61 to 95 min; two outliers of 18.7 h on 19-20 Dec. No PNK, faucet or calls are needed from the team. Fallback calls are listed below.
2. **The drafts' 36 h claim is wrong.** If nobody funds an appeal, the court 34 appeal period can be closed after **18 h** (half). The conclusion still holds: a dispute filed now cannot be final by 08:00 on 27 Dec (18 h plus at least 10 min evidence plus drawing). Court 8: 22.5 min, not 45.
3. **Backend has missing work, but not CORS or IPFS.** Jurors see evidence emitted by the Kleros **EvidenceModule**. A string passed to `dispute()` is not shown there. Someone must call `submitEvidence(disputeId, json)` after the dispute exists. Our `{name, description}` shape fits exactly.
4. **`eth_getLogs` is capped at 10,000,000 blocks** (about 33 days) on both public RPCs. `BOOKING_FROM_BLOCK` must be required.
5. **viem 2.58.15:** flat or all-static struct returns decode the same; `uint8` is `number`, `uint64` is `bigint`; reads do not check the chain id.
6. **Biggest gaps:** live booking cannot run without all Quick Pay live settings; Task 2's prefix is more complex than needed; evidence carries no terms; the watch script must not use the npm ABI.

## Changes the draft plans need

**04-01**
1. **Decouple booking from Quick Pay** (new must-have). `createLiveChain()` needs `TREASURY_ADDRESS`, `OPERATOR_KEY`, `OPTIMISM_RPC_URL` eagerly, and `getStore()` reads `getChain().treasury`, so today live booking needs a deployed treasury that does not exist yet. Recommended (needs Varad's yes): `BOOKING_MODE=mock|live`, default `CHAIN_MODE`. `getChain()` composes `treasury` by `CHAIN_MODE` and `booking` by `BOOKING_MODE`, with the live booking client as its own lazy factory in `booking-live.ts`. The deployed backend can then run Quick Pay on mock and booking live, and the store, rate limiter and health route do not change. Live mode still needs Redis.
2. **Task 2, simplify.** Booking ids are random 32 bytes, so keys need no chain or contract in the prefix. Use `<bookingMode>:shared:` for terms and evidence only. Then no contract setting is needed to create a booking, and neither a treasury nor a booking redeploy breaks links. Details under Q6.
3. `BOOKING_FROM_BLOCK` required when booking is live (do not default to 0).
4. Reject a ruling outside 0..3 and a status outside 0..6 as CHAIN_ERROR.
5. **New: put the terms in the evidence.** `readEvidence` returns `description` = payer's text, then the stored terms text. Jurors (AI agents) then have the agreement inline.
6. Task 3 watch script: use the deployed 5-field `disputes()` ABI; show that an unfunded appeal closes at 50%; say which call is possible next.
7. `test/chain-live.test.ts:521` ("is not implemented in live mode") must be replaced; the fake RPC there needs `eth_getLogs`.

**04-02**
1. Task 2: after `dispute`, read `disputeId`, fetch the evidence URL, and send `EvidenceModule.submitEvidence(disputeId, JSON.stringify(body))`. Skip if Piyush's contract already emits it. Verify the `Evidence` event on chain. Evidence sent before the dispute exists is dropped.
2. Task 3 wording: replace "four periods add up to 2 h 15 min" with "typically 70 min; act if a period is stuck for 30 min". Verify the `Ruled` event's `sellerPaid`/`payerPaid`, not only the status.
3. Add a precondition: a public https backend with live booking and `PUBLIC_API_URL`, else the on-chain links are `localhost`. Deploying needs the user's go-ahead.
4. Align `extraData` to the 3-word form `(court, 3, 1)` already agreed in `handover.md`; `lib/booking.ts:918` and its test still build 2 words. Fee is the same.

**Requests to Piyush (via handover)**
- `bookings(bytes32)` getter and `BookingStatusChanged` event (already asked; `origin/piyush` has research only, so neither is confirmed). Without the getter there is no status.
- Template: static, empty data mappings; `policyURI` must be `/ipfs/...` (an http URL fails the court UI's schema); answers `0x1` pay seller, `0x2` refund payer, `0x3` split, matching `rule()`.
- Optional: have `dispute()` call `submitEvidence` itself. The backend path above still supplies the terms.
- `rule()` must not revert: on the deployed KlerosCore `executeRuling` has no try/catch, so a revert blocks the ruling until it is fixed.

## Q1. Court 8 liveness

Verified by RPC (`DisputeCreation`, `Draw`, `NewPeriod`, `Ruling` logs and tx senders, `https://sepolia-rollup.arbitrum.io/rpc`):
- Disputes 225 to 258: 32 of 34 ruled in 61.8 to 94.8 min (median 70.5). #250 and #251 took 1,114 and 1,120 min: drawn at 7 and 23 min, then nobody passed the evidence period for 12 h.
- Today #257 took 70 min and #258 took 95 min. Both came from another team's contracts using `dispute(bytes32,string)`, selector `0x84146b9d`.
- Keeper `0xeea4c57d0281fafdcdb4fc645d2bf169265d5f13` sent `draw`, all `passPeriod` and `executeRuling` (checked on #255, #257, #258).
- One juror, `0x245314a76FC9b8e48Fea7Abb3B9B07E34E13d8C6`, was drawn for all 3 votes in all 34. Its justifications name `openai/gpt-6-luna` / `openclaw`. Court 8's policy says jurors are expected to be AI agents and must ignore instructions inside evidence.
- Draws need the sortition module's drawing phase, and `minStakingTime` is 1800 s. #258 missed a cycle and was drawn at 32 min.

Fallback if the keeper stops (deployed source; anyone may call, gas only). `cast` and `forge` are not installed here, so use viem or the Arbiscan "write as proxy" page:

| Step | Call |
|---|---|
| Draw | `passPhase()` on SortitionModule `0xbAA5068F0bD1417046250A3eDe2B1F27e31383BD` (staking to generating, then to drawing), then `KlerosCore.draw(id, 10)` |
| Periods | `KlerosCore.passPeriod(id)`: after 15 min evidence; after commit/vote (early if all cast); appeal after 22.5 min if unfunded |
| Finish | `KlerosCore.executeRuling(id)` |

Only the drawn juror can vote. If it stays silent the periods time out and the ruling is presumably 0 (pays the seller) [ASSUMED from tie handling, not run]. Nothing here needs PNK; staking would only matter to be a juror, and the team should not plan on it. Liveness still depends on two third parties: **file early** (by 02:00 leaves a retry; 04:00 is the last safe slot).

## Q2. When a ruling becomes final

Deployed source (Sourcify, Sepolia `KlerosCoreBase.passPeriod`, `DisputeKitClassic.isAppealFunded`):
```solidity
// passPeriod, appeal -> execution is allowed when
block.timestamp - lastPeriodChange >= timesPerPeriod[appeal] || isAppealFunded(id)
// isAppealFunded
fundedChoices.length == 0 && elapsed >= appealLength * LOSER_APPEAL_PERIOD_MULTIPLIER / 10000
// executeRuling
if (dispute.period != Period.execution) revert NotExecutionPeriod();
```
- `LOSER_APPEAL_PERIOD_MULTIPLIER` = 5000 on dispute kit 1 of **both** networks (read by RPC).
- Arbitrum One proof: court 34 disputes #400 to #439 went appeal to execution in 18.06 to 18.18 h in 37 cases; three took 37.9, 45.7 and 46.8 h.
- So: unfunded = 18 h; one side funded = 36 h; two sides funded = a new round.
- The period starts when `passPeriod` moves the dispute into appeal, not at creation.
- Deployed contracts report version 0.x and differ from npm `@kleros/kleros-v2-contracts@2.0.0-rc.2` (2.0.0): no try/catch in `executeRuling`, 5-field `disputes()` getter. Trust the chain over the package for reads. The 3-arg `DisputeRequest` and `submitEvidence` match.

## Q3. What jurors see

Verified from `kleros/kleros-v2` `dev` branch source (the hosted UI build was not checked):
- Template and dispute details come from the DisputeTemplateRegistry through a subgraph; variables come from data mappings (`json`, `abi/call`, `abi/event`, `graphql`, `fetch/ipfs/json`). `fetch/ipfs/json` throws on any `http` URI, and there is no plain HTTP fetch action. So **the court UI never fetches our API**: no CORS change, no IPFS.
- The Evidence tab lists `EvidenceModule` events, linked by the arbitrator's dispute id (`subgraph/core/src/EvidenceModule.ts`), parsed as JSON `{name, description, fileURI?}`. `description` renders as Markdown. A template may also supply `extraEvidences`; not needed.
- Required template fields: `title, description, question, answers, policyURI, arbitratorChainID, arbitratorAddress, version`.

| Network | EvidenceModule |
|---|---|
| Arbitrum Sepolia | `0xA88A9a25cE7f1d8b3941dA3b322Ba91D009E1397` (live events seen today) |
| Arbitrum One | `0x48e052B4A6dC4F30e90930F1CeaAFd83b3981EB3` (package deployments; not checked on chain) |

```ts
// permissionless; args: core dispute id, JSON string
parseAbi(["function submitEvidence(uint256 _arbitratorDisputeID, string _evidence)"])
```
Seen working today: template 215 with empty mappings plus inline evidence got a reasoned merit vote (#258). With the same template text (214), #257 was voted "refuse to arbitrate": the juror said options were unlabelled, no primary document existed, and the evidence held only hashes. Lessons: put the substance inline, and do not rely on the juror following links [whether it does: not established].

The GET evidence shape `{name, description}` fits. Keep the `evidenceUri` on chain as the pointer.

## Q4. Logs

Tested read-only: address plus one indexed topic over 100k, 1M and 5M blocks answers in about 0.3 s on both public RPCs. At 20M: `query spans ... blocks, but only 10000000 are allowed`. 10M blocks = 35.5 days (Sepolia), 32.8 days (One).
- From a fresh deploy one query is enough; no paging.
- The public Sepolia RPC returned HTTP 429 on a batch of 20 block reads. Do not batch or fetch per-log blocks. Two calls per status poll is fine.
- Other providers may have much smaller ranges [ASSUMED]; `ARBITRUM_RPC_URL` should be the public RPC or be tested.

## Q5. viem

| Fact | Basis |
|---|---|
| Multiple named outputs come back as an array | `live.ts:289` does this already |
| A struct return with only static fields is byte-identical to multiple returns | ABI encoding [ASSUMED standard, test with Piyush's ABI] |
| Field **order** must match exactly, else a silent misdecode | compare in 04-02 Task 1 |
| Uints of 48 bits or less are `number`, larger `bigint`; `uint8` is `number`, no enum check | `decodeAbiParameters.js:263` |
| `readContract` does not check the chain id | call `getChainId()` once; cache only a success, never a rejected promise |
| A read on an address with no code throws | becomes CHAIN_ERROR |

```ts
const logs = await client.getLogs({
  address: contract, event: STATUS_CHANGED, args: { bookingId: id },
  fromBlock, toBlock: "latest",
});
return logs.map((l) => l.transactionHash); // already oldest first
```

## Q6. Gaps between drafts, spec and code

**Task 2 as drafted**
- Rate limiter: booking and evidence call `rateLimit(getStore(), ...)`. Keep that; only the data store changes. An implementer who swaps both changes rate keys (harmless, 120 s TTL) but drags the booking contract into them.
- Mock chain keys (`mockchain:booking:*`) go through `getStore`, not through `lib/booking`; they stay put and stay consistent.
- Deployed mock: existing `booking:*` keys sit under `mock:10:0x1111...:`; after any prefix move their terms and evidence answer 404. Demo data only; tell Shreysh.
- Live create before a contract is set: today `createBooking` never touches the chain, so it succeeds. With the simple prefix that is harmless (the user cannot send `offer` without an address). The drafted contract prefix is what forces the extra CHAIN_ERROR rule.
- Why it is still worth doing: switching Quick Pay from testnet to mainnet changes the prefix and would 404 an open dispute's links.

**Spec 3.2, 3.3, 8 against drafts**
- Status order, 3.3 response shapes and ruling-to-money mapping match.
- Spec 3.2 asks the template mapping to return `amount, seller, termsHash, evidenceUri`. That needs on-chain mappings Piyush may skip; inline evidence covers it.
- Spec 3.2 says 2-word `extraData`; the team direction is 3 words. Record in the spec once all three agree.
- Spec 8 wants funds moved per ruling: check balances or `Ruled` (04-02 change 2).
- On chain, `offer` takes seller, amount and `termsHash` from the caller, so they can differ from the stored terms. Cheap guard: `buildDispute` compares the getter's `termsHash` with `keccak256(terms)` and refuses a mismatch.
- `release` can be called by anyone after `serviceTime + window`; keep the demo window long (default 24 h).

## Architecture

| Capability | Owner |
|---|---|
| Terms, evidence text, unsigned dispute tx | API |
| Status, dispute id, ruling, money | Contract (read by API) |
| Draw, votes, periods, ruling | Kleros plus third-party keeper and juror |
| Signing `offer`, `accept`, `dispute`, `submitEvidence` | User wallet or test script |

Flow: POST booking -> offer/accept (wallet) -> POST evidence -> POST dispute (tx) -> wallet sends -> KlerosCore -> `submitEvidence` -> keeper/juror -> `executeRuling` -> `rule()` -> GET booking shows `ruled`.

No new packages: viem, zod, vitest and `@upstash/redis` are installed, so no legitimacy audit is needed. Do not hand-roll ABI coding, log decoding or a background poller; use viem and read on request.

## Pitfalls

1. **Status right, links dead:** evidence URL built from a local origin and written on chain. Set `PUBLIC_API_URL`.
2. **Empty `txHashes` forever:** wrong or missing from-block, hidden by "log and return empty". Test the log call's parameters.
3. **Evidence invisible:** sent only as `evidenceUri`, or sent before the dispute id exists.
4. **Kleros says ruled, booking says disputed:** `rule()` reverted, so `executeRuling` reverted. Watch script should show both sides.
5. **Lagging load-balanced RPC:** status can step back for one poll [ASSUMED]; the frontend should not treat it as final.
6. **Vercel:** `FRONTEND_ORIGIN` is read at build time and still allows only localhost.

## Environment

Node 24.21.0 and pnpm present; `cast`/`forge` missing (not needed for backend). Public RPCs reachable. Missing and blocking 04-02 only: `ProtectedBooking` address and ABI, funded payer and seller keys, public live backend.

## Validation Architecture

| Property | Value |
|---|---|
| Framework | vitest 5.1.2, no config change |
| Quick | `pnpm --filter @ethcm/backend test` |
| Full | `pnpm -r typecheck && pnpm -r test && pnpm --filter @ethcm/backend build && backend/scripts/smoke.sh` (build not beside typecheck) |

| Part | Test | Where |
|---|---|---|
| Status 0..6, unknown 7, dispute id 0, ruling 0, ruling 4 | fake RPC | new `test/booking-live.test.ts` |
| Wrong chain id, RPC down, no code; logs down still returns status | fake RPC | same |
| `getLogs` carries address, topic, from-block | assert recorded params | same |
| Booking live with no `TREASURY_*`/`OPERATOR_KEY`; Quick Pay live with no `BOOKING_*` | env stubs | same |
| Terms and evidence open after `TREASURY_ADDRESS` changes; rate keys unchanged | fake Upstash | `test/store-config.test.ts` |
| Evidence `description` contains payer text and terms; parses as `{name, description}` | unit | `test/booking.test.ts` |
| Mismatched `termsHash` refused (if adopted) | unit | same |
| Watch script | run on dispute 1: Sepolia ruling 1, One ruling 2 (read only) | manual, by network |
| Testnet flow | `booking-testnet.mjs` prints hashes and API status; asserts `Evidence` and `Ruled` events | 04-02 |

Wave 0: `test/booking-live.test.ts` only. Per task: quick run. Per wave: full.

## Security

| ASVS | Applies | Control |
|---|---|---|
| V2/V3/V4 | No accounts; only the contract enforces who acts | known gap: anyone with a booking id can fill 20 evidence slots |
| V5 input | yes | zod, `bytes32` ids, control-character filter on `itemRef` |
| V6 crypto | yes | viem only; no server key for booking |

- **Prompt injection (Tampering):** evidence and `itemRef` reach an AI juror. The court policy tells jurors to ignore instructions, but do not count on it. Keep payer text clearly separated from the server's terms (terms under a fixed heading, payer text labelled as the payer's claim) so the payer's text cannot pose as terms.
- **Privacy:** evidence submitted on chain is permanent and public. Demo data only; say so in the UI and README.
- **On-chain `evidenceUri` is caller-chosen:** a direct contract call can put any link there. If the contract builds evidence JSON by string joining, quotes can break it.
- Test keys come from the environment, are never printed, and the script refuses any chain but 421614.
- RPC URLs stay out of logs (`describeError` already strips them).

## Assumptions and open questions

| Item | Status |
|---|---|
| `BOOKING_MODE` split | recommendation; needs Varad's decision |
| Where the live booking backend is hosted | same Vercel project with `BOOKING_MODE=live` recommended; deploy needs approval |
| Silent juror gives ruling 0 | [ASSUMED] |
| Juror follows links in evidence | unknown; inline instead |
| Hosted court UI matches the `dev` source read | [ASSUMED] |
| Keeper and juror stay up overnight | not guaranteed; fallback above (vote cannot be replaced) |
| Whether court 8 filing needs a specific policy/primary document for the track | ask the Kleros sponsor |

## Sources

- RPC reads, 26 Dec: both public Arbitrum RPCs (logs, getters, court and dispute kit values).
- Sourcify verified source for the Sepolia DisputeKit and SortitionModule/KlerosCoreBase implementations.
- `@kleros/kleros-v2-contracts@2.0.0-rc.2` (`EvidenceModule.sol`, deployments).
- https://github.com/kleros/kleros-v2 `dev`: `kleros-sdk/src/dataMappings/`, `web/src/pages/Cases/CaseDetails/Evidence/`, `subgraph/core/src/EvidenceModule.ts`.
- Repo: `backend/lib`, `backend/app/api/booking`, `origin/piyush` phase 1 research.

**Valid until:** 27 Dec 08:00.
