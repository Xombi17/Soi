# Payload security, encryption, and data retention

This page records the payload/privacy hardening applied after the encryption audit. The app is still a **testnet-only hackathon prototype**; none of this makes it production-compliant or turns its simulated traveller check into real KYC/AML.

## What changed

| Area | Change |
| --- | --- |
| Bank sandbox credentials | Literal KBank Try API values removed from `.planning/workstreams/backend/BANK-SANDBOX-BRIEF.md`; `backend/lib/bank/try-api.mjs` deleted. KBank sandbox now requires `KBANK_CONSUMER_KEY` and `KBANK_CONSUMER_SECRET` env vars; missing credentials fail cleanly (`ok:false` health, fixed `CHAIN_ERROR` message). **History still contains the old values** — rotate/confirm them with KBank; no history rewrite was done. |
| Sensitive GET caching | Booking evidence, terms, status, seller answer, order status, order payout GETs now use `privateRoute` → `Cache-Control: no-store` (including errors). `/api/me` and `/api/admin/audit` already did. Frontend `fetch` uses `cache: "no-store"` for GETs; frontend `Referrer-Policy` is `no-referrer`. |
| Frontend CSP | `frontend/lib/security.ts` builds the `Content-Security-Policy` header added in `frontend/next.config.ts`: `default-src 'self'`, `object-src 'none'`, `base-uri 'self'`, `frame-ancestors 'none'`, `form-action 'self'`, explicit RPC/Firebase/WalletConnect/API `connect-src`, image/font/frame allowlists. `script-src`/`style-src` still include `'unsafe-inline'` because Next.js static pages ship inline bootstrap scripts/styles; nonce/hash CSP is a pre-production task. Extra API/RPC origins come from `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_ETHEREUM_SEPOLIA_RPC_URL`. |
| Browser storage minimisation | Full scanned PromptPay QR payloads are **memory-only** (`frontend/lib/live/scanned.ts` no longer uses `sessionStorage`); reloading the unsigned review asks the user to scan again. Dispute drafts are **memory-only** (`frontend/components/live/dispute.tsx` no longer uses `sessionStorage`). Payment history keeps only the masked PromptPay ID as before. Pending bridge hash/amount (stored per account via `deviceStorage`), payment and booking records remain in `localStorage` (public chain/order metadata); Firebase SDK tokens remain in its browser persistence. |
| HTTPS enforcement | `frontend/lib/security.ts` and `backend/lib/url.ts` reject non-local `http://` URLs. Enforced for frontend `NEXT_PUBLIC_API_URL` (live builds) and optional `NEXT_PUBLIC_ETHEREUM_SEPOLIA_RPC_URL`, backend RPC/bridge RPC envs (`OPTIMISM_RPC_URL`, `ARBITRUM_RPC_URL`, `BRIDGE_RPC_URL`, `ETHEREUM_SEPOLIA_RPC_URL`), and `FRONTEND_ORIGIN`. `http://localhost`/`127.0.0.1` stays allowed for local dev/tests. Runtime API client also rejects an insecure non-local base. `PUBLIC_API_URL` is required in production and must be https, so generated terms/evidence links cannot be steered by a request's `Host` header. |
| Bridge payout hardening | `GET /api/bridge/eth-quote` requires `OPERATOR_KEY` (no fallback recipient) and stores the issued quote for 24 h. `POST /api/bridge/convert` requires the source transaction to match that quote field-for-field (relayers, chain/recipient, amount, fees, total value, signed quote, relay instructions, `nonce=0`, refund = sender, zero fee tuple) before crediting. Swap and tUSD-transfer transactions are signed locally, their hash/raw bytes are persisted in `bridge:request:<tx>` **before broadcast**, and retries rebroadcast the same bytes instead of signing another transaction. `GET /api/cron/bridge` (Bearer `CRON_SECRET`) finishes pending requests without a browser; `/activity` lists bridge history via `GET /api/bridge/history?address=…`. Evidence text now rejects bidi/control characters. Production `AUTH_REQUIRED` defaults to on when unset; an explicit `off` disables the gate (demo only); admin audit is rate-limited. |
| Field-level encryption at rest | `backend/lib/crypto.ts` AES-256-GCM (`enc:v1:<iv>:<tag>:<ciphertext>`, random 12-byte IV, context as AAD). Encrypted in Redis: account display name (`account:<uid>` → `nameEnc`), simulated traveller-check outcome (`check:<uid>` → `outcomeEnc`), booking terms (`booking:<id>` → `termsEnc`), payer evidence text (`booking:<id>:evidence:<hash>` → `{ textEnc }`). Plaintext strings are JSON-encoded before encryption so every JS code unit round-trips. Legacy plaintext profile/check/terms/evidence records are still readable; new writes are encrypted. |
| Key configuration | `DATA_ENCRYPTION_KEY` = 32 bytes as base64 or 64 hex chars. Required when `CHAIN_MODE=live`, `BOOKING_MODE=live`, or `VERCEL_ENV=production`; missing/invalid throws a fixed error. Local mock mode uses a non-secret built-in dev key so tests/local demo work offline. Changing the key makes existing ciphertext unreadable (no key rotation/previous-key support yet); back it up before deploying. |
| Error logging | `backend/lib/errors.ts` `describeError` now logs only names + first lines, strips URLs, Upstash commands, Basic/Bearer tokens, JWTs, long hex/base64 tokens, request bodies, calldata after `Contract Call:`, and never logs stack traces. Frontend `Crashed` logs only `Page error: <name>`. |
| Scope cleanup | The untested Circle CCTP V2 Move USDC screen (`/move`, `frontend/lib/live/bridge/`, `components/live/bridge.tsx`, `move-link.tsx`) was removed as out of scope; only the Wormhole → tUSD Bridge & Convert remains. The Circle sandbox API origin was removed from the frontend CSP and `/move` from login gating and the map; `NEXT_PUBLIC_BRIDGE` now gates `/bridge` only. |
| Server-backed history and wallet links | Signed-in people link wallets by signing a 10-minute, single-use `personal_sign` message bound to their Firebase uid, wallet and API origin (`/api/me/wallets/challenge` → `/api/me/wallets`). One wallet belongs to at most one account; max 10 per account; `DELETE` unlinks. `/api/activity` merges Quick Pay snapshots, Protected Booking metadata and bridge rows for the uid plus linked wallets, paginated (`limit`/`cursor`) with `Cache-Control: no-store`, and never returns the uid. `/api/activity/sync` backfills old local records only when ownership is proven (linked payer or uid-owned snapshot). `/api/activity/export` returns CSV (max 500 rows) with formula-injection neutralisation. Split ruling 3 is shown as partial refund (`refunded` + seller share) in the UI and CSV. Account deletion unlinks wallets and removes uid-only indexes; public address indexes remain. |

