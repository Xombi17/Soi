---
status: testing
phase: 05-retry-and-failure-states-then-agent-script
source: [05-01-SUMMARY.md, 05-02-SUMMARY.md]
started: 2026-12-26T21:01:00+07:00
updated: 2026-12-26T21:03:43+07:00
---

## Current Test

number: 6
name: Varad looks at the agent's case
expected: |
  https://sepolia.arbiscan.io/tx/0x663d601850a8628f4a7bc6197c108164fc673d1d9c9224847bf0aab536d1b96a opens and shows a successful dispute transaction,
  and the README describes the agent as Varad would tell a judge.
awaiting: user response

## Tests

### 1. A wrong key is caught before anyone pays
expected: A live server whose keys are not the contract's answers 503 on /api/health, names the setting in its log and never prints a key
result: pass
source: run by Claude, 21:03: throwaway keys against the real testnet contract gave HTTP 503, "OPERATOR_KEY is not the key of the contract's operator 0xf949…A670", no key in the log

### 2. The right keys are accepted
expected: The deployed API answers 200 on /api/health, live, chain 11155420
result: pass
source: run by Claude against the deployed API, 21:03

### 3. No double payout
expected: Settling a settled order again returns the same receipt; a server replaced in mid-Processing finishes the order with one payout
result: pass
source: run by Claude, 21:03: DEMO-0003 settled again on the deployed API with the same receipt. The restart itself is shown by two tests on a fake chain and Redis, not on a real server

### 4. The agent's rules and limits
expected: Dispute and release paths work; a wrong chain, target, amount or a hostile report changes nothing it may sign
result: pass
source: run by Claude, 21:03: 39 offline tests pass

### 5. The agent files a testnet dispute by itself
expected: The booking reads disputed through the deployed API, and both statements are on chain under the dispute
result: pass
source: run by Piyush at 20:12, checked by Claude on chain and through the API: dispute 265, court 8

### 6. Varad looks at the agent's case
expected: The dispute transaction opens on the explorer, and the README describes the agent as Varad would tell a judge
result: [pending]

## Summary

total: 6
passed: 5
issues: 0
pending: 1
skipped: 0
blocked: 0

## Gaps

None. Open outside this phase's criteria: the ruling and payout of dispute 265.
