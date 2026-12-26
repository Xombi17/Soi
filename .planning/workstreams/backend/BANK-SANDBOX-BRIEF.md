# Bank sandbox research brief (KBank / SCB OpenAPI)

Written 26 Dec 2026 for the optional THB payout rail. No bank code is in the repo: an earlier
experimental rail was reverted. This file holds what was verified against the live sandboxes and a
ready prompt for Claude to do the research and integration.

## Verified facts (26 Dec 2026)

### KBank OpenAPI sandbox — works live with public Try API credentials

- Base URL: `https://openapi-sandbox.kasikornbank.com`
- Credentials: set them via backend env (`KBANK_CONSUMER_KEY`, `KBANK_CONSUMER_SECRET`); never commit literal values. The former Try API literals were removed from this file:
  - `consumer_key`: `<KBANK_CONSUMER_KEY>`
  - `consumer_secret`: `<KBANK_CONSUMER_SECRET>`
  - Basic header: `Basic <base64(KBANK_CONSUMER_KEY:KBANK_CONSUMER_SECRET)>`
- Token: `POST /v2/oauth/token`, `Content-Type: application/x-www-form-urlencoded`, body
  `grant_type=client_credentials`. Response: `{access_token, token_type: "Bearer", expires_in: "1799", status: "approved"}`.
  (The sandbox returns a static token `<access_token from response>`, expires_in is a string.)
- Slip verification: `POST /v1/verslip/kbank/verify`, `Authorization: Bearer <token>`,
  `Content-Type: application/json`, body:
  `{"rqUID":"<32 hex>","rqDt":"<ISO with +07:00>","data":{"sendingBank":"014","transRef":"TESTREF001"}}`
- Live result for `sendingBank=014`, `transRef=TESTREF001` (HTTP 200):
  `statusCode:"0000"`, `statusMessage:"SUCCESS"`, `data.amount: 1` (number, THB),
  `data.paidLocalCurrency:"764"`, `data.transDate:"20200401"`, `data.transTime:"10:15:07"`,
  `data.sender.name:"Mr. Thanakarn K"`, `data.receiver.name:"KASIKORN R"`.
  Any transRef returns dummy slip data; this is sandbox data only.
- QR Payment / transfer: Try API token gets 404 on guessed QR paths
  (`/v1/qrpayment/request` needs partner credentials). Merchant transfer needs
  Corporate Fund Transfer onboarding; not available with public credentials.

### SCB OpenAPI sandbox — reachable, needs your own app keys

- Base URL: `https://api-sandbox.partners.scb/partners/sandbox`
- Without keys, `POST /v1/oauth/token` answers HTTP 401 `status.code 9500
  "Invalid authorization credentials"`.
- Token: `POST /v1/oauth/token`, headers `Content-Type: application/json`,
  `resourceOwnerId: <apiKey>`, `requestUId: <32 hex>`, `accept-language: EN`; body
  `{"applicationKey":"<apiKey>","applicationSecret":"<apiSecret>"}`. Response nests values:
  `data.accessToken`, `data.expiresIn`; success `status.code === 1000`.
- Slip verification: `GET /v1/payment/billpayment/transactions/{transRef}?sendingBank=<3 digits>`
  with `Authorization: Bearer <token>`, `resourceOwnerId`, `requestUId`.
  Success `status.code === 1000`; `data.amount` is a string; fields include `transactionId`,
  `transactionDateandTime`, `currencyCode`, `sender`/`receiver` or `payerName`/`payeeName`.
- Other documented sandbox endpoints: `POST /v1/payment/qrcode/create` (QR30), `GET /v1/payment/billpayment/inquiry`,
  `POST /v3/deeplink/transactions`, `POST /v1/payment/transfer/fcd/debit/initiate` (FCD transfer).

### Reference repos (Python, used only for endpoint shapes)

- `github.com/codustry/thanakan` — KBank/SCB clients, slip verify, QR30, deeplink; notes real bank
  API access costs 10k–50k THB/month and suggests third-party slip APIs for low volume.
- `github.com/StandUpCode/BankAPIConnect` — FastAPI wrapper around the same endpoints with a
  slip-image upload route (`POST /scb/verify`, pyzbar QR decode). SCB note: sandbox verifies only
  transactions created via sandbox / SCBEasy Simulator, not real ones.

## Constraints (must hold)

- `docs/SPEC.md` section 3 is frozen: do not change existing request/response shapes or error codes.
- Receipts always say `SIMULATED: no money was sent` and use `DEMO-` references. No bank names,
  logos or Mini-QR in receipts. THB payout stays simulated; no real money movement.
