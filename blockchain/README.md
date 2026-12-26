# ETHCHiangMAi blockchain

Foundry project for the contracts in `docs/SPEC.md` (PromptPay PayFi + Protected Booking).

## Status

- `PromptPayTreasury` implemented with all SPEC §3.1 behavior (EIP-712 quotes, optional permit, Paid → Processing → Settled, refund paths, pause, owner setters).
- `ProtectedBooking` implemented with the agreed SPEC §3.2 interface changes: `bookings(bytes32)` getter, `BookingStatusChanged` event, 3-word `extraData` with dispute kit 1, labelled dispute template and non-reverting `rule()` for rulings 0–3.
- 55 Foundry tests pass (27 PromptPayTreasury + 28 ProtectedBooking).
- Shared package `@ethcm/contracts` (`shared/contracts/`) has `addresses.json`, generated ABIs for both contracts, EIP-712 helpers and 12 tests.
- Optimism Sepolia and Arbitrum Sepolia deployments are live; mainnet is not deployed (needs explicit approval).
- Court 8 test dispute `260` ruled `0` at 19:01 +07 (seller paid 0.10 USDC in full, payer 0.00); dispute `261` is still Disputed.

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

Refund timing verified on the live 60-second testnet deployment (26 Dec, 17:43–17:47 +07):

- Order A `0x55d6ea6870e637b0e10475a7e321408f741dcefbe91b37ddca16a0c90bb40085` (0.01 USDC): paid tx `0xddefe38fe05ea93c84d7322b5bd2ae1fcfaaf0327117b089a0d297f710ae04ee`; payer refund before the timer reverted `not authorized`; refund after the 60s timer tx `0x2e47dc8f743db75b849ad467bfaa045139caefb8a6ac2601aa1c6bcf822885f2` set status `Refunded` (4) and restored payer USDC.
- Order B `0xa6a9836ce0c74ee4b4e5d54969fda5152714f3e24003c85c35224949c299f2c0` (0.01 USDC): paid tx `0xab128508fba19cf47ca1bd7d9ce923520e4158e295554606bb32123b50ffb649`; operator `markProcessing` tx `0xe67e0120b97721784985d64ef6a4a1ac3ffdd51479fb71b64fd964c71db4b6d0`; payer refund while Processing reverted `not authorized`; refund after the processing timeout tx `0x676e7aa4801fbe58879ff838c00bba9fb2557bff64d34aef77c8c6a50d5e7492` set status `Refunded` (4) and restored payer USDC.
- Test setup intentionally shortened `processingTimeout` to 30s and temporarily used our test quoteSigner/operator; after the test the owner restored team `quoteSigner` `0x0B0D130f8123856c1Bc69E4c8219F51AF74779Bf`, `operator` `0xf9492B2a471Fe73137e5a44431003Be47e3cA670`, and `processingTimeout` 600 (restore txs `0x3b4cbdcf2488d3aac8c6bdfb77a3cc755890d0ec5d178c9a9a41b24249ba4201`, `0x670b752f61226b7cb18f32abb0f8db1322eb0e47d5dda43a87853c0003c6e2fb`, `0xdef4ad809d832a098e2f407909c295a468b8173575f4f12f1e3efbf89ca0bb8b`). `refundDelay` remains 60s; payer USDC 9 USDC before and after.
- Branch state: PR #13 merged; docs PRs #22/#23 merged into `mergedTest`/`main` at 18:58 +07; flow GUI and these ruling records are on `piyush`.

## Arbitrum Sepolia deployment

