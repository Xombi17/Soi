# Chain flow check

A read-only monitor for the two testnet contract flows, drawn as a transit map in Soi's look: states are stations, transitions are lines, and a baht coin stands where the newest record is.

![Both maps on a desktop screen, 26 Dec 2026](preview.png)

## Run

No build step or dependencies. From the repository root:

```bash
python3 -m http.server 4173 --bind 127.0.0.1
```

Open **http://127.0.0.1:4173/blockchain/flow-gui/**. The folder also works from any static host.

## What it shows

- **Quick Pay** (Optimism Sepolia): Quote, Paid, Processing, Settled, with refunds from Paid (after `refundDelay`) and from Processing (after `processingTimeout`).
- **Protected Booking** (Arbitrum Sepolia): Offered, Accepted, Released; Accepted, Disputed, Ruled; Offered, Refunded.
- A solid line is a transition already seen on chain; a dashed one never has been.
- **Disputes**: each one's KlerosCore period and ruling, with the filing and ruling transactions. A ruling is called final only after it is executed.
- **Latest orders and bookings**, each with a linked history of its transactions.
- **Config checks**: settings read from chain and compared with the expected values.
- **Timeline** of the 30 newest events.

Contract addresses, expected settings and RPC URLs are defined once, in `CHAINS` in `flow-core.mjs`.

## Refresh and RPC fallback

Each chain loads on its own, every 10 seconds while the tab is visible. A call that fails or takes over 10 seconds moves the whole load to the backup RPC:

| Chain | First | Backup |
| --- | --- | --- |
| Optimism Sepolia | `sepolia.optimism.io` | `optimism-sepolia-rpc.publicnode.com` |
| Arbitrum Sepolia | `sepolia-rollup.arbitrum.io/rpc` | `arbitrum-sepolia-rpc.publicnode.com` |

Between full loads, only the last ten minutes or so of logs (`overlapBlocks` in `CHAINS`) are refetched and replaced, because a public RPC can serve an event late. A full load runs every 5 minutes and whenever Refresh or Try again is pressed. When both RPCs fail, the last good data stays on screen, marked as not updating, and retries back off to 60 seconds.

## Read-only guarantee

The page only performs `eth_call`, `eth_getLogs`, `eth_blockNumber` and `eth_getBlockByNumber` against public testnet RPCs. There is no wallet connection, no signing, no transaction sending and no backend.

## Tests

```bash
node --test blockchain/flow-gui/flow-core.test.mjs
```

## Files

- `index.html`: page structure
- `flow.css`: styles and responsive layout
- `flow-core.mjs`: RPC calls, log parsing, fallback (also runs in Node)
- `map.mjs`: the two maps, in desktop and phone shapes
- `flow.mjs`: rendering and polling
- `fonts/`: Figtree and JetBrains Mono (latin, variable), both under the SIL Open Font License

Mainnet is out of scope; this monitors testnet contracts only.
