# AML/KYC demo controls (testnet only)

**This is a testnet hackathon prototype, not a real KYC or AML system.** No real money moves, no identity is verified, no sanctions/PEP list is queried, and no transaction-monitoring or reporting process exists. The controls below are deliberately small, visible demo behaviours for judges and are labelled as simulated.

For the production roadmap, see the final section.

## 1. Simulated traveller check and demo gate

- `/verify` is a **simulated** traveller check. Passport/stay/selfie photos stay in browser memory and are wiped; the image check only looks at whether a file opens, is large enough and is sharp. The "Sanctions list" and "Risk review" steps are acted out, not performed. Only the outcome word (`approved`, `pending`, `expired`, `mismatch`) is stored in local storage and, with an account, sent to `PUT /api/me/traveller-check` as `{ outcome }`.
- `/bridge` is now one of the check-gated entrances (`/wallet`, `/scan`, `/test-qr`, `/top-up`, `/bookings`, `/bridge`).
- Value-creating backend routes require an approved simulated check through `requireApprovedCustomer` (`backend/lib/compliance.ts`):
  - `POST /api/quote`
  - `POST /api/booking`
  - `GET /api/bridge/quote`
  - `GET /api/bridge/eth-quote`
  - `POST /api/bridge/convert`
- The gate only becomes active when `AUTH_REQUIRED=on` (and `APP_CHECK=on` when Firebase App Check is configured). With `AUTH_REQUIRED` unset/off — the local/mock default — these routes do not require auth so the demo and tests work without Firebase.
- When active, it requires: App Check (if on) → Firebase ID token → verified email → stored traveller-check outcome `approved`. Failures return `NOT_ALLOWED` (403) with "Complete the demo traveller check first".
- Settlement, order status, receipts and refunds are intentionally **not** gated, so a payment already started can finish or be refunded even if auth expires.
- The frontend sends the Firebase token on `/api/quote`, `/api/booking`, `/api/me/...` and `/api/bridge/*` calls (`NEEDS_LOGIN` in `frontend/lib/live/api.ts`).

## 2. Testnet caps and pause switch

Constants are in `backend/lib/bridge.ts` and `backend/lib/bridge-limits.ts`:

| Control | Value |
| --- | --- |
| Bridge per transaction | **0.01 ETH** (`BRIDGE_MAX_ETH_WEI`) |
| Bridge per sender wallet per UTC day | **0.02 ETH** |
| Bridge per account UID per UTC day | **0.02 ETH** |
| Bridge globally per UTC day | **0.05 ETH** |
| Quick Pay / booking | **5 USDC** per transaction (existing contract and API cap) |

- `GET /api/bridge/eth-quote` checks the per-tx cap, optional `payer` wallet address and signed-in account's daily usage. It is read-only and returns `OVER_CAP` (400) when a daily cap would be exceeded.
- `POST /api/bridge/convert` repeats the check when it first verifies a source transaction and **reserves the volume once** under a short lock before creating the bridge request. Retrying the same source tx hash does not count it again. Per-wallet and per-account caps use the source sender and account UID; the global cap covers all demo users.
- Volume resets at 00:00 UTC; day buckets expire after 48 hours. Volumes are `{ "wei": "<decimal string>" }` entries because 0.01 ETH wei is larger than JavaScript's safe integer range. Stored under `bridge:volume:address:<0x…>:<day>`, `bridge:volume:account:<uid>:<day>`, and `bridge:volume:global:<day>`.
- Frontend input parsing accepts amounts up to `0.01 ETH`; Max stops at the per-tx cap.
- `BRIDGE_PAYOUTS_PAUSED=on` (also `1` or `true`) blocks `GET /api/bridge/eth-quote` and `POST /api/bridge/convert` with `NOT_ALLOWED` 403 "bridge payouts are paused". Read-only tUSD rate quotes still work.
- If convert-time daily cap is hit after a source tx was sent, the UI stops the Processing state and shows the API message instead of polling forever.

## 3. Simulated blocked-address screening

`backend/lib/screening.ts` reads a static, comma-separated list from `BLOCKED_ADDRESSES`. It matches any 40-hex-address (case-insensitive). Invalid entries are ignored.

