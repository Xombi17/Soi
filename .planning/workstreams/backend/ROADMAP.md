# Roadmap: backend (Varad)

## Overview

Varad's stream. Owns `backend/, shared/api/, agent/`. Full detail: `docs/SPEC.md` sections 3 and 4.2.

## Phases

- [x] **Phase 1: App scaffold, `shared/api` types, `ChainClient` and mock, `/api/health`** - 14:00-15:00
- [x] **Phase 2: All routes on the mock client: quote, settle, order, booking, dispute; rate; receipts; allowlist** - 15:00-18:30
- [ ] **Phase 3: Real Optimism client, settle sequence, Redis lock, deploy to Vercel** - 18:30-22:30
- [ ] **Phase 4: Booking routes on Arbitrum, evidence, ruling poller** - 22:30-03:00
- [ ] **Phase 5: Retry and failure states, then agent script** - 03:00-05:00

## Phase Details

### Phase 1: App scaffold, `shared/api` types, `ChainClient` and mock, `/api/health`
**Goal**: App scaffold, `shared/api` types, `ChainClient` and mock, `/api/health`
**Depends on**: Nothing
**Success Criteria** (what must be TRUE):
  1. health returns the mode
**Window**: 14:00-15:00
**Plans**: 1 (01-01)

### Phase 2: All routes on the mock client: quote, settle, order, booking, dispute; rate; receipts; allowlist
**Goal**: All routes on the mock client: quote, settle, order, booking, dispute; rate; receipts; allowlist
**Depends on**: Phase 1
**Success Criteria** (what must be TRUE):
  1. `backend/scripts/smoke.sh` passes on mock
**Window**: 15:00-18:30
**Plans**: 2 (02-01, 02-02)

### Phase 3: Real Optimism client, settle sequence, Redis lock, deploy to Vercel
**Goal**: Real Optimism client, settle sequence, Redis lock, deploy to Vercel
**Depends on**: Phase 2
**Success Criteria** (what must be TRUE):
  1. one real payment reaches `Settled`
**Window**: 18:30-22:30
**Plans**: 3 (03-01 and 03-02 done; 03-03 has the testnet and mainnet payments left)

### Phase 4: Booking routes on Arbitrum, evidence, ruling poller
**Goal**: Booking routes on Arbitrum, evidence, ruling poller
**Depends on**: Phase 3
**Success Criteria** (what must be TRUE):
  1. dispute tx confirmed; ruling shows
**Window**: 22:30-03:00
**Plans**: 3 (04-01, then 04-03: need nothing from others; 04-02 last: needs Piyush's contract)

### Phase 5: Retry and failure states, then agent script
**Goal**: Retry and failure states, then agent script
**Depends on**: Phase 4
**Success Criteria** (what must be TRUE):
  1. restart mid-`Processing` gives no double payout; agent files a testnet dispute
**Window**: 03:00-05:00 (05-01 can start now)
**Plans**: 2 (05-01 needs nothing from others; 05-02 after 04-02)
