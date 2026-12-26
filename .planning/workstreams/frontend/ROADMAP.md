# Roadmap: frontend (Shreysh)

## Overview

Shreysh's stream. Owns `frontend/, shared/qr/`. Full detail: `docs/SPEC.md` sections 3 and 4.3.

## Phases

- [x] **Phase 1: App scaffold, route map, `shared/qr` parser with tests (backend needs it in phase 2)** - 14:00-15:00
- [x] **Phase 2: All screens on fixtures, including failure states** - 15:00-18:30
- [ ] **Phase 3: WalletConnect, real pay flow, camera/upload/paste, receipt, test QR generator** - 18:30-22:30
- [ ] **Phase 4: Booking screens live, dispute status, ruling screen, evidence** - 22:30-03:00
- [ ] **Phase 5: Mobile polish, empty and error states** - 03:00-05:00

## Phase Details

### Phase 1: App scaffold, route map, `shared/qr` parser with tests (backend needs it in phase 2)
**Goal**: App scaffold, route map, `shared/qr` parser with tests (backend needs it in phase 2)
**Depends on**: Nothing
**Success Criteria** (what must be TRUE):
  1. parser passes on 5 real Thai QR payloads (met with 6 published library payloads; no photographed shop code tested yet)
**Window**: 14:00-15:00
**Plans**: 1/1 complete

### Phase 2: All screens on fixtures, including failure states
**Goal**: All screens on fixtures, including failure states
**Depends on**: Phase 1
**Success Criteria** (what must be TRUE):
  1. click-through demo with no wallet or network (met, clicked through at 390 and 1440 wide, and mostly at 320)
**Window**: 15:00-18:30
**Plans**: none written, done directly

### Phase 3: WalletConnect, real pay flow, camera/upload/paste, receipt, test QR generator
**Goal**: WalletConnect, real pay flow, camera/upload/paste, receipt, test QR generator
**Depends on**: Phase 2
**Success Criteria** (what must be TRUE):
  1. pays the deployed contract on the demo phone
**Window**: start now, done by 22:30 (was 18:30-22:30)
**Plans**:
  1. Read `NEXT_PUBLIC_QUICKPAY` and `NEXT_PUBLIC_API_URL`. Connect quote, settle and order to the mock API at https://ethchiangmai-api.vercel.app: it accepts calls from the live site and `localhost:3000`.
  2. WalletConnect on Optimism Sepolia: approve, then `payPromptPay`, with address and ABI from `@ethcm/contracts`.
  3. Switch to the testnet backend when Varad says it is on. Pay from a phone.
  4. Change the copy that says nothing leaves the wallet, and settle the token picker and Top Up questions in `.planning/CHECKLIST.md`.

### Phase 4: Booking screens live, dispute status, ruling screen, evidence
**Goal**: Booking screens live, dispute status, ruling screen, evidence
**Depends on**: Phase 3
**Success Criteria** (what must be TRUE):
  1. shows Disputed to Ruled with the split
**Window**: 22:30-03:00
**Plans**:
  1. Needs `ProtectedBooking` on Arbitrum Sepolia. Offer, accept, dispute from the wallet, then the evidence transaction: steps in `backend/README.md`, "Live booking".
  2. Poll the status every 15 s and show the ruling and split.

### Phase 5: Mobile polish, empty and error states
**Goal**: Mobile polish, empty and error states
**Depends on**: Phase 4
**Success Criteria** (what must be TRUE):
  1. no dead buttons
**Window**: 03:00-05:00
**Plans**: TBD