Checked addresses:
- `POST /api/quote`: `payer`
- `POST /api/booking`: `seller`
- `GET /api/bridge/eth-quote`: optional `payer`
- `POST /api/bridge/convert` / `convertBridge`: source transaction `from` sender (checked before volume reservation and before paying a pending request)

A hit returns `NOT_ALLOWED` 403 with "This address is on the demo block list". The bridge UI shows this message from the quote response and stops polling with the message if it appears at conversion time.

**This is a demo list, not sanctions screening.** Do not describe it as OFAC, UN, EU or Thai sanctions screening.

## 4. Audit log and admin endpoint

`backend/lib/audit.ts` records capped, newest-first JSON events under `audit:events` (500 events max; in-memory store locally, Upstash Redis in hosted deployments, under the existing store prefix). Audit failure is best-effort and never breaks a payment or payout.

Event shape:

```ts
type AuditEvent = {
  id: string; at: number; uid?: string;
  action: "quote" | "booking" | "bridge_quote" | "bridge_convert" | "payout";
  status: "allowed" | "blocked" | "pending" | "paid" | "error";
  reason?: "blocked_address" | "limit" | "kyc" | "paused" | "error";
  address?: string; amount?: string; asset?: "ETH" | "USDC" | "tUSD";
  sourceTxHash?: string; payoutTxHash?: string; note?: string;
};
```

Hooks:
- Successful quote / booking / bridge quote → `allowed` event.
- Refused quote / booking / bridge quote / bridge convert (`NOT_ALLOWED` or `OVER_CAP`) → `blocked` event with a reason where recognised (`kyc`, `blocked_address`, `limit`, `paused`) and the short API error note.
- First verification of a bridge tx → `bridge_convert` / `pending` event (created once with the request record).
- Transition to paid → one `payout` / `paid` event with `sourceTxHash` and `payoutTxHash`. Polling a paid or still-pending request does not duplicate events.

No secrets, emails, QR payloads, photos or IP addresses are stored in audit events.

**Admin endpoint:** `GET /api/admin/audit?limit=50` (limit 1–200), header `x-audit-key: <AUDIT_ADMIN_KEY>`. The key is compared by hashing both values and using `timingSafeEqual`. If `AUDIT_ADMIN_KEY` is unset the route returns 404; a wrong/missing key returns 403; responses are `Cache-Control: no-store`.

```bash
curl -H "x-audit-key: $AUDIT_ADMIN_KEY" \
  "https://ethchiangmai-api.vercel.app/api/admin/audit?limit=10"
```

Local memory-store audit events reset when the backend restarts; Redis persists them.

## 5. Configuration

Add to `backend/.env.example` (already documented there):

| Variable | Purpose |
| --- | --- |
| `AUTH_REQUIRED=on` | Turns on Firebase login + verified email + approved demo traveller check for `/api/quote`, `/api/booking`, `/api/bridge/*`. Requires `FIREBASE_PROJECT_ID` and configured Firebase keys. Unset: off locally and in previews, **on in production** (`VERCEL_ENV=production`); explicit `off` disables it everywhere (demo only). |
| `APP_CHECK=on` | Optional Firebase App Check requirement (needs `FIREBASE_PROJECT_NUMBER`, `FIREBASE_APP_IDS`). |
| `BLOCKED_ADDRESSES` | Comma-separated 0x addresses for the **simulated** demo block list. |
| `BRIDGE_PAYOUTS_PAUSED` | `on` / `1` / `true` pauses new bridge quotes and conversions. |
| `AUDIT_ADMIN_KEY` | Long random admin key for `GET /api/admin/audit`; unset hides the route. |
| `DATA_ENCRYPTION_KEY` | 32-byte key (base64 or 64 hex) for encrypting account names/check outcomes, booking terms and evidence at rest; required in live/production. See `docs/PRIVACY-SECURITY.md`. |
| `CRON_SECRET` | Bearer secret for `GET /api/cron/bridge`; route is hidden (404) while unset. Schedule it so pending bridge conversions finish without an open browser. |
| `PUBLIC_API_URL` | Required https origin in production for terms/evidence links (never taken from `Host`). |

