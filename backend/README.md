# backend

API-only Next.js app for the routes of section 3.3 of the spec. Today it serves health, quote, settle and order on a mock chain; the booking routes are not built yet.

## Run

From the repo root:

```bash
pnpm install
pnpm --filter @ethcm/backend dev        # http://localhost:3001
curl http://localhost:3001/api/health
```

```bash
pnpm --filter @ethcm/backend typecheck
pnpm --filter @ethcm/backend test
pnpm --filter @ethcm/backend build
pnpm --filter @ethcm/backend start      # serves the build on port 3001
```

## Settings

Put real values in `backend/.env.local` (ignored by git). `.env.example` lists every name; this much is read so far:

| Name | Default | Note |
| --- | --- | --- |
| `CHAIN_MODE` | `mock` | `mock` or `live`. `live` is not implemented: health answers 503. |
| `ALLOWED_QR_OR_WALLETS` | empty | PromptPay proxy ids and 0x sellers, comma separated. Empty: every quote is NOT_ALLOWED. |
| `QUOTE_SIGNER_KEY` | random in mock | Signs quotes. Required in `live`. |
| `FRONTEND_ORIGIN` | `http://localhost:3000` | The one origin CORS allows. Read at build time, so set it where the build runs. |

## Frontend

Request and response types: `@ethcm/api` (`shared/api`).

## Deploy

Planned as its own Vercel project with root directory `backend`. Not deployed yet.
