# Phase 1: Foundry project, interfaces from section 3, `addresses.json`, `foundry.toml` - Research

**Researched:** 2026-12-26
**Workstream:** blockchain (Piyush), window 14:00-15:00
**Domain:** Foundry (Solidity 0.8.x) interface layer + TypeScript shared package for EIP-712 types and ABIs
**Confidence:** HIGH for toolchain, Kleros interface, EIP-712 vectors, addresses. MEDIUM for `extraData` encoding and the untested `shared/contracts` build wiring.

## Provenance key

- `[VERIFIED: <tool or path>]`: confirmed this session with a tool (npm pack + file read, grep of a file read this session, `forge build` of a probe, `cast`, `viem`, or a live RPC call). Quotes are beside each claim.
- `[CITED: <url>]`: from an official page fetched this session (Circle USDC table).
- `[SPEC §x.y]`: read from `docs/SPEC.md` this session. It is the locked source for Piyush's phase, so the planner treats it as a design input, not as a tool-verified fact.
- `[ASSUMED]`: training knowledge or a design proposal not checked. Listed in the Assumptions Log.

Scratch probe project (not in the repo): `/private/var/folders/02/dwwjppx55g5cxf5kpgb0l4cc0000gn/T/opencode/probe`. Its `forge build` results are cited below. No tracked file outside this RESEARCH.md was modified.

<user_constraints>
## User Constraints (from CONTEXT.md)

No `CONTEXT.md` exists in the phase directory (verified: the directory listing was empty before this file was written). The locked inputs are therefore:

### Locked Decisions
- Frozen interfaces are SPEC section 3 (3.1 `PromptPayTreasury`, 3.2 `ProtectedBooking`, 3.3 API, 3.4 receipts). Changing them needs all three people to agree. `[SPEC §3]` ("Changing anything in section 3 needs all three people to agree. Change it here first.")
- Phase 1 deliverable and done check: "Foundry project, interfaces from section 3, `addresses.json`, `foundry.toml` | `forge build` clean" `[SPEC §4.1]`.
- `shared/contracts/` holds ABIs copied from `blockchain/out` by a script and never edited by hand, `addresses.json`, and EIP-712 types. `[SPEC §3]` ("ABIs are copied from `blockchain/out` by a script and never edited by hand.")
- Keys: `DEPLOYER_KEY` and operator keys go in `blockchain/.env` only. Never committed. `[AGENTS.md §6]` and `[SPEC §3.3]`.
- Edit scope for Piyush: `blockchain/`, `shared/contracts/`, `.planning/workstreams/blockchain/`, and Piyush's section of `handover.md` only. `[AGENTS.md §3]`

### the agent's Discretion
- Dependency install method for OpenZeppelin and Kleros (submodule vs npm), exact `foundry.toml` profile, and the ABI copy script's location. Recommendations below.
- Choice of TypeScript toolchain for `shared/contracts` (tsc build vs plain ESM). Recommendation below.