## What is encrypted — and what is not

**Transport:** Vercel frontend/API use HTTPS and HSTS in hosted deployments; Firebase/RPC/WalletConnect/provider calls use HTTPS; production config now rejects non-local `http://` endpoints.

**At rest (application-level):**
- Encrypted: account name, traveller-check outcome, booking terms, evidence/claim text.
- Not application-encrypted (documented as testnet/public metadata): wallet addresses, amounts, order IDs, quote/settlement/bridge records, tx hashes, audit events (`uid`, addresses, amounts, tx hashes; audit is admin-only and `no-store`, capped at 500 events in Redis), rate-limit counters (hashed IPs only), booking slot hashes. Bridge records also keep locally signed raw transaction bytes (`swapRaw`/`payoutRaw`) until a retry is no longer possible; they only authorize the fixed swap/transfer and contain no key. Bridge history exposes per-wallet source/payout tx hashes and amounts without `uid`. Wallet links (`account:wallets:<uid>`, reverse `wallet:owner:<address>`), uid/address activity index lists and activity snapshots (`activity:order:*`, `activity:booking:*`, storing payer/wallet, amounts, masked PromptPay id, item ref, terms hash and timestamps; `ownerUid` only in internal snapshots) are also plaintext in Redis. Public address indexes and bridge history are not removed by account deletion. Upstash/Vercel infrastructure at-rest encryption is provider-side and not configured/verified by this repo.
- Public by design: on-chain data; dispute `evidenceUri` and booking terms hash; `GET /api/booking/:id/evidence?e=<hash>` remains an open capability URL for jurors (hash is also in the on-chain dispute transaction). Encryption at rest protects Redis/backups/logs, not the returned evidence or on-chain record. **Do not submit real secrets or sensitive ID documents as evidence.**
- Local mock mode: the dev encryption key is fixed and not secret; local mock data is not confidential.

**CSP residual:** `script-src 'self' 'unsafe-inline'` blocks external scripts and eval (outside dev) but not inline-script injection if an XSS bug exists. Moving to nonce-based CSP (dynamic rendering) and/or nonce-enabled Next proxy is required before production. `style-src` also allows inline styles.

**Firebase tokens:** still persisted by the Firebase SDK in browser storage according to its default persistence (not app-encrypted); CSP and storage minimisation are the current mitigations. Session-only persistence was evaluated but not changed to avoid breaking login/WalletConnect without live Firebase testing.

## Retention and deletion

