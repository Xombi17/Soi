# ETHCHiangMAi blockchain

Foundry project for the contracts in `docs/SPEC.md` (PromptPay PayFi + Protected Booking).

## Status

- `PromptPayTreasury` implemented with all SPEC §3.1 behavior (EIP-712 quotes, optional permit, Paid → Processing → Settled, refund paths, pause, owner setters).
- `ProtectedBooking` implemented with the agreed SPEC §3.2 interface changes: `bookings(bytes32)` getter, `BookingStatusChanged` event, 3-word `extraData` with dispute kit 1, labelled dispute template and non-reverting `rule()` for rulings 0–3.
- 64 Foundry tests pass (27 PromptPayTreasury + 28 ProtectedBooking + 9 EthToTusdSwap).
- Shared package `@ethcm/contracts` (`shared/contracts/`) has `addresses.json`, generated ABIs for `PromptPayTreasury`, `ProtectedBooking`, `TestUSD`, `EthToTusdSwap`, EIP-712 helpers and 13 tests.
- Optimism Sepolia and Arbitrum Sepolia deployments are live; mainnet is not deployed (needs explicit approval).
- Court 8 test dispute `260` ruled `0` (seller paid 0.10 USDC); backend dispute `261` ruled `1` (seller paid 1 USDC); refund-path dispute `262` ruled `2` at 20:36 +07 (seller paid 0, payer refunded 0.10 USDC); agent dispute `265` ruled `2` at 22:12:18 +07 (seller paid 0, payer refunded 1.00 USDC; Ruled/payout tx `0x292e99131c4900dbb1b70515272b483e7ba878cc0e928efade8616feca61df1e`, block `341250768`).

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
- Court 8 dispute `261` (backend booking `0x2f269ab924cd90e28ad27e45bc97b234de36b799e755f8f9550c3b5f984fc756`) ruled `1` (seller paid 1 USDC; status 5) — checked 20:09 +07.

### Refund-path dispute 262 (19:25 +07)