- Varad may edit only `backend/`, `shared/api/`, `agent/`, `.planning/workstreams/backend/`,
  and the Varad section of `handover.md`. Never edit `frontend/` or `blockchain/`.
- Default mode must stay offline so tests, builds and Vercel deploys need no network or keys.
- Never log keys, tokens, response bodies or `.env.local`. Never commit secrets.
- Update `.env.example`, `backend/README.md`, `backend/CLAUDE.md` (under 60 lines), `handover.md`,
  `STATE.md`; run typecheck, tests, build and `backend/scripts/smoke.sh`.

## Suggested design (if integration goes ahead)

- `backend/lib/bank/`: `BankRail` interface (`health`, `verifySlip`, `createPayout`) with:
  - `simulated` (default, offline): fixed 1.00 THB dummy slip, DEMO- payout.
  - `kbank` (sandbox): OAuth token cached until `expires_in - 60s`, slip verify live, payout simulated.
  - `scb` (sandbox): OAuth + bill payment slip verify, key-gated (health 503 without keys), payout simulated.
- Env: `BANK_MODE=simulated|sandbox` (default `simulated`), `BANK_PROVIDER=simulated|kbank|scb`
  (ignored unless `BANK_MODE=sandbox`), `KBANK_BASE_URL`, `KBANK_CONSUMER_KEY`,
  `KBANK_CONSUMER_SECRET`, `SCB_BASE_URL`, `SCB_API_KEY`, `SCB_API_SECRET`.
- Additive routes (do not touch spec 3.3 shapes):
  - `GET /api/bank/health` -> `{ok, provider, mode, detail?}`, 503 when the token call fails.
  - `POST /api/bank/slip/verify` `{transRef, sendingBank, expectedThb?}` -> verified slip fields,
    `amountMatches`, `sandbox: true`, `SIMULATED` message; own rate-limit bucket.
  - `GET /api/order/:id/payout` -> payout record + rail metadata (`provider`, `mode`, `ref`,
    `simulated: true`, `message: "SIMULATED: no money was sent"`).
- Settle's `payoutOnce` calls `rail.createPayout` but keeps the stored payout record shape
  `{ref, transRefHash}` and the `DEMO-` ref; existing settle tests assert exact equality on it.
- Tests with stubbed `fetch` for both adapters (URL, headers, body, token caching, refusal,
  HTTP failure, no key/token leaks); route tests; smoke checks.
- Demo script `backend/scripts/bank-sandbox-demo.mjs`: live KBank token + slip verify, optional
  `API_URL` to hit the backend routes.

## Acceptance

- `node backend/scripts/bank-sandbox-demo.mjs` prints KBank token ok + slip `TESTREF001` 1.00 THB.
- Backend on `BANK_MODE=sandbox BANK_PROVIDER=kbank` answers `/api/bank/health` ok and
  `/api/bank/slip/verify` verified true.
- Default (`BANK_MODE` unset) is offline; all existing tests and smoke pass; receipts unchanged.

## Prompt for Claude

Paste into Claude Code at the repo root:

```
Read AGENTS.md, docs/SPEC.md section 3, backend/CLAUDE.md and
.planning/workstreams/backend/BANK-SANDBOX-BRIEF.md.

Task: research and integrate the KBank and SCB OpenAPI sandbox behind an optional bank payout rail
in backend/, for sandbox/demo purposes only. Work only in Varad's folders (backend/, shared/api/,
agent/, .planning/workstreams/backend/, Varad's section of handover.md).

First verify the brief's live facts yourself with curl (KBank sandbox token + slip verify using
env-provided KBank sandbox credentials; SCB token returns 401 without keys). Then, if the facts hold, implement
the design in the brief: lib/bank with simulated (default), kbank and scb rails; env switches
BANK_MODE/BANK_PROVIDER; additive routes /api/bank/health, /api/bank/slip/verify and
/api/order/:id/payout; wire settle's payout through createPayout without changing the stored payout
record or Receipt shape; tests with stubbed fetch; a bank-sandbox-demo.mjs script; README,
.env.example, CLAUDE.md, handover.md and STATE.md updates.

Hard rules: THB payout stays simulated with DEMO- refs and "SIMULATED: no money was sent"; no bank
names/logos in receipts; do not change spec 3.3 shapes or error codes; default mode must stay
offline; never log or commit keys/tokens or read .env.local; do not touch frontend/ or blockchain/.
Run typecheck, tests, build and backend/scripts/smoke.sh before reporting, and show the real
KBank sandbox output.
```