**Hosted testnet:** production turns `AUTH_REQUIRED` on when unset (explicit `off` still disables it, demo only); set `AUTH_REQUIRED=on` explicitly on the hosted project, `APP_CHECK=on` once App Check is ready, set `AUDIT_ADMIN_KEY`, `CRON_SECRET` and `PUBLIC_API_URL`, and only add `BLOCKED_ADDRESSES` values when demonstrating a block.

**Bridge worker and history:** `GET /api/cron/bridge` (Bearer `CRON_SECRET`) retries pending `bridge:request:*` records with the same idempotent, quote-bound payout path as browser polling. `GET /api/bridge/history?address=…` returns a wallet's recent bridge requests (no uid) for `/activity`. Source transactions must match a server-issued quote (`bridge:quote:<hash>`, 24 h TTL); the old fallback recipient and unquoted calldata are refused.

## 6. 60-second demo sequence

1. **Gate:** new account opens `/bridge` → sent to login / email verification / `/verify?next=/bridge` → complete the simulated check (Demo controls can choose the outcome; photos can be any sharp images) → returns to `/bridge`.
2. **Cap:** enter `0.02` → "Enter an amount above 0.01 ETH"; enter `0.01` → quote works; a second `0.01` bridge in the same day returns `OVER_CAP` "daily bridge limit reached for this wallet".
3. **Block list:** set `BLOCKED_ADDRESSES` and restart, try a quote/bridge from that address → 403 "This address is on the demo block list". Bridge UI shows the message (or remove the env value after the demo).
4. **Pause:** set `BRIDGE_PAYOUTS_PAUSED=on` and restart → quote/convert returns "bridge payouts are paused".
5. **Audit:** `curl -H "x-audit-key: $AUDIT_ADMIN_KEY" .../api/admin/audit?limit=10` → allowed/blocked/pending/paid events are visible, with no duplicate payout events on polling.

## 7. Verification performed

- Backend: `npm run typecheck`, `npm test` (**981 tests, 39 files**), `npm run build`.
- Frontend: `npm run typecheck`, `npm test` (**138 tests**), live-mode build with `NEXT_PUBLIC_BRIDGE=on`.
- Live local API checks on built backend:
  - valid 0.01 ETH bridge quote returns 200 and the payout recipient;
  - 0.010000000000000001 ETH rejected with 400 "ethWei must be between 1 wei and 0.01 ETH";
  - blocked payer rejected on bridge quote, quote and booking with 403 and logged in audit;
  - `BRIDGE_PAYOUTS_PAUSED=on` rejects bridge quote/convert with 403;
  - `AUTH_REQUIRED=on` without a token rejects `/api/bridge/quote` and `/api/bridge/eth-quote` with 401, while `/api/settle` remains open (400 validation);
  - `/api/admin/audit` rejects missing/wrong key with 403 and returns events with the valid key; unset `AUDIT_ADMIN_KEY` returns 404 (unit test).
  - Browser check on the built `/bridge` page (Playwright, 375 px): `0.02` shows "Enter an amount above 0, up to 0.01 ETH." and disables the button; `0.01` shows "15.77 tUSD" and enables the button.

## 8. Not implemented (production roadmap, not hackathon scope)

- Real identity verification, document authentication, liveness, face match, NFC/chip, KYC/KYB providers.
- Sanctions/PEP/adverse-media screening, wallet chain analytics, real block lists.
- Travel Rule, transaction-monitoring rules, case management, SAR/STR reporting.
- MLRO/compliance officer, licensing, independent audit, retention policy, regulated custody/fiat partners.
- Mainnet deployment or real-value stablecoins. tUSD remains a test token with no value.

For payload encryption, cache headers, CSP, browser storage, log redaction, wallet-linked server history and retention, see [Payload security, encryption, and data retention](PRIVACY-SECURITY.md).

Before any real-money use, this prototype would need a licensed Thai partner/legal entity and a real compliance programme; the controls here demonstrate the product flow and auditability only.
