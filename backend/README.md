# backend

API-only Next.js app for section 3.3 of the spec. By default every route runs on a mock chain: no wallet, contract or funds. `CHAIN_MODE=live` uses the Quick Pay contract on Optimism; it is not tested against a deployed contract yet, and booking status and dispute are not live. State, the mock chain's orders included, is in Upstash Redis when it is configured, else in memory, where a restart loses it and instances do not share it.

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
cd backend && node --env-file=.env.local scripts/check-redis.mjs   # checks Redis: ok or FAIL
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

Spec 3.3 has no error code for a malformed body: quote answers `BAD_QR`, settle `TX_NOT_FOUND`, booking routes `NOT_ALLOWED`, all with HTTP 400. Limits per client address per minute: quote 20, booking 10, evidence 10. Over that: `BUSY` with HTTP 429.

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
| `CHAIN_MODE` | `mock` | `mock` or `live`. Must be set in a Vercel production deployment. |
| `ALLOWED_QR_OR_WALLETS` | empty | PromptPay proxy ids and 0x sellers, comma separated. Empty: every quote is NOT_ALLOWED. |
| `QUOTE_SIGNER_KEY` | random in mock | Signs quotes. Required in `live`. |
| `OPERATOR_KEY`, `OPTIMISM_RPC_URL`, `TREASURY_ADDRESS` | empty | Required in `live`. The operator key must differ from the signer key. |
| `TREASURY_CHAIN_ID` | `10` | Mainnet. `11155420` is Optimism Sepolia. |
| `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` | empty | Both: state is in Redis. Neither: memory, in `mock` only. One alone is an error. |
| `PUBLIC_API_URL` | origin of `req.url` | Base of `termsUri` and `evidenceUri`. `next start` puts `localhost` there, so set this if clients use another address. |
| `FRONTEND_ORIGIN` | `http://localhost:3000` | Origins CORS allows, comma separated, each written as a browser sends it (`https://host`). Anything else fails the build. For the deployed API: `https://ethchiangmai.vercel.app,http://localhost:3000`. Read at build time, so set it where the build runs. |

Request and response types for the frontend: `@ethcm/api` (`shared/api`). Deployed in mock mode at https://ethchiangmai-api.vercel.app (Vercel project `ethchiangmai-api`, root directory `backend`).