- `ProtectedBooking`: `0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e`
- USDC: `0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d`
- KlerosCore: `0xE8442307d36e9bf6aB27F1A009F95CE8E11C3479`
- DisputeTemplateRegistry: `0xe763d31Cb096B4bc7294012B78FC7F148324ebcb`
- `courtId`: 8, `minJurors`: 3, `templateId`: 216
- `extraData`: `abi.encode(uint256(8), uint256(3), uint256(1))` (96 bytes; classic dispute kit 1)
- deploy tx: `0x230596c518da524007a2e1d2c438dcd37afac5e267eebbd990b94bdaea4a5f30`, block `341183149`
- Template: `script/templates/booking-template.arbitrumSepolia.json`; answers labelled 0x01 pay seller, 0x02 refund payer, 0x03 split; policyURI `/ipfs/QmTaZuQjJT9NZCYsqyRmEwLb1Vt3gme1a6BS4NQLiWXtH2`; mappings `[]` (same template file pattern exists for Arbitrum One).
- Smoke booking `0xf6249b666d30719fbc3559f16ed2464ad5d9e3363c0ec8858f31f55fba79c624` (`keccak256("protected-booking-smoke-1")`, 0.1 USDC) reached Released:
  - approve: `0xf82276801db7657aa194808d40580f6c9480a790f26f577da753bf27c72f3b4a`
  - offer: `0xf3bc47fb7f4d27dd6040801812469a47d30b6a6873bc8aef6b0606b7cb0279ab`
  - accept: `0xc87b2f1daf0d3b7c7d8d7b02a0f2a100ad16df0ff8bc9b49da24f309afd71a8e`
  - release: `0x07a6e652f5ad103674687af745d2fa1ba0e048c0757fd9cd2dd953bae3f74f3d`
  - final: status 3 (Released), seller received 0.1 USDC, payer holds 9.9 USDC; contract USDC 0.
- Test Court 8 dispute `260` was filed from this contract for booking `0x48a5b6f947dec5695439e4428678efb6f6a9c08cda346d82dbdfb5761fa506c6` (0.1 USDC; template 216):
  - dispute tx: `0x3fba20fb63f4a8085ca17421b89329c94235a8a2ca7973b8ddbd2628092d040e` (block 341188532)
  - evidence tx to EvidenceModule: `0x228c2cc81bc4c94897aac254009e620dbe7539fa6fa1058f3a37ec9a72b57848` (block 341188722)
  - ruled at 19:01 +07 (block `341206692`): ruling `0` — seller paid `0.10 USDC` in full, payer `0.00`; booking status `5` (Ruled).
  - Ruled / BookingStatusChanged tx: `0x20a83f06267617e7180124d380be1d38eecd6c42dca052e60e45fa8a7b88cf22`.
- Court 8 dispute `261` (backend booking `0x2f269ab924cd90e28ad27e45bc97b234de36b799e755f8f9550c3b5f984fc756`) was still `Disputed` (status 4) at 19:05 +07.
- `shared/contracts/addresses.json` records the address, deployBlock and templateId; `abi/ProtectedBooking.json` is generated by `sync-abi.mjs`.
- Template registration happens in the constructor. Varad's backend can file further Court 8 disputes via the live backend; evidence is submitted separately via Kleros EvidenceModule.

## Flow check GUI

`blockchain/flow-gui/` is a standalone read-only blueprint monitor for the two testnet contracts. No build step or dependencies:

```bash
python3 -m http.server 4173 --bind 127.0.0.1
# open http://127.0.0.1:4173/blockchain/flow-gui/
```

It reads events and config directly from the Optimism Sepolia and Arbitrum Sepolia public RPCs, lights up the state diagrams, shows config mismatch checks and a live event trace. No wallet or writes. Details in `blockchain/flow-gui/README.md`. Headless check at 19:05 +07 confirmed it renders booking `0x48a5…06c6` as **Ruled**, ruling 0, seller 0.10 / payer 0.00, with the Ruled tx link.

## Keys

All role keys live only in `blockchain/.env` (mode 600, gitignored). Forge loads this file automatically for scripts; never echo or commit it. `script/DeployPromptPayTreasury.s.sol` reads keys and constructor addresses from env; set `QUOTE_SIGNER_ADDRESS=0x0B0D130f8123856c1Bc69E4c8219F51AF74779Bf` and `OPERATOR_ADDRESS=0xf9492B2a471Fe73137e5a44431003Be47e3cA670` for the team configuration. `script/DeployProtectedBooking.s.sol` reads `ARB_DEPLOYER_KEY`/`ARB_DEPLOYER_ADDRESS`; `script/SmokeProtectedBooking.s.sol` reads `PAYER_KEY`/`ARB_SELLER_KEY`.

## Not yet done

- Optimism mainnet deploy (requires explicit approval; spends funds) and Arbitrum One deploy only if the sponsor confirms Court 34.
- Court 8 dispute `261` awaiting ruling (backend booking).
- `docs/SPEC.md` §3.2/§0 and the root README testnet section are already updated via merged PRs #22/#23.