### Deferred Ideas (OUT OF SCOPE)
- `PromptPayTreasury` and `ProtectedBooking` implementations and their tests (Phase 2 and Phase 4).
- Deploys, contract verification, ABI export from real deploys (Phase 3 and Phase 5).
- Dispute template registration (Phase 4).
- Rate, QR parsing, API routes, and any backend signing code (Varad's `backend/`, `shared/api/`).
</user_constraints>

<phase_requirements>
## Phase Requirements

No requirement IDs were passed to this phase. The roadmap success criterion is `forge build` clean (`.planning/workstreams/blockchain/ROADMAP.md`, Phase 1). The spec deliverable is "Foundry project, interfaces from section 3, `addresses.json`, `foundry.toml`" `[SPEC §4.1]`.
</phase_requirements>

## Summary

Phase 1 is a skeleton phase. It needs a Foundry project that compiles, the frozen SPEC section 3 interfaces written as Solidity, a `foundry.toml` with the right remappings, and a `shared/contracts` package that exposes ABIs, `addresses.json`, and EIP-712 typed-data definitions to the backend. No business logic is needed. The "done" check is `forge build` exiting clean.

The riskiest facts for this phase are about the Kleros dependency, and the research settles them. The published `@kleros/kleros-v2-contracts@2.0.0-rc.2` (the npm `latest` tag) declares a **3-argument** `DisputeRequest` event, and it declares it on `IArbitrableV2`, not on `IArbitratorV2`. A probe that emits the 5-argument form fails to compile with `Error (6160)`. The spec's uncertainty about which version to use is therefore closed for the npm package. Separately, the spec's 2-word `extraData` (`abi.encode(uint256, uint256)`) is read by Kleros as a 3-word value, so it is a real encoding risk that needs a team decision. This is flagged in the Common Pitfalls section.

I built the interface drafts in a scratch Foundry project against Solc 0.8.28, the real Kleros npm package, and OpenZeppelin 5.6.1. They compile, and the ABIs are emitted. The EIP-712 digest was computed two independent ways (`cast` and viem) and both agree, so the backend and the contract can share one test vector.

**Primary recommendation:** Use `forge install` submodules for `forge-std` (v1.18.0, official `foundry-rs` repo) and `OpenZeppelin/openzeppelin-contracts` (tag `v5.6.1`). Install `@kleros/kleros-v2-contracts@2.0.0-rc.2` via npm into `blockchain/node_modules` and remap it. Write the interfaces exactly as drafted in this file. Compile with `solc_version = "0.8.28"`. Put ABIs, `addresses.json`, and the typed data in `shared/contracts/` as `@ethcm/contracts`, built with `tsc`, with ABI sync kept out of the `build` script.

## Architectural Responsibility Map

| Capability | Primary Tier | Secondary Tier | Rationale |
|------------|-------------|----------------|-----------|
| Contract interfaces and ABI definition | Blockchain (Solidity, `blockchain/src`) | — | Interfaces are the on-chain contract surface; they compile to the ABI. |
| EIP-712 Quote typed data and domain | Shared package (`shared/contracts`) | Blockchain (`PromptPayTreasury` on-chain hash) | The backend signs, the contract verifies. One definition is shared, and the on-chain typehash must match it. |
| Quote signing | API / Backend (Varad) | — | Backend holds `QUOTE_SIGNER_KEY`; it signs against the shared typed data. Phase 1 only supplies the types. |
| `addresses.json` (chain IDs, addresses, court IDs) | Shared package (`shared/contracts`) | — | Read by backend and frontend; written by Piyush after deploys. |
| ABI distribution | Shared package (`shared/contracts/abi`) | Blockchain (`out/`, source) | Copied by script, never hand-edited. |
| Kleros dispute creation / ruling callback | Blockchain (`ProtectedBooking`, Phase 4) | — | Phase 1 only declares `IArbitrableV2` inheritance; behavior is later. |

## Standard Stack

### Core
| Library | Version | Purpose | Why Standard |
|---------|---------|---------|--------------|
| Foundry (`forge`) | 1.5.1-stable | Build, test, script | Installed locally. `[VERIFIED: forge --version]` (output: `forge Version: 1.5.1-stable`) |
| Solidity compiler | 0.8.28 | Compile all contracts | Probe compiled "Compiling 22 files with Solc 0.8.28" successfully. `[VERIFIED: forge build in scratch probe]`. Minimum 0.8.24 is forced by OZ `EIP712.sol` (`pragma solidity ^0.8.24;`) `[VERIFIED: @openzeppelin/contracts@5.6.1:utils/cryptography/EIP712.sol:4]` |
| OpenZeppelin Contracts | 5.6.1 | `EIP712`, `SafeERC20`, `ReentrancyGuard`, `ECDSA`, `IERC20Permit` | npm `latest` dist-tag is `5.6.1` `[VERIFIED: npm view @openzeppelin/contracts dist-tags → { latest: '5.6.1', dev: '5.7.0', next: '5.8.0-rc.0' }]`. Git tag `v5.6.1` exists `[VERIFIED: git ls-remote --tags https://github.com/OpenZeppelin/openzeppelin-contracts → refs/tags/v5.6.1]` |
| forge-std | v1.18.0 | Test cheatcodes (Phase 2+) | Highest tag from `foundry-rs/forge-std` `[VERIFIED: git ls-remote --tags --refs https://github.com/foundry-rs/forge-std → v1.18.0 highest]` |
| @kleros/kleros-v2-contracts | 2.0.0-rc.2 | `IArbitrableV2`, `IArbitratorV2`, `IDisputeTemplateRegistry` | npm `latest` dist-tag is `2.0.0-rc.2` `[VERIFIED: npm view @kleros/kleros-v2-contracts dist-tags → { latest: '2.0.0-rc.2' }]`. Note: rc tag, see Legitimacy |

### Supporting
| Library | Version | Purpose | When to Use |
|---------|---------|---------|-------------|
| viem | 2.58.6 | Reference EIP-712 hashing in tests, `isAddress` checksum checks | Use in `shared/contracts` tests only. Pin 2.58.6, not latest (see Legitimacy: 2.58.15 is `too-new`). `[VERIFIED: npm view viem time → newest version older than 30 days is 2.58.6]` |
| typescript | 7.0.2 | Build `shared/contracts` to `dist/` | Pin 7.0.2 (7.1.2 is `too-new`). `[VERIFIED: npm view typescript time → newest version older than 30 days is 7.0.2]`. If the team prefers a 5.x line, that is discretion `[ASSUMED]` |

### Alternatives Considered
| Instead of | Could Use | Tradeoff |
|------------|-----------|----------|
| OZ via git submodule | OZ via npm | Only one OZ copy must reach the compiler. Mixing both gives two `IERC20` types and breaks `SafeERC20` calls. Choose one remapping (see Pitfalls). |
| forge-std from npm (`forge-std@1.1.2`) | `forge install foundry-rs/forge-std` | **Do not use npm forge-std.** Its registry `repository.url` is `git+https://github.com/shunkakinoki/contracts.git`, not `foundry-rs`. `[VERIFIED: npm view forge-std@1.1.2 repository.url → 'git+https://github.com/shunkakinoki/contracts.git']` |
| Kleros via npm | Copy the three interface files into `blockchain/lib/kleros-interfaces` | Copying avoids the SUS npm package but breaks the spec's rule "Import the interface from the installed package" (SPEC §3.2). Use npm unless the checkpoint rejects it. |
| viem for EIP-712 | Pure TypeScript typed-data constants with no deps | Constants alone suffice for `shared/contracts`. viem is only needed for the test. |

**Installation (blockchain):**
```bash
cd blockchain
forge init --no-git --no-commit --force   # or create the layout by hand; do not overwrite README/.env.example
forge install foundry-rs/forge-std@v1.18.0 --no-git
forge install OpenZeppelin/openzeppelin-contracts@v5.6.1 --no-git
npm init -y && npm install --save-exact @kleros/kleros-v2-contracts@2.0.0-rc.2
```

**Installation (shared/contracts):**
```bash
cd shared/contracts
pnpm add -D typescript@7.0.2 viem@2.58.6   # pnpm workspace glob shared/* picks this package up
```

**Version verification:** Each version above was checked with `npm view <pkg> version`, `npm view <pkg> dist-tags`, or `git ls-remote --tags` in this session. Registry checks are listed under Package Legitimacy Audit.

## Package Legitimacy Audit

Gate run: `gsd-tools query package-legitimacy check --ecosystem npm @openzeppelin/contracts @kleros/kleros-v2-contracts forge-std viem typescript` `[VERIFIED: gsd-tools query package-legitimacy check]`.

| Package | Registry | Age | Downloads | Source Repo | Verdict | Disposition |
|---------|----------|-----|-----------|-------------|---------|-------------|
| @openzeppelin/contracts | npm | 5.6.1 published with 2026-02-27 history | 1,383,339/wk | github.com/OpenZeppelin/openzeppelin-contracts | OK | Approved (5.6.1) |
| @kleros/kleros-v2-contracts | npm | 2.0.0-rc.2, published 2026-02-19 | 251/wk | github.com/kleros/kleros-v2 (`git+ssh://git@github.com/kleros/kleros-v2.git`) | SUS (`low-downloads`) | Flagged: `` `@kleros/kleros-v2-contracts@2.0.0-rc.2` [WARNING: flagged as suspicious: low weekly downloads, rc tag — verify before using.] `` Planner must add a `checkpoint:human-verify` task before install. The tarball was read this session; its source is the real Kleros repo layout. |
| forge-std (npm `1.1.2`) | npm | 2022-07-20 | 2,482/wk | `shunkakinoki/contracts` (NOT foundry-rs) | OK by tool, wrong repo | **REMOVED.** Do not install from npm. Use `forge install foundry-rs/forge-std`. |
| viem | npm | 2.58.15 published 2026-12-21 | 9,976,246/wk | github.com/wevm/viem | SUS (`too-new`) | Flagged. Pin `2.58.6` (older than 30 days). Planner adds `checkpoint:human-verify` before first install of any version. |
| typescript | npm | 7.1.2 published 2026-12-17 | 483,773,692/wk | github.com/microsoft/TypeScript | SUS (`too-new`) | Flagged. Pin `7.0.2`. Same checkpoint rule. |

**Packages removed due to [SLOP] verdict:** none
**Packages flagged as suspicious [SUS]:** `@kleros/kleros-v2-contracts` (low downloads), `viem` and `typescript` (too new, so pinned to older versions). The planner inserts a `checkpoint:human-verify` before each install.

Postinstall check (`npm view <pkg> scripts.postinstall`): gate reported `postinstall: null` for OZ, Kleros, and forge-std.

*Packages discovered via WebSearch or training data that have not been verified against an authoritative source are tagged `[ASSUMED]`.* None in this list; every package above was registry-checked.

## Architecture Patterns

### System Architecture Diagram

```
   Piyush (blockchain/)                          Varad (backend/)              Shreysh (frontend/)
  ┌──────────────────────────┐                ┌───────────────────────┐      ┌──────────────────┐
  │ src/interfaces/*.sol     │                │ POST /api/quote       │      │ wallet, pay flow │
  │  IPromptPayTreasury      │                │ signs Quote with      │      │                  │
  │  IProtectedBooking       │                │ QUOTE_SIGNER_KEY      │      │                  │
  │      │ (imports)         │                └──────────┬────────────┘      └────────┬─────────┘
  │      ▼                   │                           │ uses @ethcm/contracts      │ uses addresses/ABI
  │ forge build              │                           ▼                            ▼
  │      │ writes out/       │       ┌──────────────────────────────────────────────────────┐
  │      ▼                   │ copy  │ shared/contracts (@ethcm/contracts)                  │
  │ out/<File>.sol/<Name>.json├──────►│  abi/*.json  (copied, never hand-edited)             │
  │  (.abi key)              │ script│  addresses.json  (chainId, USDC, contracts, court)   │
  └──────────────────────────┘       │  src/eip712.ts  (domain factory + Quote types)       │
                                      └──────────────────────────────────────────────────────┘
  Kleros (npm, read-only into compiler):
   @kleros/kleros-v2-contracts ──► IArbitrableV2 (DisputeRequest, Ruling, rule)
                              ──► IArbitratorV2  (createDispute, arbitrationCost, currentRuling)
```

Trace of the primary flows: (1) `forge build` turns `src/interfaces/*.sol` into `out/` ABIs; the copy script moves them to `shared/contracts/abi/`. (2) The backend imports `@ethcm/contracts`, builds the EIP-712 domain from `addresses.json` (chainId, verifyingContract), signs a Quote, and returns it. (3) On chain, `PromptPayTreasury` (Phase 2) rebuilds the same digest with OZ `EIP712` and checks the signature.

### Recommended Project Structure
```
blockchain/
├── foundry.toml              # Phase 1: profile + remappings + rpc/etherscan env refs
├── remappings.txt            # Phase 1 (or remappings in foundry.toml)
├── package.json              # Phase 1: holds @kleros/kleros-v2-contracts only (NOT a pnpm workspace member)
├── .gitmodules               # Phase 1: forge-std, openzeppelin-contracts
├── lib/                      # git submodules (tracked gitlinks; not gitignored)
├── node_modules/             # npm, gitignored by root .gitignore
├── src/
│   └── interfaces/
│       ├── IPromptPayTreasury.sol   # SPEC 3.1 (structs, enum, events, functions)
│       └── IProtectedBooking.sol    # SPEC 3.2 (inherits IArbitrableV2)
├── test/                     # empty in Phase 1; Phase 2 adds tests
├── script/                   # empty in Phase 1; Phase 3 adds deploys
├── .env.example              # updated (see Environment variables below)
├── README.md                 # rewrite: remove "DisputablePromptPay" (stale)
└── CLAUDE.md                 # update Run/test + Decisions + Traps

shared/contracts/
├── package.json              # name @ethcm/contracts
├── tsconfig.json
├── addresses.json            # per network schema (below)
├── abi/                      # copied from blockchain/out by scripts/sync-abi.mjs
├── scripts/sync-abi.mjs      # reads blockchain/out/**, writes abi/*.json
└── src/
    ├── index.ts              # re-exports types, ABIs, addresses, eip712
    ├── eip712.ts             # domain factory, QUOTE_TYPES
    └── addresses.ts          # typed loader for addresses.json
```

### Pattern 1: Interfaces as the frozen surface, implementations later
**What:** Declare SPEC section 3 as `interface` files with `struct`, `enum`, `event` and `function` signatures. Phase 2 implements `PromptPayTreasury is IPromptPayTreasury, EIP712, ReentrancyGuard, Ownable, Pausable`.
**When to use:** Phase 1 only. It freezes the surface the backend and frontend code against, and makes the ABI available before the implementation exists.
**Example:** see "Code Examples" below (drafts compiled in the probe).

### Pattern 2: One EIP-712 definition, two consumers
**What:** The EIP-712 domain name/version and the `Quote` struct type string live in one place. The Solidity constant and the TypeScript constant must produce the same typehash.
**When to use:** Always for signed structs. The typehash `0xcc092a1547664a90f5273989d6a21aa12cbe24408608465dd8ec1cad8ac9da33` is the shared check (see Test Vectors).

### Anti-Patterns to Avoid
- **Hand-editing `shared/contracts/abi/*.json`:** The spec forbids it. Always regenerate with the sync script from `blockchain/out`.
- **Copying the Kleros event declaration from the docs:** The docs show a 5-argument form that the package does not have. Import the interface from the installed package and let `forge build` verify it (SPEC §3.2 says the same).
- **Putting `sync-abi` inside the `build` script:** `pnpm -r build` would fail on any machine without `forge`/`out/`. Keep the copy as a separate `sync:abi` script.
- **Adding `blockchain/` to `pnpm-workspace.yaml`:** Root workspace file is shared and changes only by separate PR (AGENTS.md §3). Keep `blockchain/package.json` standalone.

## Don't Hand-Roll

| Problem | Don't Build | Use Instead | Why |
|---------|-------------|-------------|-----|
| EIP-712 domain separator and struct hashing | Custom keccak of type strings | OZ `EIP712` (`_hashTypedDataV4`) in Phase 2; viem `hashTypedData` in TS | Domain/typehash ordering is easy to get wrong; OZ and viem already agree with the vector below. |
| ECDSA recovery | Manual `ecrecover` | OZ `ECDSA.recover` (`utils/cryptography/ECDSA.sol`) | Handles malleability (high-`s`) and zero-address returns. `[VERIFIED: @openzeppelin/contracts@5.6.1:utils/cryptography/ECDSA.sol exists]` |
| Safe ERC-20 transfers | `token.transfer` with bool check | OZ `SafeERC20` (`token/ERC20/utils/SafeERC20.sol`) | Handles non-standard USDC-like returns. `[VERIFIED: @openzeppelin/contracts@5.6.1:token/ERC20/utils/SafeERC20.sol:33,43,105 defines safeTransfer, safeTransferFrom, forceApprove]` |
| Reentrancy protection | Custom mutex | OZ `ReentrancyGuard` (`utils/ReentrancyGuard.sol`) | Standard. `[VERIFIED: @openzeppelin/contracts@5.6.1:utils/ReentrancyGuard.sol present]` |
| Kleros interfaces | Hand-written event/function copies | `@kleros/kleros-v2-contracts` import | Event signature has changed between doc and package; only the package is authoritative for the compiled ABI. |
| ABI copying | Manual copy-paste | `scripts/sync-abi.mjs` reading `out/**/*.json` `.abi` | Spec requires it; avoids drift. |

**Key insight:** The EIP-712 and token-transfer code in later phases is standard. The only custom surface in Phase 1 is the interface declarations, and those should be written exactly as the spec and the compiler agree.

## Runtime State Inventory

Not a rename, refactor, or migration phase. Greenfield. Section omitted.

## Common Pitfalls

### Pitfall 1: The `DisputeRequest` event and the `IArbitratorV2` mix-up
**What goes wrong:** Assuming `DisputeRequest` is declared on `IArbitratorV2`, or copying the 5-argument docs form.
**Why it happens:** The docs and the spec's interface note show a 5-arg event with `_externalDisputeID` and `_templateUri`. The published package declares the 3-arg form on `IArbitrableV2`.
**How to avoid:** Import `IArbitrableV2` and let `ProtectedBooking` inherit it. `IArbitratorV2` has no `DisputeRequest`.
**Warning signs:** `forge build` error `Wrong argument count for function call: 5 arguments given but expected 3.` `[VERIFIED: probe Neg.sol → Error (6160)]`

Facts (verified from the rc.2 tarball, read this session):
- `[VERIFIED: @kleros/kleros-v2-contracts@2.0.0-rc.2:arbitration/interfaces/IArbitrableV2.sol:21]` quote: `    event DisputeRequest(IArbitratorV2 indexed _arbitrator, uint256 indexed _arbitratorDisputeID, uint256 _templateId);`
- `[VERIFIED: @kleros/kleros-v2-contracts@2.0.0-rc.2:arbitration/interfaces/IArbitrableV2.sol:41]` quote: `    function rule(uint256 _disputeID, uint256 _ruling) external;`
- `[VERIFIED: @kleros/kleros-v2-contracts@2.0.0-rc.2:arbitration/interfaces/IArbitratorV2.sol:19,25]` quotes: `    event DisputeCreation(uint256 indexed _disputeID, IArbitrableV2 indexed _arbitrable);` and `    event Ruling(IArbitrableV2 indexed _arbitrable, uint256 indexed _disputeID, uint256 _ruling);`
- `[VERIFIED: @kleros/kleros-v2-contracts@2.0.0-rc.2:arbitration/interfaces/IArbitratorV2.sol:41-44]` quote: `    function createDispute(\n        uint256 _numberOfChoices,\n        bytes calldata _extraData\n    ) external payable returns (uint256 disputeID);`
- `[VERIFIED: @kleros/kleros-v2-contracts@2.0.0-rc.2:arbitration/interfaces/IArbitratorV2.sol:68]` quote: `    function arbitrationCost(bytes calldata _extraData) external view returns (uint256 cost);`
- `[VERIFIED: @kleros/kleros-v2-contracts@2.0.0-rc.2:arbitration/interfaces/IArbitratorV2.sol:82]` quote: `    function currentRuling(uint256 _disputeID) external view returns (uint256 ruling, bool tied, bool overridden);`
- Note: `IArbitratorV2` has **no** `rule` function and **no** `DisputeRequest` event. The `rule` callback lives on `IArbitrableV2`. The spec's "IArbitratorV2 methods needed: createDispute, arbitrationCost, rule, DisputeRequest, Ruling" is therefore correct only if `rule`/`DisputeRequest` are read from `IArbitrableV2`.

### Pitfall 2: `extraData` encoding (decision needed; spec change)
**What goes wrong:** The spec encodes `extraData = abi.encode(uint256(courtID), uint256(minJurors))` (64 bytes), but `KlerosCore` reads **three** words: court, minJurors, and dispute kit ID.
**Why it happens:** The arbitrator's own doc comment says `_extraData` carries "the ID of the dispute's court (first 32 bytes), the minimum number of jurors required (next 32 bytes) and the ID of the specific dispute kit (last 32 bytes)."
**How to avoid:** Either (a) keep the 2-word form and accept an unset third word, or (b) use the 3-word form `abi.encode(uint256(courtId), uint256(minJurors), uint256(1))`. Option (b) is the safe choice, and dispute kit `1` is the classic default. Changing it changes SPEC §3.2, which needs all three people to agree.
- `[VERIFIED: @kleros/kleros-v2-contracts@2.0.0-rc.2:arbitration/KlerosCore.sol:1461-1486]` The function `_extraDataToCourtIDMinJurorsDisputeKit` does: `if (_extraData.length >= 64) { assembly { courtID := mload(add(_extraData, 0x20)) minJurors := mload(add(_extraData, 0x40)) disputeKitID := mload(add(_extraData, 0x60)) }`. For a 64-byte payload, the third `mload` reads past the end of the bytes. Its value is not defined by the spec.
- `[VERIFIED: @kleros/kleros-v2-contracts@2.0.0-rc.2:libraries/Constants.sol:9-14]` quote: `uint96 constant FORKING_COURT = 0; // Index of the forking court.` / `uint96 constant GENERAL_COURT = 1; // Index of the default (general) court.` / `uint256 constant NULL_DISPUTE_KIT = 0; ...` / `uint256 constant DISPUTE_KIT_CLASSIC = 1; // Index of the default DK. 0 index is skipped.`
- `[VERIFIED: ... Constants.sol:21]` quote: `uint256 constant DEFAULT_NB_OF_JURORS = 3; // The default number of jurors in a dispute.`
- Also `[VERIFIED: KlerosCore.sol:1133-1136]`: `arbitrationCost` = `courts[courtID].feeForJuror * minJurors` after the same decode.
- Consequence: a 2-word encoding reads the classic kit only by luck (if the unread word is `0` or out of range, the code defaults to `DISPUTE_KIT_CLASSIC`). That is a fallback, not a guarantee. Treat it as an open risk, not a defect. `[ASSUMED]` that the unread memory word is arbitrary in practice.

### Pitfall 3: Two OpenZeppelin copies break type identity
**What goes wrong:** OZ from a submodule (`lib/openzeppelin-contracts`) and OZ pulled by npm (`node_modules/@openzeppelin`) both compile. `IERC20` from one path is a different type from `IERC20` from the other, so `SafeERC20.safeTransfer` calls fail when passed a Kleros-typed token.
**How to avoid:** Set exactly one `@openzeppelin/contracts/` remapping. The npm copy of OZ is only a transitive dependency of Kleros; remap OZ to one location.
**Remapping choice (pick one, record in `CLAUDE.md`):**
- Option A (recommended, matches `blockchain/README.md` "git submodules"): `@openzeppelin/contracts/=lib/openzeppelin-contracts/contracts/` and let the npm copy of OZ be unused.
- Option B: remap OZ to `node_modules/@openzeppelin/contracts/`, skip the OZ submodule.
- Do not mix.

### Pitfall 4: OZ EIP712 requires solc ≥ 0.8.24
**What goes wrong:** An older `solc_version` (e.g., 0.8.20, which OZ 5.x also accepts for other files) fails on `EIP712.sol`.
**How to avoid:** `solc_version = "0.8.28"`. `[VERIFIED: @openzeppelin/contracts@5.6.1:utils/cryptography/EIP712.sol:4]` `pragma solidity ^0.8.24;`. Also `[VERIFIED: @openzeppelin/contracts@5.6.1:token/ERC20/utils/SafeERC20.sol:4]` `pragma solidity ^0.8.20;`.
**Note:** The system `solc` at `/Library/Frameworks/Python.framework/Versions/3.12/bin/solc` reports `0.9.0+commit.e1c1dafd.Darwin.appleclang`. Forge does not use it unless `solc` is set. Do not set it in `foundry.toml`. `[VERIFIED: solc --version output]`

### Pitfall 5: `forge-std` from npm
**What goes wrong:** `npm install forge-std` pulls a package whose source repo is not `foundry-rs`. `[VERIFIED: npm view forge-std@1.1.2 repository.url]`
**How to avoid:** `forge install foundry-rs/forge-std@v1.18.0`. Tag exists `[VERIFIED: git ls-remote --tags foundry-rs/forge-std → v1.18.0]`.

### Pitfall 6: pnpm command fails through corepack
**What goes wrong:** `pnpm --version` fails. Corepack tries to download pnpm `12.31.0`, but root `package.json` pins `pnpm@12.8.1`.
**Verbatim error:** `! Corepack is about to download https://registry.npmjs.org/pnpm/-/pnpm-12.31.0.tgz` then `Error: Cannot find module '/Users/piyushutkar/.cache/node/corepack/v1/pnpm/12.31.0/bin/pnpm.cjs'` `[VERIFIED: pnpm --version run this session]`.
**How to avoid:** Before using `pnpm` in the done check, run `corepack enable` with the root `packageManager` pin, or install pnpm `12.8.1` explicitly. Until then, verify with `npm`/`node` directly and say so.

### Pitfall 7: Node version
**What goes wrong:** Local `node` is `v26.7.0`. `.nvmrc` is `24`. Root `package.json` engines `>=24`.
**How to avoid:** Use Node 24 for the shared package build. `[VERIFIED: cat .nvmrc → 24]`, `[VERIFIED: node --version → v26.7.0]`.

### Pitfall 8: Secrets and `.env`
**What goes wrong:** Real keys land in `blockchain/.env` and are committed.
**How to avoid:** Root `.gitignore` covers `.env` and `.env.*` but keeps `.env.example`. `[VERIFIED: git check-ignore -v blockchain/.env → .gitignore:22:.env]`. Commit only `.env.example` with empty values. Never paste keys into RESEARCH.md, `CLAUDE.md`, or `handover.md`.
**Env variables needed (current `.env.example` lacks some):** `OPTIMISM_SEPOLIA_RPC_URL` (Phase 3 testnet first), `ARBITRUM_ONE_RPC_URL` (Phase 5), `OPERATOR_KEY` (Phase 3). Current file has only `DEPLOYER_KEY`, `OPTIMISM_RPC_URL`, `ARBITRUM_SEPOLIA_RPC_URL`, `ETHERSCAN_API_KEY`. `[VERIFIED: blockchain/.env.example read this session]`

### Pitfall 9: Stale `blockchain/README.md`
**What goes wrong:** It names `DisputablePromptPay` and points at "sections 4 and 7". The spec's contract is `ProtectedBooking`, and the spec's ops sections are 3 and 4.1.
**How to avoid:** Rewrite it in Phase 1 (Piyush owns it). `[VERIFIED: blockchain/README.md read this session]`

### Pitfall 10: `.gitignore` and submodules
**What goes wrong:** `lib/` is not ignored, which is correct for submodules. `blockchain/out/` and `blockchain/cache/` are ignored, which is correct. Do not add `lib/` to `.gitignore`. `[VERIFIED: root .gitignore read this session]` (`blockchain/cache/`, `blockchain/out/` present; no `lib` entry.)

### Pitfall 11: `forge build` with unset env vars
**What goes wrong:** A `[rpc_endpoints]` entry like `optimism = "${OPTIMISM_RPC_URL}"` could break `forge build` when the variable is unset.
**Verified:** `forge build --force` with all three env vars unset still reports `Compiler run successful!` `[VERIFIED: probe with env -u OPTIMISM_RPC_URL -u ARBITRUM_SEPOLIA_RPC_URL -u ETHERSCAN_API_KEY]`. Resolution happens only in scripts/tests that use RPC.

### Pitfall 12: Lint notes count as noise
**What goes wrong:** `forge build` exits 0 but prints `note[unused-import]` lints. In the probe these were for unused imports.
**How to avoid:** Import only what is used. Notes do not fail the build, but "clean" should mean no notes.

## Code Examples

Drafts below compiled with `forge build` in the scratch probe on Solc 0.8.28 against OZ 5.6.1 and `@kleros/kleros-v2-contracts@2.0.0-rc.2`. `[VERIFIED: forge build → "Compiler run successful!"]` ABI emitted: `IProtectedBooking` = functions `accept, cancel, dispute, offer, release, rule`; events `DisputeRequest, Ruled, Ruling`. `IPromptPayTreasury` = functions `markProcessing, orders, payPromptPay, recordSettlement, refund`; events `PaymentReceived, ProcessingStarted, Refunded, Settled`. `[VERIFIED: out/*.json .abi read]`

### `src/interfaces/IPromptPayTreasury.sol` (SPEC §3.1)
```solidity
// Source: docs/SPEC.md §3.1 lines 80-112 (quoted verbatim in field names and types)
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IPromptPayTreasury {
    enum Status { None, Paid, Processing, Settled, Refunded }

    struct Quote {
        bytes32 orderId;
        address payer;
        bytes32 qrCommitment;
        uint256 thbSatang;
        uint256 tokenAmount;
        uint256 expiry;
    }

    struct Permit {
        uint256 deadline;
        uint8 v;
        bytes32 r;
        bytes32 s;
    }

    event PaymentReceived(bytes32 indexed orderId, address indexed payer, bytes32 qrCommitment,
                          uint256 thbSatang, uint256 tokenAmount, uint256 refundableAt);
    event ProcessingStarted(bytes32 indexed orderId, uint256 processingAt);
    event Settled(bytes32 indexed orderId, address indexed treasury, uint256 tokenAmount, bytes32 transRefHash);
    event Refunded(bytes32 indexed orderId, address indexed payer, uint256 tokenAmount, address caller);

    function orders(bytes32 orderId) external view returns
        (address payer, uint256 tokenAmount, uint64 refundableAt, uint64 processingAt, Status status);
    function payPromptPay(Quote calldata q, bytes calldata sig, Permit calldata p) external;
    function markProcessing(bytes32 orderId) external;
    function recordSettlement(bytes32 orderId, bytes32 transRefHash) external;
    function refund(bytes32 orderId) external;
}
```
Verbatim SPEC quotes backing this: `enum Status { None, Paid, Processing, Settled, Refunded }` (SPEC.md:80), `bytes32 orderId; // server-generated, unique` (SPEC.md:83), `uint256 thbSatang; // quote amount, THB × 100` (SPEC.md:85), `uint256 tokenAmount; // USDC 6-dec units, <= 5e6` (SPEC.md:86), `uint256 expiry; // unix seconds, <= 2 minutes after signing` (SPEC.md:88), `uint256 deadline;       // 0 = no permit, use existing allowance` (SPEC.md:92), `function orders(bytes32 orderId) external view returns` / `(address payer, uint256 tokenAmount, uint64 refundableAt, uint64 processingAt, Status status);` (SPEC.md:105-106).

### `src/interfaces/IProtectedBooking.sol` (SPEC §3.2)
```solidity
// Source: docs/SPEC.md §3.2 lines 131-139 and §3.2 bullet "rule"
// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import {IArbitrableV2} from "@kleros/kleros-v2-contracts/arbitration/interfaces/IArbitrableV2.sol";

interface IProtectedBooking is IArbitrableV2 {
    enum Status { None, Offered, Accepted, Released, Disputed, Ruled, Refunded }

    event Ruled(bytes32 indexed bookingId, uint256 ruling, uint256 sellerPaid, uint256 payerPaid);

    function offer(bytes32 bookingId, address seller, uint256 amount, uint64 serviceTime,
                   uint64 acceptDeadline, uint64 complaintWindow, bytes32 termsHash) external;
    function accept(bytes32 bookingId) external;
    function release(bytes32 bookingId) external;
    function dispute(bytes32 bookingId, string calldata evidenceUri) external payable;
    function cancel(bytes32 bookingId) external;
}
```
Verbatim SPEC quotes: `enum Status { None, Offered, Accepted, Released, Disputed, Ruled, Refunded }` (SPEC.md:131); `function offer(bytes32 bookingId, address seller, uint256 amount, uint64 serviceTime,` / `uint64 acceptDeadline, uint64 complaintWindow, bytes32 termsHash) external` (SPEC.md:133-134); `function accept(bytes32 bookingId) external // seller` (SPEC.md:135); `function dispute(bytes32 bookingId, string calldata evidenceUri) external payable // payer only` (SPEC.md:137); `function cancel(bytes32 bookingId) external // payer, after acceptDeadline, if Offered` (SPEC.md:139).

`rule(uint256 disputeID, uint256 ruling)` is inherited from `IArbitrableV2` (`IArbitrableV2.sol:41`, quoted above); SPEC.md:138 says `function rule(uint256 disputeID, uint256 ruling) external // arbitrator only`, which matches.

**Design gaps (not frozen by SPEC):** The `Ruled` event field types are not specified in SPEC; the types above are `[ASSUMED]`. The spec lists only `Ruled`, `PaymentReceived`, `ProcessingStarted`, `Settled`, and `Refunded` events. The spec emits no events for `offer`/`accept`/`release`/`cancel`. Adding them changes section 3, so do not add them without the team agreeing.

### `shared/contracts` EIP-712 typed data (TypeScript)
```ts
// shared/contracts/src/eip712.ts
// Source: docs/SPEC.md §3.1 lines 96-97 (quoted: "// EIP-712 domain: name "PromptPayTreasury", version "1", chainId, verifyingContract"
//   and "// Type: Quote(bytes32 orderId,address payer,bytes32 qrCommitment,uint256 thbSatang,uint256 tokenAmount,uint256 expiry)")
export const PROMPTPAY_DOMAIN_NAME = "PromptPayTreasury" as const;
export const PROMPTPAY_DOMAIN_VERSION = "1" as const;

export const quoteTypes = {
  Quote: [
    { name: "orderId", type: "bytes32" },
    { name: "payer", type: "address" },
    { name: "qrCommitment", type: "bytes32" },
    { name: "thbSatang", type: "uint256" },
    { name: "tokenAmount", type: "uint256" },
    { name: "expiry", type: "uint256" },
  ],
} as const;

export function promptPayDomain(chainId: number, verifyingContract: `0x${string}`) {
  return { name: PROMPTPAY_DOMAIN_NAME, version: PROMPTPAY_DOMAIN_VERSION, chainId, verifyingContract } as const;
}
```
Validated: the same domain and Quote type produce the digest in the Test Vectors section with viem's `hashTypedData` (`2.58.15`), matching `cast`.

### Solidity typehash constant (Phase 2 reference; value verified now)
```solidity
// Quote typehash must equal the value below (computed with `cast keccak` this session).
bytes32 constant QUOTE_TYPEHASH = keccak256(
    "Quote(bytes32 orderId,address payer,bytes32 qrCommitment,uint256 thbSatang,uint256 tokenAmount,uint256 expiry)"
);
// 0xcc092a1547664a90f5273989d6a21aa12cbe24408608465dd8ec1cad8ac9da33
```
`[VERIFIED: cast keccak 'Quote(bytes32 orderId,address payer,bytes32 qrCommitment,uint256 thbSatang,uint256 tokenAmount,uint256 expiry)' → 0xcc092a1547664a90f5273989d6a21aa12cbe24408608465dd8ec1cad8ac9da33]`

## Test Vectors (EIP-712, for `shared/contracts` and Phase 2)

Domain: `{ name: "PromptPayTreasury", version: "1", chainId: 10, verifyingContract: 0x2222222222222222222222222222222222222222 }`. The verifying contract is a **placeholder** for the test, not a deployment.
Message: `orderId = keccak256("order-0001")` = `0x7dfd8274209068e4ed212cd6fa902f6f1274f4cc56d9bbb1d5b0c6a2c9aad7ba`; `payer = 0x1111111111111111111111111111111111111111`; `qrCommitment = keccak256("salt-1234" + "qr-payload")` = `0x3cb0616c711623a1d68e1f9586771ba17ba4fed4d9f29f03eea1831c122fc949`; `thbSatang = 12345`; `tokenAmount = 5000000`; `expiry = 1800000000`.

| Value | Result | Computed by |
|-------|--------|-------------|
| structHash | `0x1af4589f5810276fb77799416fed6e7d32d63958c9035b532f0aae5d1939c2bd` | viem 2.58.15 and `cast` (match) |
| domainSeparator | `0x165d0d6e4939ae31cc12d218af54fdca5e5de1e65864f57e0705953db788b0fb` | viem 2.58.15 and `cast` (match) |
| **digest (EIP-712)** | **`0x5d62c5f538201ad19846ff1d212f70ca8ef9fa1a87e8675070a29d48350955e6`** | viem 2.58.15 and `cast` (match) |

`[VERIFIED: viem hashTypedData/hashStruct/hashDomain run this session; cast keccak/abi-encode run this session; both produced the same digest]`

Status: the Solidity side (OZ `EIP712._hashTypedDataV4`) is **not yet tested against this vector**. Phase 2 must add a `forge` test that deploys with the same `verifyingContract` and asserts the same digest. Until then the on-chain match is `[ASSUMED]`.

Test-only caveat: the `verifyingContract` placeholder `0x2222...2222` must not appear in `addresses.json`.

## addresses.json schema (spec §3, verified values)

Spec requirement: "per network: chain id, contract addresses, token address, court id. Keep a replaced address under `previous`." `[SPEC §3]`

Proposed schema (Phase 1 writes it with `null` for undeployed contracts):
```json
{
  "optimism": {
    "chainId": 10,
    "usdc": "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85",
    "contracts": {
      "PromptPayTreasury": { "address": null, "previous": [] }
    }
  },
  "optimismSepolia": {
    "chainId": 11155420,
    "usdc": "0x5fd84259d66Cd46123540766Be93DFE6D43130D7",
    "contracts": {
      "PromptPayTreasury": { "address": null, "previous": [] }
    }
  },
  "arbitrumOne": {
    "chainId": 42161,
    "usdc": "0xaf88d065e77c8cC2239327C5EDb3A432268e5831",
    "kleros": {
      "klerosCore": "0x991d2df165670b9cac3B022f4B68D65b664222ea",
      "disputeTemplateRegistry": "0x0cFBaCA5C72e7Ca5fFABE768E135654fB3F2a5A2",
      "courtId": 34,
      "minJurors": 3
    },
    "contracts": {
      "ProtectedBooking": { "address": null, "previous": [] }
    }
  },
  "arbitrumSepolia": {
    "chainId": 421614,
    "usdc": "0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d",
    "kleros": {
      "klerosCore": "0xE8442307d36e9bf6aB27F1A009F95CE8E11C3479",
      "disputeTemplateRegistry": "0xe763d31Cb096B4bc7294012B78FC7F148324ebcb",
      "courtId": 8,
      "minJurors": 3
    },
    "contracts": {
      "ProtectedBooking": { "address": null, "previous": [] }
    }
  }
}
```

Evidence for each value:
- Optimism chain ID `10`: `[VERIFIED: cast chain-id --rpc-url https://mainnet.optimism.io → 10]`
- Optimism Sepolia chain ID `11155420`: `[VERIFIED: cast chain-id --rpc-url https://sepolia.optimism.io → 11155420]`
- Arbitrum Sepolia chain ID `421614`: `[VERIFIED: cast chain-id --rpc-url https://sepolia-rollup.arbitrum.io/rpc → 421614]`
- Arbitrum One chain ID `42161`: `[SPEC §2]` (RPC not re-checked this session; add a `cast chain-id` check before Phase 5).
- OP Mainnet USDC `0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85`: `[CITED: https://developers.circle.com/stablecoins/usdc-contract-addresses → OP Mainnet row]`
- Arbitrum mainnet USDC `0xaf88d065e77c8cC2239327C5EDb3A432268e5831`: `[CITED: Circle, Mainnet table, "Arbitrum"]`
- OP Sepolia USDC `0x5fd84259d66Cd46123540766Be93DFE6D43130D7`: `[CITED: Circle, Testnet table, "OP Sepolia"]`
- Arbitrum Sepolia USDC `0x75faf114eafb1BDbe2F0316DF893fd58CE46AA4d`: `[CITED: Circle, Testnet table, "Arbitrum Sepolia"]`
- KlerosCore Arbitrum One `0x991d2df165670b9cac3B022f4B68D65b664222ea`: `[VERIFIED: @kleros/kleros-v2-contracts@2.0.0-rc.2:esm/deployments/arbitrum.js:14033 → address: "0x991d2df165670b9cac3B022f4B68D65b664222ea"]`
- KlerosCore Arbitrum Sepolia `0xE8442307d36e9bf6aB27F1A009F95CE8E11C3479`: `[VERIFIED: ...esm/deployments/arbitrumSepolia.js:13695 → address: "0xE8442307d36e9bf6aB27F1A009F95CE8E11C3479"]`
- DisputeTemplateRegistry Arbitrum One `0x0cFBaCA5C72e7Ca5fFABE768E135654fB3F2a5A2`: `[VERIFIED: ...esm/deployments/arbitrum.js:13099 → DisputeTemplateRegistry: { address: "0x0cFBaCA5C72e7Ca5fFABE768E135654fB3F2a5A2"` (the block is named `DisputeTemplateRegistry` at lines 13098-13099)]`
- DisputeTemplateRegistry Arbitrum Sepolia `0xe763d31Cb096B4bc7294012B78FC7F148324ebcb`: `[VERIFIED: ...esm/deployments/arbitrumSepolia.js:12720-12721 → DisputeTemplateRegistry: { address: "0xe763d31Cb096B4bc7294012B78FC7F148324ebcb",]`
- All eight addresses pass strict EIP-55 checksum validation: `[VERIFIED: viem isAddress(strict) → checksum-ok for all 8]`
- Court 34 on Arbitrum One and court 8 on Sepolia: `[SPEC §2]` (court IDs are not re-read from chain this session).
- `minJurors = 3`: `[VERIFIED: Constants.sol:21 DEFAULT_NB_OF_JURORS = 3]` and `[SPEC §3.2]` "3 jurors".

Not verified: the court `feeForJuror` (0.00027 ETH) and court 34's existence and parent. Both are `[SPEC §2]` only. Phase 5 must check them on-chain.

## `foundry.toml` (draft)

```toml
[profile.default]
src = "src"
out = "out"
libs = ["lib"]
test = "test"
script = "script"
solc_version = "0.8.28"
evm_version = "cancun"
optimizer = true
optimizer_runs = 200

[rpc_endpoints]
optimism = "${OPTIMISM_RPC_URL}"
optimism_sepolia = "${OPTIMISM_SEPOLIA_RPC_URL}"
arbitrum_one = "${ARBITRUM_ONE_RPC_URL}"
arbitrum_sepolia = "${ARBITRUM_SEPOLIA_RPC_URL}"

[etherscan]
optimism = { key = "${ETHERSCAN_API_KEY}", chain = 10 }
optimism_sepolia = { key = "${ETHERSCAN_API_KEY}", chain = 11155420 }
arbitrum_one = { key = "${ETHERSCAN_API_KEY}", chain = 42161 }
arbitrum_sepolia = { key = "${ETHERSCAN_API_KEY}", chain = 421614 }
```

`remappings.txt` (Option A, recommended):
```
@openzeppelin/contracts/=lib/openzeppelin-contracts/contracts/
@kleros/kleros-v2-contracts/=node_modules/@kleros/kleros-v2-contracts/
forge-std/=lib/forge-std/src/
```

Evidence for these settings:
- `solc_version = "0.8.28"` and `optimizer = true`, `optimizer_runs = 200`: the probe `foundry.toml` compiled successfully `[VERIFIED: probe build]`.
- `evm_version = "cancun"`: `[ASSUMED]` that both Optimism and Arbitrum accept Cancun opcodes. Verify with a testnet deploy in Phase 3 before mainnet. OZ 5.6.1 itself needs `PUSH0` (Shanghai) or later, so `shanghai` is the floor `[ASSUMED]`.
- Remapping `@kleros/kleros-v2-contracts/=node_modules/@kleros/kleros-v2-contracts/`: `[VERIFIED: probe remappings.txt → forge build compiled the Kleros interfaces via this path]`
- Remapping `@openzeppelin/contracts/=node_modules/@openzeppelin/contracts/`: `[VERIFIED: probe compiled with this remapping]`. **The Option A path `lib/openzeppelin-contracts/contracts/` is not yet compiled.** Phase 1 must confirm it.
- `[rpc_endpoints]` and `[etherscan]` with unset env: `[VERIFIED: forge build passed with those vars unset]`. The `[etherscan]` chain-ID format matches the Foundry form in the probe, which parsed without error.

## `.gitmodules` / npm split (blockchain)

- `forge install` writes `.gitmodules` and `lib/` submodule gitlinks. Commit them.
- `blockchain/package.json` holds Kleros only. It is **not** in `pnpm-workspace.yaml` (the root lists `frontend, backend, shared/*, agent`). `[VERIFIED: pnpm-workspace.yaml read this session]` So root `pnpm install` will not touch it. Do not add it.

## Validation Architecture

> `workflow.nyquist_validation` is absent in `.planning/config.json`. Per the workflow, it is enabled. Section included.

### Test Framework
| Property | Value |
|----------|-------|
| Framework (Solidity) | Foundry `forge` 1.5.1-stable (`forge test` available once tests exist; Phase 1 has none) |
| Framework (TS) | `node:test` (built-in) for `shared/contracts`; viem 2.58.6 for the digest check |
| Config file | `blockchain/foundry.toml` (Wave 0); `shared/contracts/package.json` (Wave 0) |
| Quick run command | `cd blockchain && forge build` |
| Full suite command | `cd blockchain && forge build --force && cd ../shared/contracts && npm run build && node --test` |

### Phase Requirements → Test Map
| Req | Behavior | Test Type | Automated Command | File Exists? |
|-----|----------|-----------|-------------------|--------------|
| P1-SC1 | `forge build` clean | build | `cd blockchain && forge build --force` (expect exit 0, no `Error`) | ❌ Wave 0 (no `src/` yet) |
| P1-SC2 | Interfaces compile and emit ABI | build + artifact check | `node -e 'require("./blockchain/out/IPromptPayTreasury.sol/IPromptPayTreasury.json").abi'` | ❌ Wave 0 |
| P1-SC3 | `DisputeRequest` is 3-arg | compile negative | a probe contract emitting the 5-arg form must fail (Error 6160) — keep as a comment-free grep check: `grep -n "event DisputeRequest" blockchain/lib/... ` or a `forge build` of the real interface | ❌ Wave 0 |
| P1-SC4 | `addresses.json` valid, checksummed | unit | `node --test shared/contracts/test/addresses.test.mjs` (viem `isAddress(strict)` over every address) | ❌ Wave 0 |
| P1-SC5 | EIP-712 digest matches vector | unit | `node --test shared/contracts/test/eip712.test.mjs` (expects `0x5d62c5f5…955e6`) | ❌ Wave 0 |
| P1-SC6 | ABI sync copies from `out/` | script | `node shared/contracts/scripts/sync-abi.mjs` then `ls shared/contracts/abi` | ❌ Wave 0 |
| P1-SC7 | `shared/contracts` builds with `tsc` | build | `cd shared/contracts && npm run build` (or `pnpm --filter @ethcm/contracts build`) | ❌ Wave 0 |
| P1-SC8 | No secrets committed | static | `git ls-files blockchain shared/contracts | grep -E '\.env$|\.key$|\.pem$'` returns nothing | ✅ (command works now) |

### Sampling Rate
- **Per task commit:** `cd blockchain && forge build`
- **Per wave merge:** `forge build --force` and `shared/contracts` build + `node --test`
- **Phase gate:** `forge build` clean and `shared/contracts` tests green before `/gsd-verify-work`. The spec's "Done means" is `forge build` clean (SPEC §4.1).

### Wave 0 Gaps
- [ ] `blockchain/foundry.toml`, `remappings.txt`, `.gitmodules`, `lib/forge-std`, `lib/openzeppelin-contracts`, `blockchain/package.json` (Kleros)
- [ ] `blockchain/src/interfaces/IPromptPayTreasury.sol`, `IProtectedBooking.sol`
- [ ] `shared/contracts/package.json`, `tsconfig.json`, `addresses.json`, `scripts/sync-abi.mjs`, `src/index.ts`, `src/eip712.ts`, `src/addresses.ts`
- [ ] `shared/contracts/test/eip712.test.mjs` and `addresses.test.mjs` (vector and checksum)
- [ ] Framework install: forge-std and OZ submodules; viem and typescript via `pnpm add -D` (after the checkpoint)

## Security Domain

> `security_enforcement` is absent from config, so it is enabled.

### Applicable ASVS Categories

| ASVS Category | Applies | Standard Control |
|---------------|---------|-----------------|
| V2 Authentication | no (Phase 1) | — |
| V3 Session Management | no | — |
| V4 Access Control | yes (Phase 2 onward) | OZ `Ownable` (`access/Ownable.sol` present) for owner setters; operator role via explicit `onlyOperator` |
| V5 Input Validation | yes (Phase 2 onward) | Explicit checks from SPEC §3.1 (`tokenAmount <= 5e6`, `expiry`, `thbSatang > 0`); `string calldata evidenceUri` bounds on `dispute` |
| V6 Cryptography | yes | OZ `EIP712`, `ECDSA`; never hand-roll `ecrecover` |

### Known Threat Patterns for this stack

| Pattern | STRIDE | Standard Mitigation |
|---------|--------|---------------------|
| Signature replay across chains | Spoofing/Tampering | Include `chainId` in the EIP-712 domain (`promptPayDomain(chainId, ...)`) |
| Quote signed for another contract | Tampering | Include `verifyingContract` in the domain |
| Reused `orderId` | Tampering | `status == None` check (SPEC §3.1) |
| Leaked deployer or operator key in repo | Information disclosure | `.env` ignored; only `.env.example` committed; keys never pasted into docs |
| Wrong ABI shipped to backend | Tampering | ABI copy script from `out/` only (never hand edits) |
| Wrong Kleros event signature | Repudiation (missed dispute) | Import from the installed package; `forge build` rejects the 5-arg form |

## Environment Availability

| Dependency | Required By | Available | Version | Fallback |
|------------|------------|-----------|---------|----------|
| Foundry `forge` | build | ✓ | 1.5.1-stable | — |
| `cast` | chain-ID and keccak checks | ✓ | present | — |
| Solc 0.8.28 | compile | ✓ (downloaded by forge in probe) | 0.8.28 | forge auto-installs |
| git | submodules | ✓ | present | — |
| npm | Kleros package | ✓ | present | — |
| pnpm | shared workspace build | ✗ (corepack fails: see Pitfall 6) | root pins 12.8.1 | `npm` for ad-hoc checks; fix corepack before the done check |
| Node | TS build | ✓ | v26.7.0 (repo pins 24) | use Node 24 per `.nvmrc` |
| Network to github/npm/RPC | install and chain checks | ✓ | verified this session | — |

**Missing dependencies with no fallback:** none. pnpm must be fixed before `pnpm -r build` (the root done check) can run.

**Missing dependencies with fallback:** pnpm (use npm for now, record it).

## Open Questions

1. **`extraData` 2-word vs 3-word encoding**
   - What we know: SPEC encodes 2 words; `KlerosCore` reads 3 (`KlerosCore.sol:1461-1486`); dispute kit classic is `1` (`Constants.sol:14`).
   - What's unclear: whether the unread third word is harmless in practice.
   - Recommendation: Propose the 3-word encoding `abi.encode(uint256(courtId), uint256(minJurors), uint256(1))` to Varad and Piyush and record the decision in SPEC §3.2. This is a section 3 change, so all three must agree before Phase 4.

2. **OZ remapping: submodule vs npm copy**
   - What we know: Both work; mixing them breaks types.
   - What's unclear: The Option A path `lib/openzeppelin-contracts/contracts/` has not been compiled in this session (only the npm path was).
   - Recommendation: Pick Option A, compile once, and record the choice in `blockchain/CLAUDE.md`.

3. **`ProtectedBooking` event set**
   - What we know: SPEC lists `Ruled` and relies on the inherited `DisputeRequest`.
   - What's unclear: whether transitions (`offer`, `accept`, `release`, `cancel`) need events for the backend poller.
   - Recommendation: Ask Varad. If yes, it's a section 3 change.

4. **Kleros rc tag**
   - What we know: `latest` is `2.0.0-rc.2`; SUS on downloads.
   - What's unclear: whether a non-rc release will appear before Phase 4.
   - Recommendation: Keep rc.2 (its interfaces compiled), add the checkpoint, and check `npm view @kleros/kleros-v2-contracts dist-tags` again at Phase 4.

5. **Arbitrum One checks**
   - What we know: chain 42161 and court 34 come from SPEC §2.
   - What's unclear: court 34's existence and fee via RPC.
   - Recommendation: Check with `cast call` before Phase 5. Not needed for Phase 1.

## Assumptions Log

| # | Claim | Section | Risk if Wrong |
|---|-------|---------|---------------|
| A1 | `evm_version = "cancun"` is supported on Optimism and Arbitrum | foundry.toml | Deploy fails on testnet in Phase 3; fallback to `shanghai` |
| A2 | Unread third `extraData` word is harmless in practice | Pitfall 2 | Wrong dispute kit selected on a real dispute; use 3-word encoding |
| A3 | `Ruled` event field types `(bytes32 indexed, uint256, uint256, uint256)` | IProtectedBooking draft | Event signature change needs a re-deploy in Phase 4; agree with team |
| A4 | Foundry writes interface ABIs to `out/<File>.sol/<Name>.json` with `.abi` | sync script | Copy script reads wrong path; probe confirms this form for interfaces `[VERIFIED]`, but the script must still be tested |
| A5 | Arbitrum One chain ID 42161 | addresses.json | Wrong network mapping; re-check with `cast chain-id` before Phase 5 |
| A6 | Court 34 exists on Arbitrum One with `feeForJuror` 0.00027 ETH | Phase 5 | Dispute fee mis-quoted; check on-chain |
| A7 | `shared/contracts` is built with `tsc` to `dist/` and `pnpm -r build` picks it up via `shared/*` | shared structure | Build script wiring; test once pnpm is fixed |
| A8 | Typehash ordering in `EIP712Domain` (`name, version, chainId, verifyingContract`) matches OZ `EIP712` | Test Vectors | On-chain digest mismatch; caught in Phase 2 |
| A9 | `viem` 2.58.6 and `typescript` 7.0.2 are acceptable (age gate) | Standard Stack | Tooling churn; planner can choose another older version |

**If this table is empty:** not applicable. Items A1-A9 need confirmation before they become locked decisions. A2 and A3 need the team, A1 and A6 need testnet or RPC evidence.

## Sources

### Primary (HIGH confidence)
- `@kleros/kleros-v2-contracts@2.0.0-rc.2` tarball (npm pack, read this session): `arbitration/interfaces/IArbitrableV2.sol`, `arbitration/interfaces/IArbitratorV2.sol`, `arbitration/interfaces/IDisputeTemplateRegistry.sol`, `arbitration/KlerosCore.sol`, `libraries/Constants.sol`, `esm/deployments/arbitrum.js`, `esm/deployments/arbitrumSepolia.js`
- `@openzeppelin/contracts@5.6.1` tarball (npm pack, read this session): `utils/cryptography/EIP712.sol`, `token/ERC20/utils/SafeERC20.sol`, `utils/ReentrancyGuard.sol`, `utils/cryptography/ECDSA.sol`, `utils/Pausable.sol`, `access/Ownable.sol`, `token/ERC20/extensions/IERC20Permit.sol`
- `docs/SPEC.md` (read this session, full file)
- Scratch Foundry probe compile results (Solc 0.8.28): IPromptPayTreasury, IProtectedBooking, negative 5-arg probe
- `cast` RPC chain IDs (10, 11155420, 421614) and `cast keccak` typehash outputs

### Secondary (MEDIUM confidence)
- `https://developers.circle.com/stablecoins/usdc-contract-addresses` (fetched this session): Optimism, Arbitrum, OP Sepolia, Arbitrum Sepolia USDC addresses

### Tertiary (LOW confidence)
- SPEC §2 court facts (court 34 fee, 275-dispute speed, WORPT fee) — `[SPEC §2]`, not checked here; out of Phase 1 scope.

## Metadata

**Confidence breakdown:**
- Standard stack: HIGH — versions and repos verified with npm, git ls-remote, and a real compile.
- Architecture: MEDIUM — structure is a proposal; the shared package build is not yet tested.
- Pitfalls: HIGH for Kleros event, OZ pragma, forge-std repo, pnpm/corepack, secrets; MEDIUM for `extraData` (behavior of the unread word is `[ASSUMED]`).

**Research date:** 2026-12-26
**Valid until:** 2027-01-02 (7 days, fast-moving: rc tags and too-new package versions shift)

## RESEARCH COMPLETE

Confirmed scope of Phase 1 for planning:
1. Foundry project in `blockchain/` with `foundry.toml`, `remappings.txt`, `.gitmodules`, `lib/forge-std` (v1.18.0), `lib/openzeppelin-contracts` (v5.6.1), `blockchain/package.json` holding `@kleros/kleros-v2-contracts@2.0.0-rc.2`.
2. `src/interfaces/IPromptPayTreasury.sol` and `src/interfaces/IProtectedBooking.sol` as drafted; both compile on Solc 0.8.28.
3. `shared/contracts/` as `@ethcm/contracts`: `package.json`, `addresses.json` (schema above), `src/eip712.ts`, `src/addresses.ts`, `src/index.ts`, `scripts/sync-abi.mjs`, `abi/` (empty until the script runs), `test/` vectors.
4. Update `blockchain/README.md` (stale name), `blockchain/.env.example` (add missing RPC vars), `blockchain/CLAUDE.md`, and `shared/contracts` notes.

Decisions to surface to the team before execution: `extraData` 3-word encoding (Pitfall 2), the ProtectedBooking event set (Open Question 3). Checkpoints needed before installing `@kleros/kleros-v2-contracts`, `viem`, and `typescript`.

Ready for planning.
