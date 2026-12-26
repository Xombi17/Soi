# agent (Varad)

Agent demo script. Spec 4.2, phase 5.

Current facts only. Replace stale lines. Under 60 lines.

## Run and test
- `n8n/tourist-concierge.ts`: Varad's Telegram bot as n8n workflow code. It looks up orders, bookings and terms, and prepares a dispute. Needs a Telegram credential and the API, app, chat id and webhook secret placeholders filled in inside n8n: never commit real values. Not run against our backend yet.
- `src/agent.mjs`: the agent, rules in code. `pnpm --filter @ethcm/agent test` (no network). Run command in `README.md`. Piyush ran it once on testnet: dispute 265 (`05-02-SUMMARY.md`).

## Decisions
- Rules, no AI model (Varad, 26 Dec). Call it an autonomous agent, never an AI model.
- With `TEST_SELLER_KEY` unset the seller agent behind the API accepts (`SELLER_ADDRESS` names it). With it set the run accepts itself. The evidence text says which.
- Every send goes through `createGuard`. Add a new call there, with its argument check, or it is refused.
- The report is checked before spending and read again after the service time. It disputes only once chain time is 60 s past the service time.

## Addresses and URLs
- USDC and the EvidenceModule are constants in `src/agent.mjs`. `BOOKING_ADDRESS` and `API_URL` are settings: `0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e` and https://ethchiangmai-api.vercel.app.

## Traps
In the n8n bot:
- `/dispute` only prepares a dispute: the site is on demo data, so its button cannot sign a real one.
- The receipt webhook is never called: the backend does not send one.
