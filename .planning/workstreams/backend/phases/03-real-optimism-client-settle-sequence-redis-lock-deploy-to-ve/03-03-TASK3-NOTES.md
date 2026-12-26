# 03-03 Task 3: testnet payment (code only)

Code in `cc3215d` and `6ae98eb`, on top of `c725007` (merge of `origin/piyush` 8055f7b). **The payment has not been run**: it needs Varad's keys (`backend/README.md`, "Testnet payment"). Task 4 (mainnet) is not started. Nothing deployed, no transaction sent.

## What changed
- `@ethcm/contracts` added to backend dependencies, `transpilePackages` and the lockfile (the workspace link only).
- `lib/quote.ts` signs `quoteTypedData` from the package. A fixed key and quote give the signature the old local typed data gave (`test/quote-signature.test.ts`, written and passed before the change).
- `lib/chain/treasury-abi.ts` stays typed by hand; `test/treasury-abi.test.ts` compares each entry with the package ABI. Checked that it fails when two outputs of `orders` are swapped.
- `scripts/pay-testnet.mjs`: pays, settles twice, reads the order, proves it on chain. `settle <orderId> <txHash>` finishes a stopped run with no key.

## Checks
- `pnpm -r typecheck` passed (after `pnpm --filter frontend build`, for image types).
- `pnpm -r test`: backend 538, contracts 7, qr 40, frontend 22, none failed.
- `pnpm --filter @ethcm/backend build`; `backend/scripts/smoke.sh`: 19 checks, 0 failed.
- Built server, live mode, fake keys, real testnet address and public RPC: health `ok`, `live`, `11155420`.
- Script refusals against real RPCs: missing or bad settings, mainnet RPC, address without code, mock API, API down, unreachable RPC (URL not printed).
- Full flow and failure cases: the script and the real built server against a throwaway fake chain and fake Redis (not in the repo). Proves the logic, not real-chain behaviour.
- `settle` mode against the real contract with a stub API, read-only: its chain proof passed on an order already settled there (`0x64a6693c…1afb`, 1 USDC, `DEMO-0001`).

## Added beyond the request
- Before spending, the script also checks that the contract takes testnet USDC and that the quote is signed by the contract's `quoteSigner`.
- Log queries go in 10,000-block windows: the public RPC refuses more.

## Piyush's contract against our settle flow
No mismatch found: `orders` outputs and status order, the four events, operator-only writes, and the EIP-712 domain (read from the chain) fit. It also refuses `tokenAmount` 0, which the server never quotes.

## Server gap found (ours, not fixed here)
Live health does not check the operator key or quote signer against the contract. A wrong `OPERATOR_KEY` shows only after the payer has paid: settle fails, and the payer can refund after 60 s. The script checks the signer but cannot see the operator key.

## Not verified
- A real payment: Varad's keys against the contract's `quoteSigner` and `operator`, the server's two writes, the script's `approve` and `payPromptPay`, gas cost.
- Both against the load-balanced public RPC while writing. If it lags and settle fails, run the printed `settle` command.
- Real Upstash with the `live:` key prefix.
- A Vercel build with `@ethcm/contracts`; the deployed mock API still runs the older code.
- That the deployed bytecode is built from `blockchain/src`.
