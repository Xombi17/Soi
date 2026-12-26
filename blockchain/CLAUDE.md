# blockchain (Piyush)

Foundry project for PromptPay PayFi + Protected Booking. Spec sections 3.1, 3.2 and 4.1.

## Run and test

```bash
cd blockchain
forge build
forge test        # 27 tests
forge fmt --check
```

`@ethcm/contracts` in `shared/contracts/`:

```bash
cd shared/contracts
npm run typecheck
npm test          # 7 tests
node scripts/sync-abi.mjs --check
```

## Current state

- `PromptPayTreasury` implemented and tested (SPEC 3.1, 27 tests): EIP-712 quotes, optional permit with allowance fallback, refund rules, operator/owner functions, pause.
- `shared/contracts` has `addresses.json`, generated ABI (`abi/PromptPayTreasury.json`), EIP-712 helpers and tests.
- `IProtectedBooking` interface compiles; implementation pending (Phase 4).
- Sepolia deployment + smoke payment complete on Optimism Sepolia.
- Mainnet not deployed; requires explicit approval.
- Open decision: ProtectedBooking `extraData` 3-word encoding (`courtId`, `minJurors`, classic dispute kit `1`) — KlerosCore reads a 3rd word; SPEC 3.2 currently shows 2 words. Needs all three people to agree.

## Optimism Sepolia addresses

- `PromptPayTreasury`: `0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0`
- USDC: `0x5fd84259d66Cd46123540766Be93DFE6D43130D7`
- `owner`: `0x287Ff3c4Be754b9A505d8d0eF7C109D53e156808`
- `treasury`: `0xe1e4c4c2E05d601e3601d6f1b1F0Ff8049D8113E`
- `quoteSigner`: `0x0B0D130f8123856c1Bc69E4c8219F51AF74779Bf` (team key from handover)
- `operator`: `0xf9492B2a471Fe73137e5a44431003Be47e3cA670` (team key from handover)
- `refundDelay`: 60s; `processingTimeout`: 600s; cap `5_000_000` raw units

Deploy tx: `0xf62f20f343c39ef441352cbef549cebd504c67e2b9fe44a8134bc5e8e436f85b`

Smoke payment (ran before rotating quoteSigner/operator to team keys), order `0x64a6693c98dc1384624ab6c43a7b5900dfa5b0ed1765aa9938253b1eadc71afb`:

- approve: `0x390a5c814e2ce64f32cbb715bc7039dda1697e0dd5429df554b2c815afa503a9`
- payPromptPay: `0xdbbf2c6635bf2ecf21acb403c70d36bfbb2892bddf5020b1d41e4b7d4457b4`
- markProcessing: `0xc1a56d07a14312394847b0405aeb4c860325856f8ba0cf4d15f1f45cc8ff6c70`

## Kleros / ProtectedBooking notes

- `@kleros/kleros-v2-contracts@2.0.0-rc.2` is installed via npm; remapping in `remappings.txt`.
- `DisputeRequest` must use the package's 3-argument `IArbitrableV2` event, not the 5-argument docs example.
- OZ `5.6.1`, Solc `0.8.28`, `evm_version = cancun`.
- Keys live only in `blockchain/.env` (gitignored, mode 600); Forge loads it for scripts. Never print/commit it.

## Traps

- `@kleros/kleros-v2-contracts` needs the npm remapping; OZ must resolve to one copy only.
- `forge install` tracks `lib/forge-std` as a submodule.
- `shared/contracts` package name is `@ethcm/contracts`; `blockchain` is `@ethcm/blockchain`.
- Never edit `shared/contracts/abi/*.json` by hand; run `node scripts/sync-abi.mjs`.
