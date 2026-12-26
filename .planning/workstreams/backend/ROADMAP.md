# Roadmap: backend (Varad)

## Overview

Varad's stream. Owns `backend/, shared/api/, agent/`. Full detail: `docs/SPEC.md` sections 3 and 4.2.

## Phases

- [x] **Phase 1: App scaffold, `shared/api` types, `ChainClient` and mock, `/api/health`** - 14:00-15:00
- [x] **Phase 2: All routes on the mock client: quote, settle, order, booking, dispute; rate; receipts; allowlist** - 15:00-18:30
- [x] **Phase 3: Real Optimism client, settle sequence, Redis lock, deploy to Vercel** - 18:30-22:30
- [x] **Phase 4: Booking routes on Arbitrum, evidence, ruling poller** - 22:30-03:00
- [x] **Phase 5: Retry and failure states, then agent script** - 03:00-05:00
- [ ] **Phase 6: Move USDC between Optimism and Arbitrum** and a seller agent - built, waits for one real transfer and one real accept
- [ ] **Phase 7: Accounts** - Firebase login, `/api/me`, login needed for quotes and bookings behind `AUTH_REQUIRED`; frontend half handed to Shreysh (`07-FRONTEND.md`)
- [ ] **Phase 8: Security and best-practices audit** - after accounts work. Only our own app may use the API, even for someone with a verified account (look at Firebase App Check); review every rate limit; what stays open without a login; logout and disabled accounts take up to an hour to be noticed. Password minimum stays 6 (Varad, 27 Dec)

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
**Plans**: 3, all done on testnet; the mainnet payment is out of scope until the demo

### Phase 4: Booking routes on Arbitrum, evidence, ruling poller
**Goal**: Booking routes on Arbitrum, evidence, ruling poller
**Depends on**: Phase 3
**Success Criteria** (what must be TRUE):
  1. dispute tx confirmed; ruling shows
**Window**: 22:30-03:00
**Plans**: 3, all done on testnet

### Phase 5: Retry and failure states, then agent script
**Goal**: Retry and failure states, then agent script
**Depends on**: Phase 4
**Success Criteria** (what must be TRUE):
  1. restart mid-`Processing` gives no double payout; agent files a testnet dispute
**Window**: 03:00-05:00
**Plans**: 2, both done on testnet

### Phase 6: Move USDC between Optimism and Arbitrum
**Goal**: one wallet can use its test USDC in both products
**Depends on**: frontend live mode
**Success Criteria** (what must be TRUE):
  1. a real 1 USDC transfer arrives, sent from the app
**Plans**: 3 (06-01 to 06-03), built on branch `phase6`
