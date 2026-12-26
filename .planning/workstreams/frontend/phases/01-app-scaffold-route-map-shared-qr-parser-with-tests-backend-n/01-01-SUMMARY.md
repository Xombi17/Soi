---
phase: 01-app-scaffold-route-map-shared-qr-parser-with-tests-backend-n
plan: 01
subsystem: ui
tags: [promptpay, emvco, qr, pnpm-workspace, nextjs]

requires: []
provides:
  - "@ethcm/qr package: parsePromptPay and crc16, zero dependencies, no build step"
  - "Frontend QR reading through @ethcm/qr"
  - "frontend/ROUTES.md route map"
affects: [backend phase 2, frontend phase 2]

actuals:
  tokens: 4273
  tasks: 3
  commits: 3
commits: 3
plan_head_before: 9d8b95c28347e99aec7c7e77d986917a2835f7de
plan_head_after: 90a88ddf1be8310bafbe608b14a15d73163b8b97

tech-stack:
  added: []
  patterns:
    - "Shared workspace package ships TypeScript source; consumers add it to transpilePackages"

key-files:
  created:
    - shared/qr/package.json
    - shared/qr/src/index.ts
    - shared/qr/src/index.test.ts
    - shared/qr/CLAUDE.md
    - frontend/ROUTES.md
  modified:
    - frontend/lib/qr.ts
    - frontend/package.json
    - frontend/next.config.ts
    - pnpm-lock.yaml

key-decisions:
  - "Parser is strict: duplicate tags, leftover bytes and tag 29 combined with tag 30 are rejected"
  - "Frontend QrResult leaves the payee id out"

requirements-completed: []

duration: 6min
completed: 2026-12-26
status: complete
---

# Phase 1 Plan 01: Shared PromptPay parser and route map Summary

**`@ethcm/qr` parses PromptPay codes with strict TLV and CRC checks, the frontend reads QR codes through it, and `frontend/ROUTES.md` maps 5 built and 5 planned routes.**

## Performance

- **Duration:** about 6 min
- **Started:** 2026-12-26T07:21:49Z
- **Completed:** 2026-12-26T07:27:24Z
- **Tasks:** 3 of 3

## Task Commits

1. **Task 1: one published payload through @ethcm/qr** - `d11b234` (feat)
2. **Task 2: vectors, rejection cases, backend notes** - `53e92d7` (test)
3. **Task 3: frontend uses the parser, route map** - `90a88dd` (feat)

All three are pushed to `origin/shreysh`. This summary is not committed.

## Verification

| Command | Result |
| --- | --- |
| `pnpm --filter @ethcm/qr test` | 39 tests, 39 pass, 0 fail |
| `pnpm --filter frontend test` | 4 tests, 4 pass, 0 fail |
| `pnpm --filter frontend typecheck` | exit 0 |
| `pnpm --filter frontend build` | exit 0; routes `/`, `/pay`, `/receipt`, `/test-qr`, `/top-up` |
| `grep -q 'from "@ethcm/qr"' frontend/lib/qr.ts && ! grep -q "function tlv" frontend/lib/qr.ts` | exit 0 |
| `pnpm install --frozen-lockfile` | exit 0 |

pnpm was run as `pnpm_config_manage_package_manager_versions=false npx -y pnpm@12.8.1`. Both test suites also pass with `node --test` on Node 24.21.0.

## Phase check: real payloads

6 published PromptPay payloads pass. They come from the open-source test suites of dtinth/promptpay-qr and kittinan/php-promptpay-qr. **No photographed shop code has been tested.**

## Behaviour changes in the frontend

A code that used to read as PromptPay now reads as unsupported when it has an invalid amount (the planned change), and also when it has duplicate or leftover TLV data, carries tag 30 beside tag 29, has a malformed payee id, names a country other than TH, or is over 512 characters. On screen this changes the message from "This shop is not in the demo" to "This QR is not supported". No payment path changes.

## Deviations from Plan

- **Task 1 RED:** the first failing run was `ERR_MODULE_NOT_FOUND`, so a temporary stub was added to get 3 assertion failures before implementing. The stub was not committed.
- **Task 2 RED:** none. The new tests passed on first run because task 1 implemented the full check list.
- **Lockfile (task 1):** plain `install` reported the lockfile as up to date and did not add `shared/qr`. `install --lockfile-only --fix-lockfile` added it.
- **Extra test cases:** missing tag 29, non-digit id, amount over 13 characters, duplicate sub-tag, an object after the CRC, 512 characters accepted, and an accepted synthetic baseline.
- **Commit trailer:** `Claude Opus 5.6`, as the orchestrator asked; the executor was Sonnet 5.6.

## Open points

- Sub-tags of tag 29 other than 00 to 03 are ignored, as the plan specifies. A code with 01 and 04 is accepted and reads the phone number. If 04 is a bank account payee id, T-01-02 ("more than one payee id") suggests rejecting it. Not verified against the standard.
- `frontend/CLAUDE.md` does not yet say that `lib/qr.ts` uses `@ethcm/qr`; that file belongs to the orchestrator for now.

## Known Stubs

None added by this plan. The built routes still run on demo data, as before.

## Self-Check: PASSED

The created files are in the task commits, and `d11b234`, `53e92d7` and `90a88dd` are ancestors of HEAD.

## Review

The reviewer added one rule in `3104f89`: any tag 29 sub-tag beside the AID and one payee id is rejected. Tests are now 40 of 40.
