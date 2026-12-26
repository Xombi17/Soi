# Chain Flow Check · Testnet Blueprint

A standalone, read-only GUI for checking the two testnet contract flows on-chain. It renders blueprint state diagrams for Quick Pay and Protected Booking, verifies live contract configuration with `eth_call`, and plots real events from both chains.

## Run

No build step or dependencies. From the repository root:

```bash
python3 -m http.server 4173 --bind 127.0.0.1
```

Open: **http://127.0.0.1:4173/blockchain/flow-gui/**

## What it shows

- **01 / Quick Pay** — Optimism Sepolia contract `0x2060B2bf9bB9b98edB35Ec757ff936139fc715E0`
  - Blueprint: Quote → Paid → Processing → Settled, with payer refund branches from Paid (after refundDelay) and Processing (after processingTimeout).
  - Live chain config: USDC, quote signer, operator, treasury, refund delay (60s), processing timeout (600s).
  - Orders derived from `PaymentReceived`, `ProcessingStarted`, `Settled`, `Refunded` events.
- **02 / Protected Booking** — Arbitrum Sepolia contract `0x1Ecd33C03F4B91f5bCFd09847fE40A75aa86F27e`
  - Blueprint: Offered → Accepted → Released; Accepted → Disputed → Ruled; Offered → Refunded.
  - Live chain config: USDC, KlerosCore, court 8, 3 jurors, template ID 216, 3-word extraData (`court 8 / 3 jurors / kit 1`), max amount 5 USDC.
  - Bookings derived from `BookingStatusChanged`, `Ruled`, `DisputeRequest`; Court 8 disputes linked to bookings via `disputeToBooking`.
- **03 / Live trace** — chronological timeline of both chains' events with block, UTC time, and explorer tx links.
- **Config checks** — every row is read from chain and compared with the expected deployment values; mismatches show `CHECK`.
- Auto-refreshes every 10 seconds; the Refresh button forces a reload. RPC and timestamp errors show in the banner instead of hiding data.

## Read-only guarantee

The GUI only performs `eth_call`, `eth_getLogs`, `eth_blockNumber` and `eth_getBlockByNumber` against the public testnet RPCs. There is no wallet connection, no signing, no transaction sending, and no backend dependency.

- Optimism Sepolia RPC: `https://sepolia.optimism.io`
- Arbitrum Sepolia RPC: `https://sepolia-rollup.arbitrum.io/rpc`
- Blocks and log windows start at each deployment block (`53236130` and `341183149`).

## Files

- `index.html` — layout and hand-drawn SVG blueprints
- `flow.css` — blueprint theme, responsive layout, node/edge states
- `flow-core.mjs` — RPC calls, log parsing, state aggregation (also runnable from Node)
- `flow.mjs` — rendering and 10-second polling

Mainnet is out of scope; this tool monitors testnet contracts only.

@387@