| Data | Where | Retention |
| --- | --- | --- |
| Account profile (`nameEnc`/legacy name), traveller check, wallet links | `accounts:<projectId>:` in Redis | Until `DELETE /api/me`; delete removes profile, check, wallet list and owner links for its wallets |
| Booking terms and evidence | booking store in Redis | `RETENTION_SECONDS` (90 days) after service time + complaint window; evidence also bounded by 20 slots |
| On-chain booking/dispute/evidence URI | Arbitrum Sepolia | Permanent; evidence URI points to the API |
| Quotes, orders, payouts, bridge requests | main store in Redis | Order TTL (7 days); bridge quote records 24 h (`bridge:quote:*`); issued-quote pending/paid records and per-wallet index `bridge:history:<address>` (max 50) have no TTL; `bridge:pending` max 1,000; no account-delete cleanup of bridge records |
| Activity snapshots and indexes | main store in Redis (`activity:order:*`, `activity:booking:*`, `activity:uid:*`, `activity:addr:*`) | Snapshots have no TTL; uid/address index lists are capped at 200 each. `DELETE /api/me` removes uid index lists; public address indexes and snapshots remain. CSV export is generated per request and not stored |
| Wallet-link challenges | account store (`wallet:link:nonce:*`) | 10 minutes; consumed on success |
| Bridge bridge-account indexes / history | main store `bridge:history:<address>` | Address-indexed, max 50; not removed by `DELETE /api/me` |
| Audit events | `audit:events` in Redis | Last 500 events; **not removed by `DELETE /api/me`**; admin route only |
| Browser localStorage/sessionStorage | user device | Local records cleared per-account by `forget(uid)` on account deletion/switch; remaining keys (§ above) are not auto-expired; browser storage can be cleared by the user |
| Logs | Vercel/platform logs | Platform retention; `describeError` strips payloads as above |

## Verification performed

- Backend: `npm run typecheck`, `npm test` (**981 tests, 39 files**), `npm run build`.
- Frontend: `npm run typecheck`, `npm test` (**138 tests**), production build with live flags + localhost API; local build with `http://api.example.com` fails with `NEXT_PUBLIC_API_URL must be an https:// URL`.
- Activity/wallet-link tests cover challenge binding, signature verification, cross-account conflicts, unlink, pagination/cursor rejection, ownership-checked backfill, uid omission, CSV formula protection, and account-delete cleanup.
- CSP on local built frontend: `/bridge` returns the CSP header and loads/connects with no CSP console errors; bridge quote renders `15.77 tUSD`; `sessionStorage` stays empty through the flow.
- Live local API: sensitive GETs return `Cache-Control: no-store`; `/api/admin/audit` still 403/200 as before; tests assert encrypted raw values and legacy plaintext reads.
- Note: `npm run build`/typecheck/test counts are from the final run recorded in `handover.md`/`STATE.md`.

## Environment checklist

Add/verify before redeploy:
- `DATA_ENCRYPTION_KEY` (required in live/production; back up safely outside git)
- `KBANK_CONSUMER_KEY`, `KBANK_CONSUMER_SECRET` if `BANK_MODE=sandbox` + `BANK_PROVIDER=kbank`
- `AUTH_REQUIRED=on` (unset in production defaults to on; explicit `off` disables it — set `on` for the hosted demo; `APP_CHECK=on` when configured), `AUDIT_ADMIN_KEY`, `CRON_SECRET`, `PUBLIC_API_URL` (https), optional `BLOCKED_ADDRESSES`, `BRIDGE_PAYOUTS_PAUSED`
- The main-branch CI/CD deploy job runs `scripts/configure-vercel-env.mjs` with the existing `VERCEL_TOKEN` before deploying. It ensures `AUTH_REQUIRED=on`, `PUBLIC_API_URL`, and generates `DATA_ENCRYPTION_KEY` and `CRON_SECRET` only when missing (idempotent, values never printed). `AUDIT_ADMIN_KEY` is synced only if a GitHub Actions secret of that name exists; otherwise set it in Vercel (the admin audit route stays hidden).
- `backend/vercel.json` schedules `GET /api/cron/bridge` daily via Vercel Cron; Vercel attaches `Authorization: Bearer $CRON_SECRET` automatically when the key exists. Raise the frequency if the Vercel plan allows, or call it from another scheduler.
- `FRONTEND_ORIGIN` with HTTPS origins only
- Frontend `NEXT_PUBLIC_API_URL` must be HTTPS in live builds (localhost allowed only for local dev).

## Remaining production follow-ups

- Rotate/revoke old KBank sandbox credentials and decide whether to purge git history (team decision).
- Nonce-based script CSP and removal of `'unsafe-inline'` from script-src.
- Review Firebase auth persistence / session lifetime with live Firebase testing.
- Key rotation/`DATA_ENCRYPTION_KEY_PREVIOUS` support and a migration script for existing plaintext records (current code reads legacy plaintext lazily; new writes encrypt).
- Field-encrypt or remove audit `uid`/other Redis records if required by a future privacy review.
- User-facing warning that filed evidence/terms become public via the juror link and on-chain URI.
- Activity snapshots have no TTL and address indexes/bridge history are not removed by account deletion; add retention/cleanup if this leaves the hackathon. Index lists are capped (200 uid/address entries each; bridge history 50) and CSV export is capped at 500 rows. Old local records need a linked wallet plus `/api/activity/sync` to appear in the server feed.
- Pending bridge settlement is server-side via `/api/cron/bridge`; the committed Vercel Cron runs daily (Hobby-safe), so faster recovery still relies on browser polling or a more frequent scheduler on a plan that allows it.
- Frontend Firebase App Check token support before switching `APP_CHECK=on`.
