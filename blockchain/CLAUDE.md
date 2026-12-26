# blockchain (Piyush)

Foundry project for PromptPay PayFi + Protected Booking (SPEC 3.1, 3.2, 4.1).

## Run and test

```bash
cd blockchain && forge build && forge test && forge fmt --check   # 27 tests
cd shared/contracts && npm run typecheck && npm test              # 7 tests
node shared/contracts/scripts/sync-abi.mjs --check
```

## Current state

- `PromptPayTreasury` implemented/tested (SPEC 3.1, 27 tests): EIP-712 quotes, optional permit with allowance fallback, refund rules, operator/owner functions, pause.
- `IProtectedBooking` interface compiles; implementation pending (Phase 4).
- `shared/contracts/` is `@ethcm/contracts`: `addresses.json`, generated `abi/PromptPayTreasury.json`, EIP-712 helpers and tests.
- Optimism Sepolia deployed and smoke-tested; mainnet not deployed (needs explicit approval).
- **Open decision:** KlerosCore reads 3 words from `extraData` (courtId, minJurors, disputeKitId). SPEC 3.2 shows 2 words; recommend `abi.encode(uint256(courtId), uint256(minJurors), uint256(1))`. Needs all three to agree.

## Optimism Sepolia

- `PromptPayTreasury`: `0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0`
- USDC: `0x5fd84259d66Cd46123540766Be93DFE6D43130D7`
- `owner`: `0x287Ff3c4Be754b9A505d8d0eF7C109D53e156808`
- `treasury`: `0xe1e4c4c2E05d601e3601d6f1b1F0Ff8049D8113E`
- `quoteSigner`: `0x0B0D130f8123856c1Bc69E4c8219F51AF74779Bf` (team key)
- `operator`: `0xf9492B2a471Fe73137e5a44431003Be47e3cA670` (team key)
- `refundDelay` 60s, `processingTimeout` 600s, cap `5_000_000` raw units
- Deploy tx and smoke-payment txs are in `blockchain/README.md`.

## Stack and traps

- Solc `0.8.28`, `evm_version = cancun`, OZ `5.6.1`, `@kleros/kleros-v2-contracts@2.0.0-rc.2` via npm; one OZ copy in `remappings.txt`.
- `DisputeRequest` must use the package's 3-argument `IArbitrableV2` event, not the 5-argument docs example.
- `forge install` tracks `lib/forge-std` as a submodule.
- Keys only in `blockchain/.env` (gitignored, mode 600); Forge loads it automatically for scripts. Never print or commit it.
- Never hand-edit `shared/contracts/abi/*.json`; regenerate with `sync-abi.mjs`.
