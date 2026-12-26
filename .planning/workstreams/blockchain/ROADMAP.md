# Roadmap: blockchain (Piyush)

## Overview

Piyush's stream. Owns `blockchain/, shared/contracts/`. Full detail: `docs/SPEC.md` sections 3 and 4.1.

## Phases

- [ ] **Phase 1: Foundry project, interfaces from section 3, `addresses.json`, `foundry.toml`** - 14:00-15:00
- [ ] **Phase 2: `PromptPayTreasury` and all tests in 3.1** - 15:00-18:30
- [ ] **Phase 3: Deploy to Optimism Sepolia, then mainnet; verify; export ABI** - 18:30-22:00
- [ ] **Phase 4: `ProtectedBooking`, tests, dispute template, on Arbitrum Sepolia** - 22:00-03:30
- [ ] **Phase 5: If the sponsor confirms: Arbitrum One, court 34** - 03:30-05:00

## Phase Details

### Phase 1: Foundry project, interfaces from section 3, `addresses.json`, `foundry.toml`
**Goal**: Foundry project, interfaces from section 3, `addresses.json`, `foundry.toml`
**Depends on**: Nothing
**Success Criteria** (what must be TRUE):
  1. `forge build` clean
**Window**: 14:00-15:00
**Plans**: TBD

### Phase 2: `PromptPayTreasury` and all tests in 3.1
**Goal**: `PromptPayTreasury` and all tests in 3.1
**Depends on**: Phase 1
**Success Criteria** (what must be TRUE):
  1. `forge test` green (14 tests)
**Window**: 15:00-18:30
**Plans**: TBD

### Phase 3: Deploy to Optimism Sepolia, then mainnet; verify; export ABI
**Goal**: Deploy to Optimism Sepolia, then mainnet; verify; export ABI
**Depends on**: Phase 2
**Success Criteria** (what must be TRUE):
  1. code on both; `addresses.json` updated; team keys set
**Window**: 18:30-22:00
**Plans**: TBD

### Phase 4: `ProtectedBooking`, tests, dispute template, on Arbitrum Sepolia
**Goal**: `ProtectedBooking`, tests, dispute template, on Arbitrum Sepolia
**Depends on**: Phase 3
**Success Criteria** (what must be TRUE):
  1. tests green; one court 8 dispute visible on the testnet dashboard
**Window**: 22:00-03:30
**Plans**: TBD

### Phase 5: If the sponsor confirms: Arbitrum One, court 34
**Goal**: If the sponsor confirms: Arbitrum One, court 34
**Depends on**: Phase 4
**Success Criteria** (what must be TRUE):
  1. dispute id recorded
**Window**: 03:30-05:00
**Plans**: TBD
