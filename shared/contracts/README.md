# @ethcm/contracts

Shared addresses, generated ABIs and EIP-712 helpers for the backend/frontend.

```ts
import { hashQuoteTypedData, getContractAddress, getNetwork } from "@ethcm/contracts";

const digest = hashQuoteTypedData(10, treasuryAddress, {
  orderId,
  payer,
  qrCommitment,
  thbSatang,
  tokenAmount,
  expiry,
});
```

- `addresses.json` — per network: `chainId`, `usdc` (plus `tusd` on Optimism Sepolia), contract addresses with `deployBlock` and `previous` arrays, and Kleros config (court, core, registry, minJurors, templateId when registered). `null` means not deployed yet.
- `abi/PromptPayTreasury.json`, `abi/ProtectedBooking.json`, `abi/TestUSD.json` and `abi/EthToTusdSwap.json` — generated from `blockchain/out` by `scripts/sync-abi.mjs`; do not hand-edit. The script supports `--check`.
- `src/eip712.ts` — domain name/version, Quote type, typehash, digest and signer recovery helpers using viem.
- `src/addresses.ts` — typed loader and lookups for `addresses.json`.
- Tests: `npm run typecheck && npm test`.
