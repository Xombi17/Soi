# Roadmap: blockchain (Piyush)

## Overview

Piyush's stream. Owns `blockchain/, shared/contracts/`. Full detail: `docs/SPEC.md` sections 3 and 4.1.

## Phases

- [x] **Phase 1: Foundry project, interfaces from section 3, `addresses.json`, `foundry.toml`** - 14:00-15:00
- [x] **Phase 2: `PromptPayTreasury` and all tests in 3.1** - 15:00-18:30
- [ ] **Phase 3: Deploy to Optimism Sepolia, then mainnet; verify; export ABI** - 18:30-22:00
- [ ] **Phase 4: `ProtectedBooking`, tests, dispute template, on Arbitrum Sepolia** - 22:00-03:30
- [ ] **Phase 5: If the sponsor confirms: Arbitrum One, court 34** - 03:30-05:00

## Phase Details

### Phase 1: Foundry project, interfaces from section 3, `addresses.json`, `foundry.toml`
**Goal**: Foundry project, interfaces from section 3, `addresses.json`, `foundry.toml`
**Depends on**: Nothing
**Success Criteria** (what must be TRUE):
  1. `forge build` clean (met)
**Window**: 14:00-15:00
**Plans**: none written, done directly

### Phase 2: `PromptPayTreasury` and all tests in 3.1
**Goal**: `PromptPayTreasury` and all tests in 3.1
**Depends on**: Phase 1
**Success Criteria** (what must be TRUE):
  1. `forge test` green (met: Piyush reports 27 tests)
**Window**: 15:00-18:30
**Plans**: none written, done directly

### Phase 3: Deploy to Optimism Sepolia, then mainnet; verify; export ABI
**Goal**: Deploy to Optimism Sepolia, then mainnet; verify; export ABI
**Depends on**: Phase 2
**Success Criteria** (what must be TRUE):
  1. code on both; `addresses.json` updated; team keys set (met on Optimism Sepolia; mainnet waits for the team's yes)
**Window**: 18:30-22:00
**Plans**: 1. Try the three refund cases of spec section 8 on the 60 s deploy. 2. Mainnet, only after Varad's testnet payment and a team decision.

### Phase 4: `ProtectedBooking`, tests, dispute template, on Arbitrum Sepolia
**Goal**: `ProtectedBooking`, tests, dispute template, on Arbitrum Sepolia
**Depends on**: Phase 3
**Success Criteria** (what must be TRUE):
  1. tests green; one court 8 dispute visible on the testnet dashboard
**Window**: start now, on Arbitrum Sepolia by 00:00 (was 22:00-03:30)
**Plans**:
  1. Contract and tests of spec 3.2, plus the `bookings` getter and `BookingStatusChanged` event. `rule()` never reverts for rulings 0 to 3. `extraData` has 3 words.
  2. Dispute template: answers labelled 1 pay seller, 2 refund payer, 3 split; `/ipfs/` policy.
  3. Deploy, add address and ABI to `@ethcm/contracts`, send Varad the deploy block. Exact shapes are in `handover.md`, Varad's section. Varad files the dispute.

### Phase 5: If the sponsor confirms: Arbitrum One, court 34
**Goal**: If the sponsor confirms: Arbitrum One, court 34
**Depends on**: Phase 4
**Success Criteria** (what must be TRUE):
  1. dispute id recorded (a final ruling there is not possible before the deadline: the appeal period alone takes about 18 h)
**Window**: 03:30-05:00
**Plans**: TBD
