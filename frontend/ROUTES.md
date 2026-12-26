# Routes

| Route | Screen | Status | API calls | Wallet calls |
| --- | --- | --- | --- | --- |
| `/` | Landing page | built | none | none |
| `/demo` | Live testnet walkthrough, optional `?order=0x…` | built | Bank health, sample slip verification, order, payout and booking status | No signature |
| `/wallet` | App home: balance, both ways to pay, activity | built | none | none |
| `/scan` | Scan a QR: camera, picture or pasted text | built | none | none |
| `/pay` | Review a PromptPay amount, optionally switch to the test shop, pay an eligible order or refund | built | `POST /api/quote/preview`, `POST /api/quote`, `POST /api/settle`, `GET /api/order/:id` | `payPromptPay` |
| `/receipt` | Simulated receipt | built | `GET /api/order/:id` | none |
| `/test-qr` | Make a test QR and pick what happens | built | none | none |
| `/top-up` | Test funds: balances and faucet links for each live network; a simulated bridge in mock | built | none | none |
| `/move` | Move test USDC between the two networks (`?to=arbitrum` or `?to=optimism`). 404 unless both modes are live and `NEXT_PUBLIC_BRIDGE=on` | built | Circle's sandbox: fee and transfer status | USDC `approve`, `depositForBurnWithHook`, `receiveMessage` only if Circle does not finish |
| `/bridge` | Bridge & Convert: compact mobile card; send ETH on Ethereum Sepolia through Wormhole's Executor Token Bridge to our payout wallet on OP Sepolia; backend automatically sends tUSD; includes `+ Add tUSD` wallet button. 404 unless Quick Pay is live and `NEXT_PUBLIC_BRIDGE=on` | built | `GET /api/bridge/eth-quote?ethWei=…`, `GET /api/bridge/quote?ethWei=…`, `POST /api/bridge/convert`, `wallet_watchAsset` | `wrapAndTransferEthWithRelay(…)` (one wallet confirmation) |
| `/bookings` | Things to book, and the bookings kept on this device | built | `GET /api/booking/:id/terms` when needed | none (reads each booking from the contract) |
| `/bookings/new` | Pick a time and create the booking | built | `POST /api/booking`, `GET /api/booking/:id/terms` | none |
| `/bookings/[id]` | Hold, accept, release, cancel, send evidence, status | built | `GET /api/booking/:id/terms`, the evidence link, `POST` and `GET /api/booking/:id/seller` | USDC `approve`, `offer`, `accept`, `release`, `cancel`, `submitEvidence` |
| `/bookings/[id]/dispute` | File a dispute, with the ETH fee shown before filing | built | `POST /api/booking/:id/evidence`, then `POST /api/booking/:id/dispute` | the `dispute` transaction |
| `/bookings/[id]/ruling` | Ruling and how the money was split | built | `GET /api/booking/:id/terms` when needed, `GET /api/booking/:id`, the evidence link | none |
| `/live` | How the money moves, for an audience: real records replayed from both chains, or a simulation | built | `POST /api/quote` in the Quick Pay simulation | none (reads the chains) |

The API and wallet calls above are what each route makes in live mode. In mock mode screens run on demo data and make none. Request and response shapes are in section 3.3 of `docs/SPEC.md`.

## Mock and live versions
- `/wallet`, `/scan`, `/pay`, `/receipt`, `/top-up`, `/test-qr` and the booking routes have a demo screen and a live screen. The page picks one when it is built, by `NEXT_PUBLIC_QUICKPAY` or `NEXT_PUBLIC_BOOKING`. `/wallet` and `/top-up` are live when either is. Live screens are in `components/live/`.
- Live `/pay` and `/receipt` take `?order=<order id>`, so they survive a reload. `/receipt` reads `GET /api/order/:id` when the device has no stored receipt.
- Live `/wallet` reads balances from the chain (one line for each live network) and Quick Pay activity from this device. Live `/top-up` shows balances and links to public faucets. `/move` (live only, bridge on) moves test USDC between Optimism Sepolia and Arbitrum Sepolia through Circle, to the same address. `/bridge` (Quick Pay live, bridge on) sends Sepolia ETH through Wormhole's Executor Token Bridge to our operator wallet on OP Sepolia in one wallet confirmation; the backend (`POST /api/bridge/convert`) automatically swaps it to tUSD and sends the tUSD to the user's address, so there is no second wallet transaction. Live `/test-qr` makes an amount-only QR for the demo shop.

## Notes
- `/bookings/0x…` is one address for payer and seller: the connected wallet decides what may be done. Status and money come from the contract, not the API or the device.
- The API has no list of bookings, so `/bookings` keeps ids on the device.

## Flags
- `NEXT_PUBLIC_QUICKPAY`: `off`, `mock` (default) or `live`. Read at build time. `live` needs `NEXT_PUBLIC_API_URL`. `off` switches off `/scan`, `/pay` and `/test-qr`; `/receipt` then shows the demo screen, and so do `/wallet` and `/top-up` unless booking is live.
- `NEXT_PUBLIC_BOOKING`: `off`, `mock` (default) or `live` (Arbitrum Sepolia). Read at build time. `live` needs `NEXT_PUBLIC_API_URL`. `off` switches off every `/bookings` route.
- `NEXT_PUBLIC_BRIDGE`: `on` shows Move USDC (`/move` and its links), only when both modes are live; with Quick Pay live it also enables `/bridge` (one-click Bridge & Convert, direct Wormhole bridge to our team wallet → automatic tUSD payout). Unset or anything else hides them. Read at build time.
