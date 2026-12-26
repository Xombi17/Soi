# agent

An autonomous agent with its own wallet, for the Kleros track. It follows fixed rules in code; it is not an AI model and needs no paid service. Testnet only (Arbitrum Sepolia, Kleros court 8).

It books through our API, pays 1 test USDC into the booking contract, waits until the service time has passed, then reads a delivery report:

| Report | Action |
| --- | --- |
| `Service delivered: yes` | Releases the money to the seller |
| `Service delivered: no` | Files a Kleros dispute, submits evidence and asks for a full refund |
| Missing, repeated, unknown or contradictory lines | Stops and signs nothing more |

`Notes:` in a report never affects the decision. Every transaction passes one guard: chain 421614, three known contracts, 1 USDC and 0.002 ETH of value per run (gas comes on top).

## Who accepts

With `TEST_SELLER_KEY` unset, the run holds no seller key. It asks the API's seller agent (`POST /api/booking/:id/seller`, see `backend/README.md`) and waits until the chain says accepted. It asks once before spending, to check that the seller agent is on and is `SELLER_ADDRESS`, and it stops with the reasons when refused. With `TEST_SELLER_KEY` set, the same run sends the accept itself. The dispute's evidence says which of the two happened.

## Run

Copy `.env.example` to `agent/.env` and fill it in, with `SELLER_ADDRESS` or `TEST_SELLER_KEY`. The seller must be on the API's allowlist. Once the API asks for a login, set `AGENT_API_KEY` to the API's value. From the repo root:

```bash
pnpm --filter @ethcm/agent test                                        # no network
node --env-file=agent/.env agent/src/agent.mjs agent/reports/failed.txt     # files a real testnet dispute
node --env-file=agent/.env agent/src/agent.mjs agent/reports/delivered.txt  # releases the money
```

A run takes about 5 to 6 minutes. After a dispute, the seller's own statement has to be sent at once, within the 15 minute evidence period. With `TEST_SELLER_KEY` set the run prints the command (add `--env-file=agent/.env`).

### Telegram dispute handoff

Use `/booking <bookingId>` to check the booking status. Once ruled, the reply shows the confirmed ruling. When the API has matched the ruling event, the reply also shows the buyer and seller payouts in USDC and the ruling transaction hash.

In the concierge bot, send `/dispute <bookingId>` using the booking's `0x`-prefixed 32-byte ID. Open the button, connect the wallet that paid for the booking, then enter and sign the evidence in the app. The app handles evidence submission and fee review. If you add a complaint to the command, the bot sends usage instructions.

The workflow source lives in `n8n/tourist-concierge.ts`. Run `pnpm --filter @ethcm/agent test` for local workflow and agent tests. The browser signing implementation is tracked separately.
