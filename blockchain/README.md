# ETHCHiangMAi blockchain

Foundry project for the contracts in `docs/SPEC.md` (PromptPay PayFi + Protected Booking).

## Status

- `PromptPayTreasury` implemented with all SPEC §3.1 behavior (EIP-712 quotes, optional permit, Paid → Processing → Settled, refund paths, pause, owner setters).
- 27 Foundry tests pass, including the cross-checked EIP-712 digest vector.
- Shared package `@ethcm/contracts` (`shared/contracts/`) has `addresses.json`, generated ABI, EIP-712 helpers and tests.
- `IProtectedBooking` interface compiles; implementation is Phase 4.

## Commands

```bash
cd blockchain
forge build
forge test
forge fmt --check
```

```bash
cd shared/contracts
npm run typecheck
npm test
node scripts/sync-abi.mjs --check
```

## Optimism Sepolia deployment

- `PromptPayTreasury`: `0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0`
- USDC: `0x5fd84259d66Cd46123540766Be93DFE6D43130D7`
- `owner`: `0x287Ff3c4Be754b9A505d8d0eF7C109D53e156808`
- `treasury`: `0xe1e4c4c2E05d601e3601d6f1b1F0Ff8049D8113E`
- `quoteSigner`: `0x0B0D130f8123856c1Bc69E4c8219F51AF74779Bf`
- `operator`: `0xf9492B2a471Fe73137e5a44431003Be47e3cA670`
- `refundDelay`: 60s, `processingTimeout`: 600s
- deploy tx: `0xf62f20f343c39ef441352cbef549cebd504c67e2b9fe44a8134bc5e8e436f85b`

Smoke payment (order `0x64a6693c98dc1384624ab6c43a7b5900dfa5b0ed1765aa9938253b1eadc71afb`):

- approve: `0x390a5c814e2ce64f32cbb715bc7039dda1697e0dd5429df554b2c815afa503a9`
- payPromptPay: `0xdbbf2c6635bf2ecf21acb2f403c70d36bfbb2892bddf5020b1d41e4b7d4457b4`
- markProcessing: `0xc1a56d07a14312394847b0405aeb4c860325856f8ba0cf4d15f1f45cc8ff6c70`
- recordSettlement: `0xcc70d8d39f12a7f539c0dd2f0033193c8d6508d207fb6ea893f52155ce80d304`

The quoteSigner/operator were rotated to the team addresses from the backend handover after the smoke payment.

## Keys

All role keys live only in `blockchain/.env` (mode 600, gitignored). Forge loads this file automatically for scripts; never echo or commit it. `script/DeployPromptPayTreasury.s.sol` reads keys and constructor addresses from env; set `QUOTE_SIGNER_ADDRESS=0x0B0D130f8123856c1Bc69E4c8219F51AF74779Bf` and `OPERATOR_ADDRESS=0xf9492B2a471Fe73137e5a44431003Be47e3cA670` for the team configuration.

## Not yet done

- Optimism mainnet deploy (requires explicit approval; spends funds).
- `ProtectedBooking` implementation, dispute template and Arbitrum Sepolia deployment.
- `extraData` decision: KlerosCore reads 3 words (court, minJurors, disputeKitId=1); SPEC §3.2's 2-word encoding is unsafe. Pending team decision.
