# agent (Varad)

Agent demo script. Spec 4.2, phase 5.

Current facts only. Replace stale lines. Under 60 lines.

## Run and test
- `n8n/tourist-concierge.ts`: Varad's Telegram bot as n8n workflow code. It looks up orders, bookings and terms, and prepares a dispute. Needs a Telegram credential and the API, app, chat id and webhook secret placeholders filled in inside n8n: never commit real values. Not run against our backend yet.
- The agent script (plan 05-02) is not started.

## Decisions
None yet.

## Addresses and URLs
None yet.

## Traps
In the n8n bot, to fix before a demo:
- `/dispute` labels `arbitrationCost` as ETH, but the API returns wei.
- Its button opens `/booking/<id>`; the app uses `/bookings/<id>`.
- The receipt webhook is never called: the backend does not send one.
