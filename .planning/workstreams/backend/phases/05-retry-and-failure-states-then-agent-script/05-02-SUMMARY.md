# 05-02 summary: the agent (in progress)

Task 1: rules in code, no AI model (Varad, 26 Dec). Task 2: done. Task 3, one real testnet run, waits for Piyush.

## Checked

- `pnpm --filter @ethcm/agent test`: 39 passed, no network. `pnpm install --frozen-lockfile`: passes.
- With the booking id and evidence URI check removed, 2 tests fail; restored, all pass.
- Read only on Arbitrum Sepolia, with throwaway keys: chain id, contract code, balances, block time and receipts work through the agent's adapter. The guard's decoding reproduces the bytes of the real `dispute` and `submitEvidence` transactions of dispute 261.

## Not checked

- No transaction has been sent by the agent. Its full run against the deployed API and contract is Task 3.

## Changed in review

- The decision's reason quoted a sentence that is not in the booking terms. It now names the service time, which is.

## Next

Piyush runs `node --env-file=agent/.env agent/src/agent.mjs agent/reports/failed.txt`, then the printed seller statement command within 15 minutes. Record the ids and hashes here as "testnet, court 8".
