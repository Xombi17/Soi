# backend

API-only Next.js app for section 3.3 of the spec. Every route runs on a mock chain: no wallet, contract or funds. State is in memory until Redis arrives in phase 3, so a restart loses it.

## Run

From the repo root:

```bash
pnpm install
pnpm --filter @ethcm/backend dev        # http://localhost:3001
pnpm --filter @ethcm/backend typecheck
pnpm --filter @ethcm/backend test
pnpm --filter @ethcm/backend build
pnpm --filter @ethcm/backend start      # serves the build on port 3001
backend/scripts/smoke.sh                # after build: checks every route on its own server
backend/scripts/smoke.sh http://localhost:3001   # or a running mock server that allows the demo values
```

## Routes

| Route | Note |
| --- | --- |
| `GET /api/health` | |
| `POST /api/quote` | `rate.thbPerUsdc` is the mid-market rate; the 40 bps spread is in `tokenAmount`. |
| `POST /api/settle`, `GET /api/order/:id` | The payout is simulated. |
| `POST /api/booking`, `GET /api/booking/:id` | Status is always `none` on mock. |
| `GET /api/booking/:id/terms` | The exact bytes `termsHash` covers. |
| `POST /api/booking/:id/evidence` | Up to 20 per booking. `GET` on the returned URI serves `{name, description}`. |
| `POST /api/booking/:id/dispute` | Returns an unsigned tx for the payer's wallet. |

Spec 3.3 has no error code for a malformed body: quote answers `BAD_QR`, settle `TX_NOT_FOUND`, booking routes `NOT_ALLOWED`, all with HTTP 400.

## Demo QR and seller

Both are fake. The QR names proxy id `0066000000000` and has no amount, so send `thbAmount`.

```
ALLOWED_QR_OR_WALLETS=0066000000000,0x000000000000000000000000000000000000dEaD
QR payload: 00020101021129370016A000000677010111011300660000000005802TH530376463048956
```

## Settings

Put real values in `backend/.env.local` (ignored by git). `.env.example` lists every name; this much is read so far:

| Name | Default | Note |
| --- | --- | --- |
| `CHAIN_MODE` | `mock` | `mock` or `live`. `live` is not implemented: health answers 503. |
| `ALLOWED_QR_OR_WALLETS` | empty | PromptPay proxy ids and 0x sellers, comma separated. Empty: every quote is NOT_ALLOWED. |
| `QUOTE_SIGNER_KEY` | random in mock | Signs quotes. Required in `live`. |
| `PUBLIC_API_URL` | origin of `req.url` | Base of `termsUri` and `evidenceUri`. `next start` puts `localhost` there, so set this if clients use another address. |
| `FRONTEND_ORIGIN` | `http://localhost:3000` | The one origin CORS allows. Read at build time, so set it where the build runs. |

Request and response types for the frontend: `@ethcm/api` (`shared/api`). Deploy is planned as its own Vercel project with root directory `backend`; not deployed yet.
