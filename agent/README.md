# agent

An autonomous agent with its own wallet, for the Kleros track. It follows fixed rules in code; it is not an AI model and needs no paid service. Testnet only (Arbitrum Sepolia, Kleros court 8).

It books through our API, pays 1 test USDC into the booking contract, waits until the service time has passed, then reads a delivery report:

| Report | Action |
| --- | --- |
| `Service delivered: yes` | Releases the money to the seller |
| `Service delivered: no` | Files a Kleros dispute, submits evidence and asks for a full refund |
| Missing, repeated, unknown or contradictory lines | Stops and signs nothing more |

`Notes:` in a report never affects the decision. Every transaction passes one guard: chain 421614, three known contracts, 1 USDC and 0.002 ETH of value per run (gas comes on top).

For the demo, the seller's accept is sent by the same run with `TEST_SELLER_KEY`, and the evidence says so.

## Run

Copy `.env.example` to `agent/.env` and fill it in. The seller must be on the API's allowlist. From the repo root:

```bash
pnpm --filter @ethcm/agent test                                        # no network
node --env-file=agent/.env agent/src/agent.mjs agent/reports/failed.txt     # files a real testnet dispute
node --env-file=agent/.env agent/src/agent.mjs agent/reports/delivered.txt  # releases the money
```

A run takes about 5 to 6 minutes. After a dispute, send the seller's own statement at once with the command it prints (add `--env-file=agent/.env`): the evidence period is 15 minutes.

`n8n/tourist-concierge.ts` is a separate Telegram bot; see `CLAUDE.md`.
