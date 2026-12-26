# blockchain (Piyush)

Foundry project for PromptPay PayFi + Protected Booking (SPEC 3.1, 3.2, 4.1).

## Run and test

```bash
cd blockchain && forge build && forge test && forge fmt --check   # 64 tests
cd shared/contracts && npm run typecheck && npm test              # 13 tests
node shared/contracts/scripts/sync-abi.mjs --check
```

## Current state

- `PromptPayTreasury` implemented/tested (SPEC 3.1, 27 tests): EIP-712 quotes, optional permit with allowance fallback, refund rules, operator/owner functions, pause.
- `ProtectedBooking` implemented/tested/deployed (28 tests): agreed getter/event, 3-word `extraData` (kit 1), template registered in constructor, rule never reverts for rulings 0–3 and is idempotent after Ruled.
- `@ethcm/contracts`: `addresses.json` (with deployBlock/templateId and `tusd`), generated ABIs for `PromptPayTreasury`, `ProtectedBooking`, `TestUSD`, `EthToTusdSwap`, EIP-712 helpers, 13 tests.
- **tUSD bridge demo stack on OP Sepolia (parallel to live USDC flow):** `TestUSD` `0x4c14629dAfF3CBd8968F42c574eDb278986CFB96` (6-dec tUSD), `EthToTusdSwap` `0xA7a1aD526859d81B8C0507a9ef408d0fA6466859` (`swap()` at owner-set `tusdPerEth` 1577e6, no fee), `PromptPayTreasuryTusd` `0x023cb527983155E6cC88E36063FDFEef32Ced9e3` (team quoteSigner/operator; tUSD token). Smoke: 0.0002 ETH → 0.3154 tUSD (tx `0xf8e5…993f`). Live API/frontend still point at the old Circle-USDC treasury; frontend/backend cutover + Portal Bridge test pending.
- Mainnet is out of scope for now; not deployed.
- `extraData` 3-word encoding agreed by all three (Shreysh commit `338fb1f`); merged via PR #22 (`docs/SPEC.md` §0 row 7 and §3.2).
- PR #13, docs PRs #22/#23, flow GUI PR #28 and PR #39 merged; flow GUI and ruling docs are on `piyush`. Demo script `docs/DEMO_SCRIPT.md` and submission draft `docs/SUBMISSION.md` added.
- Kleros facts: 260, 261, 262 were decided in Kleros court 8 on testnet, where an AI juror (`0x2453…d8C6`) cast all three votes; 260 was a refusal because evidence had no booking terms (ruling 0 pays seller). Backend tests 579.

## Deployments

### Optimism Sepolia (11155420)
- `PromptPayTreasury`: `0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0` (deployBlock 53236130)
- USDC `0x5fd84259d66Cd46123540766Be93DFE6D43130D7`; owner `0x287Ff3c4Be754b9A505d8d0eF7C109D53e156808`; treasury `0xe1e4c4c2E05d601e3601d6f1b1F0Ff8049D8113E`
- quoteSigner `0x0B0D130f8123856c1Bc69E4c8219F51AF74779Bf`; operator `0xf9492B2a471Fe73137e5a44431003Be47e3cA670`; refundDelay 60s; processingTimeout 600s; cap 5,000,000 units.
- Deploy tx/smoke txs in `blockchain/README.md`.
- Refund timing verified on-chain: early refund reverted; refund after the 60s timer worked; refund during Processing reverted; refund after the timeout worked. Team signer/operator and 600s timeout were restored after the test.

### Arbitrum Sepolia (421614)
- `ProtectedBooking`: `0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e` (deployBlock 341183149; deploy tx `0x230596c5...4a5f30`)
- USDC `0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d`; KlerosCore `0xE8442307d36e9bf6aB27F1A009F95CE8E11C3479`; registry `0xe763d31Cb096B4bc7294012B78FC7F148324ebcb`; courtId 8; minJurors 3; templateId 216; extraData = `abi.encode(uint256(8), uint256(3), uint256(1))`.
- Templates: `script/templates/booking-template.arbitrumSepolia.json` + `booking-mappings.json`; policyURI `/ipfs/QmTaZuQjJT9NZCYsqyRmEwLb1Vt3gme1a6BS4NQLiWXtH2`; answers labelled 1 pay seller, 2 refund payer, 3 split.
- Smoke booking released (0.1 USDC). Court 8 dispute `260` ruled `0` at 19:01 +07: seller paid `0.1 USDC` in full, payer 0; booking status 5 (Ruled tx `0x20a8…cf22`, block `341206692`). Backend dispute `261` ruled `1` (seller paid 1 USDC; checked 20:09). Refund-path dispute `262` ruled `2` at 20:36:09 +07 (tx `0x8e97…98e2`, block `341228389`): seller 0, payer refunded 0.10 USDC (payer USDC 7.8, contract 1.0); evidence txs `0xb067…b70e` + seller `0x59ff…2d94`. Agent dispute `265` ruled `2` at 22:12:18 +07 (Ruled/payout tx `0x292e…df1e`, block `341250768`): seller 0, payer refunded 1.00 USDC; USDC Transfer 1,000,000 raw; evidence `0xfe1c…6d60`, seller statement `0xa662…3731`. All four testnet disputes final (260/261/262/265). Varad's backend live booking flow can use the contract; frontend sends `submitEvidence` as a second tx from payer wallet.
- Mainnet is out of scope for now (testnet only).

## Stack and traps

- Solc `0.8.28`, `evm_version = cancun`, OZ `5.6.1`, `@kleros/kleros-v2-contracts@2.0.0-rc.2` via npm; one OZ copy in `remappings.txt`.
- `DisputeRequest` must use the package's 3-argument `IArbitrableV2` event, not the 5-argument docs example.
- `rule()` only callable by arbitrator; never reverts on valid rulings 0–3; duplicate call is idempotent so Kleros is never blocked.
- `dispute()` does not submit evidence (backend does via Kleros EvidenceModule).
- `foundry.toml` has fs_permissions read `./script/templates` for the deploy script; `forge install` tracks `lib/forge-std` as a submodule.
- Flow check GUI: `blockchain/flow-gui/` read-only two-screen transit-map monitor; serve with `python3 -m http.server 4173 --bind 127.0.0.1` and open `/blockchain/flow-gui/`. Read-only RPC, no wallet, no build deps; auto-refresh 10s; chunked logs + backup RPC.
- Keys only in `blockchain/.env` (gitignored, mode 600); Forge loads it automatically for scripts. Never print or commit it.
- Team treasury is live; don't change quoteSigner/operator/processingTimeout without telling Varad (current team keys 0x0B0D…79Bf / 0xf949…A670, 600s). Payer wallet 0x86C2…aFe1 is shared with Varad—coordinate before sending.
- Docs PRs #22 (SPEC 3.2 + 3-word extraData) and #23 (README contracts section) merged at 18:58 +07; flow GUI PR #39 (`flow-gui-polish`) merged to `piyush`; demo/submission docs added.
- Never hand-edit `shared/contracts/abi/*.json`; regenerate with `sync-abi.mjs`.
