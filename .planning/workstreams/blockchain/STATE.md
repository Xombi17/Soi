---
workstream: blockchain
created: 2026-12-26
---

# Project State

## Current Position

**Status:** In progress
**Current Phase:** Phase 4 - ProtectedBooking, tests, dispute template, on Arbitrum Sepolia
**Last Activity:** 2026-12-27 05:50 +07
**Last Activity Description:** Payload security/privacy hardening (docs/PRIVACY-SECURITY.md). Removed tracked KBank sandbox credential literals and `backend/lib/bank/try-api.mjs`; KBank sandbox now needs env consumer key/secret. Sensitive GETs switched to `privateRoute` → `Cache-Control: no-store`; frontend GET cache no-store and `Referrer-Policy: no-referrer`. Added CSP via `frontend/lib/security.ts` + `next.config.ts` (script/style still `'unsafe-inline'` for Next static pages; RPC/Firebase/WalletConnect/Circle allowlists). Scanned QR payloads and dispute drafts are memory-only (no sessionStorage). HTTPS validation in frontend/backend URL helpers rejects non-local `http://` for API/RPC/bridge RPC/origin envs; runtime API guard; localhost exception for dev/tests. AES-256-GCM field encryption at rest for account names, traveller outcomes, booking terms and evidence; legacy plaintext reads; `DATA_ENCRYPTION_KEY` required in live/production, dev key in mock. Error logging now names + first lines only, strips stacks/request bodies/tokens/URLs/Upstash commands; frontend crash log name only. Backend 958 tests (37 files), frontend 156, typecheck/live builds pass; local CSP header and `/bridge` Playwright check passed; insecure API URL build fails. Not deployed; hosted testnet needs `DATA_ENCRYPTION_KEY`, KBank env if sandbox on, `AUTH_REQUIRED=on`, `APP_CHECK=on`, `AUDIT_ADMIN_KEY`. Earlier AML demo controls remain (simulated check gate, bridge caps 0.01/tx + 0.02/day wallet/account + 0.05/day global, pause, static demo block list, audit admin route). Pending user 0.01 ETH tx still waits for ~0.0035 OP Sepolia ETH; direct Executor relay arrival unverified; live Quick Pay remains old Circle-USDC.

## Progress

**Phases Complete:** 2
**Current Plan:** Phase 4 contract/deploy done; all testnet disputes final — 260 Ruled 0, 261 Ruled 1, 262 Ruled 2, 265 Ruled 2; flow GUI PR #39 merged; docs updated; tUSD bridge stack built and payout live-tested locally; testnet-only AML/KYC demo controls implemented (`docs/AML-DEMO.md`); payload security/privacy hardening implemented (`docs/PRIVACY-SECURITY.md`: no tracked sandbox creds, no-store sensitive GETs, CSP, memory-only QR/drafts, HTTPS validation, AES-256-GCM field encryption, log redaction); one pending 0.01 ETH request awaits ~0.0035 ETH top-up of payout wallet `0x001b…F601`; direct Executor relay arrival still unverified; not yet deployed; hosted testnet needs `DATA_ENCRYPTION_KEY`, `AUTH_REQUIRED=on`, `APP_CHECK=on`, `AUDIT_ADMIN_KEY`; main synced (`91e00b4` before this piyush work).

## Session Continuity

**Stopped At:** Testnet contracts + templates live; disputes 260/261/262/265 finalized; tUSD stack deployed and smoke-tested on OP Sepolia; `/bridge` compact one-click UI + backend quote/payout built and live payout tested; AML/KYC demo controls implemented (`docs/AML-DEMO.md`); payload/privacy hardening implemented (`docs/PRIVACY-SECURITY.md`: no tracked sandbox creds, no-store sensitive GETs, CSP, memory-only QR/drafts, HTTPS validation, AES-256-GCM field encryption, log redaction; tests backend 958/frontend 156); pending user 0.01 ETH tx waits for ~0.0035 ETH top-up; direct relay arrival unconfirmed; hosted deploy pending with `DATA_ENCRYPTION_KEY`, `AUTH_REQUIRED=on`, `APP_CHECK=on`, `AUDIT_ADMIN_KEY`, KBank env; old live API/site still on Circle-USDC; mainnet out of scope.
**Resume File:** None