- Booking `0x2685f9ab4549993360daefe70ed8f51fec5e8fa509d0cd16da55175b3321266d`: 0.1 USDC (100,000 raw units), payer `0x86C23956e64C9Af42Df26a83765102da10F0aFe1`, seller `0x8D4e6059DCF8c3773c353c30F9b1c0AE5f98e795`, serviceTime/acceptDeadline `1798287887`, complaintWindow `86400` (1 day), termsHash `0xb6834059326224a9e84243683e77b8e7cdfc8248a5dfadbab8e56fedac6558e9`.
- approve USDC: `0xe81224c1181dfbe53284f3155c7a1e2510d26bb90be1870d4e1175e519cae0da` (block `341211972`, 19:24:40 +07)
- offer: `0x11d1a77f9e247886927efb081af5807e1a49b916cc7d6b03b809c45701cb2657` (block `341211985`, 19:24:43 +07)
- accept: `0x4a87b8683a89f4ede57be874cfbf7f99648ee66df152451854661582f6e3a11c` (block `341211991`, 19:24:45 +07)
- dispute: `0xc256ff751d83be4a872b8d03f34869804bb1b8e0b0f50fc90a980e70c664859b` (block `341212212`, 19:25:42 +07) — `disputeId` `262`, court 8, 3 jurors, template 216, extraData `abi.encode(8,3,1)`, fee 0.00081 ETH; `disputeToBooking(262) = 0x2685f9ab…21266d`.
- Evidence: `0xb0678705d1c9edcfc92ac06e98bb759a88f5d77d06a7b7986090b657510eb70e` (block `341212324`, 19:26:10 +07), submitted to Kleros EvidenceModule `0xA88A9a25cE7f1d8b3941dA3b322Ba91D009E1397`; JSON evidence `{"name":"Payer refund claim - booking not delivered","title":"Refund claim: seller did not deliver the booking","description":"The payer escrowed 0.1 USDC for a Chiang Mai booking (booking 0x2685f9ab4549993360daefe70ed8f51fec5e8fa509d0cd16da55175b3321266d) using ProtectedBooking. The seller accepted the booking. The agreed service time has passed, but the seller did not provide the booked service or deliver the booking as described. The payer did not receive what was paid for, and the seller has provided no evidence of delivery. The payer requests a full refund of the 0.1 USDC escrow under answer 0x02 (Refund the payer)."}`.
- Event log from EvidenceModule (payer evidence): topic0 `0x39935cf45244bc296a03d6aef1cf17779033ee27090ce9c68d432367ce106996`; indexed dispute ID `262`, submitter `0x86C239…aFe1`; evidence text hash tied to the tx above.
- Seller statement evidence submitted from seller `0x8D4e6059DCF8c3773c353c30F9b1c0AE5f98e795` at 19:31 +07: tx `0x59ff198a94b4e0183bf016e11ebbce448d14e6bf25e2f37465f28bfafead2d94` (block `341213526`, status 1). EvidenceModule event topic0 `0x39935cf45244bc296a03d6aef1cf17779033ee27090ce9c68d432367ce106996`, indexed dispute ID `262`, submitter `0x8D4e6059DCF8c3773c353c30F9b1c0AE5f98e795`; JSON confirms the seller accepted booking `0x2685f9ab…21266d`, service time `2026-12-26T12:24:47Z` / unix `1798287887` passed before the dispute, did not provide the booked service, has no delivery evidence, and agrees ruling 2 (full refund to payer).
- State at 19:27 +07: booking status `4` (Disputed), `ruling` 0 (unset), contract USDC 1.1 (includes this 0.1), payer 8.7 USDC; watcher `aut_2b2518045001VG8kAP8gw2V0yP` every 10 min; ruling expected ~21:00 +07.
- Flow GUI headless check at 19:27 +07: 4 bookings (262 latest Disputed 0.10 USDC, 260 Ruled, 261 Disputed, smoke Released); 14/14 config rows OK.
- **Ruled `2` at 20:36:09 +07** (block `341228389`, tx `0x8e97e5cef5faf02c850fee986d0c959d601037ee621db370e75dffafc06598e2`, status 1): Ruled log `ruling 2`, `sellerPaid 0`, `payerPaid 100000` (0.10 USDC); USDC Transfer `100000` from ProtectedBooking to payer `0x86C239…aFe1`. Payer USDC `7.8` (after the agent's 1 USDC booking), contract USDC `1.0`, seller `1.2`. Watcher fired.
- Flow GUI headless check at 20:37 +07 (new transit-map UI from PR #28): 5 bookings (3 Ruled, 1 Disputed, 1 Released); dispute 262 shows "Final ruling: refund the payer. Seller received 0.00 USDC, payer 0.10 USDC." with Ruled tx; 265 shows Disputed; 6 Quick Pay orders (4 settled, 2 refunded).
- `shared/contracts/addresses.json` records the address, deployBlock and templateId; `abi/ProtectedBooking.json` is generated by `sync-abi.mjs`.

### Autonomous agent dispute 265 (20:17 +07, `origin/varad`)

- Agent command: `node agent/src/agent.mjs agent/reports/failed.txt`; seller follow-up: `node backend/scripts/booking-testnet.mjs seller 0x3d401894c61019a606224249f95597565d6ed8a5acd90181c78a7b1aa8fea`.
- Booking `0x3d401894c61019a606224249849f95597565d6ed8a5acd90181c78a7b1aa8fea`: 1 USDC, payer `0x86C23956…aFe1`, seller `0x8D4e6059…e795`, serviceTime/acceptDeadline `1798290958`, complaintWindow `86400`, termsHash `0x0f69701965cb68921f8689e7bf68af20760b1e2115f949092dfd436e1121a500`.
- approve: `0xd7aded931eef87d214c387484f6212539c4dbd922817836792395e849ec37d50` (block `341222874`, 20:12:00 +07)
- offer: `0xb843f462907304064ed3a111ad4328963cc611878f0373c8ddbfc7b13fb720a7` (block `341222884`, 20:12:03 +07)
- accept: `0xace8baecb891afe28de3f29182fb8e50161d099f2cb7f077cd4ecf5253a84269` (block `341222898`, 20:12:06 +07)
- dispute: `0x663d601850a8628f4a7bc6197c108164fc673d1d9c9224847bf0aab536d1b96a` (block `341224031`, 20:17:03 +07) — `disputeId` `265`, court 8, template 216.
- agent evidence: `0xfe1cbd403d465ef908d4d129e9b0bfed548694d79d9dbabc7166bf08c5526d60` (block `341224043`, 20:17:07 +07)
- seller statement: `0xa662d56d0a86a14da0914b8a8b84eec5ad94e99871809b61d93b14fe56743731` (block `341224092`, 20:17:21 +07)
- State at 20:37 +07 (historical): status `4` (Disputed), disputeId `265`, ruling 0 (unset); `disputeToBooking(265) = 0x3d401894…aa8fea`; watcher `aut_2b280ad68001BgYNZlzPy0qHAz` every 10 min.
- **Final ruling `2` at 22:12:18 +07** (block `341250768`, tx `0x292e99131c4900dbb1b70515272b483e7ba878cc0e928efade8616feca61df1e`, status 1): seller paid 0, payer paid 1,000,000 raw USDC (1.00 USDC); USDC Transfer 1,000,000 from ProtectedBooking to payer `0x86C239…aFe1`; booking status 5 (Ruled). Watcher fired. Flow GUI at 22:36 +07: 5 bookings (4 Ruled, 1 Released); all four disputes ruled; 265 shows Ruled / “Payer was refunded”; 13/13 settings match.
- Template registration happens in the constructor. Varad's backend can file further Court 8 disputes via the live backend; evidence is submitted separately via Kleros EvidenceModule.

## tUSD bridge demo stack (OP Sepolia, deployed 27 Dec 2026 02:45 +07)

Parallel tUSD stack for the Sepolia → OP Sepolia Portal Bridge + swap demo. The existing live Quick Pay API and frontend still point at the original Circle-USDC `PromptPayTreasury` above; wiring this stack into frontend/backend is not done yet.

- `TestUSD` (name "Test USD", symbol `tUSD`, 6 decimals, minter-controlled by owner): `0x4c14629dAfF3CBd8968F42c574eDb278986CFB96` (deploy block `53255879`, deploy tx `0x7abe6bd24ac6bc4f25cd8e16f97ab6db662a5d3487929cf49be472f189be2749`)
- `EthToTusdSwap` (call `swap()` with ETH; mints tUSD to caller at `tusdPerEth = 1577_000000` = $1,577/ETH, owner-set demo rate, no fee): `0xA7a1aD526859d81B8C0507a9ef408d0fA6466859` (deploy block `53255879`, deploy tx `0x2d39e97d401f336f5ad0a0f114329028b655b34592dd033d139ae1f5ad28115a`)
- `TestUSD.setMinter(EthToTusdSwap, true)` tx `0xb219cc42ebfb44d84f4a0cb301955d7945271e9f59e189840ea584b41ceaaae0`
- `PromptPayTreasuryTusd` (same `PromptPayTreasury` bytecode, token = `TestUSD`, owner `0x287Ff3c4…6808`, treasury `0xe1e4c4c2…113E`, quoteSigner `0x0B0D…79Bf`, operator `0xf949…A670`, refundDelay 60s, processingTimeout 600s): `0x023cb527983155E6cC88E36063FDFEef32Ced9e3` (deploy block `53255891`, deploy tx `0xbe6a313d94ae321f880a494fb468581c31357fe444bdd879c3377ef623aaf320`)
- Smoke swap: `0.0002 ETH → 315,400 raw tUSD (0.3154 tUSD)` tx `0xf8e5252f1ecf0791983aff8ed96aae64bdfba4a7740f745649cc5af212e5993f` (block `53255910`); deployer tUSD balance `315,400`.
- Frontend/backend hookup, Portal Bridge end-to-end test and Quick Pay cutover to tUSD are pending. `@ethcm/contracts` now exposes `TestUSD.json`, `EthToTusdSwap.json`, `tusd` address and `PromptPayTreasuryTusd` / `TestUSD` / `EthToTusdSwap` entries.
- Scripts: `script/DeployTusd.s.sol`, `script/DeployTusdTreasury.s.sol`, `script/SmokeEthToTusdSwap.s.sol`; tests `test/EthToTusdSwap.t.sol` (9 tests; 64 Foundry tests total).

## Flow check GUI

`blockchain/flow-gui/` is a standalone read-only blueprint monitor for the two testnet contracts. No build step or dependencies:

```bash
python3 -m http.server 4173 --bind 127.0.0.1
# open http://127.0.0.1:4173/blockchain/flow-gui/
```

It reads events and config directly from the Optimism Sepolia and Arbitrum Sepolia public RPCs, lights up the state diagrams, shows config mismatch checks and a live event trace. No wallet or writes. Details in `blockchain/flow-gui/README.md`. Headless check at 19:05 +07 confirmed it renders booking `0x48a5…06c6` as **Ruled**, ruling 0, seller 0.10 / payer 0.00, with the Ruled tx link; at 19:27 +07 it showed 4 bookings (262 latest, Disputed 0.10 USDC) and 14/14 config rows OK. At 22:36 +07 (after 265 ruling) it showed 5 bookings (4 Ruled, 1 Released), all four disputes Ruled, 265 as Ruled / “Payer was refunded”, and “All 13 contract settings match”.

## Keys

All role keys live only in `blockchain/.env` (mode 600, gitignored). Forge loads this file automatically for scripts; never echo or commit it. `script/DeployPromptPayTreasury.s.sol` reads keys and constructor addresses from env; set `QUOTE_SIGNER_ADDRESS=0x0B0D130f8123856c1Bc69E4c8219F51AF74779Bf` and `OPERATOR_ADDRESS=0xf9492B2a471Fe73137e5a44431003Be47e3cA670` for the team configuration. `script/DeployProtectedBooking.s.sol` reads `ARB_DEPLOYER_KEY`/`ARB_DEPLOYER_ADDRESS`; `script/SmokeProtectedBooking.s.sol` reads `PAYER_KEY`/`ARB_SELLER_KEY`.

## Not yet done

- Optimism mainnet deploy (requires explicit approval; spends funds) and Arbitrum One deploy only if the sponsor confirms Court 34.
- All four testnet disputes (260, 261, 262, 265) are finalized; no pending disputes.
- `docs/SPEC.md` §3.2/§0 and the root README testnet section are already updated via merged PRs #22/#23.
