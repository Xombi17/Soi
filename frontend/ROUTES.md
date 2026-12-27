# Routes

| Route | Screen | Status | API calls | Wallet calls |
| --- | --- | --- | --- | --- |
| `/` | Landing page | built | none | none |
| `/demo` | Kleros disputes: the agent story, rulings and payment records (the app's Disputes tab), optional `?order=0x…` | built | Bank health, sample slip verification, order, payout and booking status | No signature |
| `/wallet` | App home: one balance, both ways to pay, the three newest activity entries (local records plus the account's synced payments, bookings and bridge rows); the rest under "Wallet and account" | built | `GET /api/activity`, `GET /api/me/wallets`, `GET /api/bridge/history?address=…` | none (reads balances and, for bookings shown, the contract) |
| `/activity` | Synced account activity for the uid and linked wallets, plus local unsynced records, by day, with spending summary, search and filters; linked-wallet panel (personal_sign link/unlink), **Load more** pagination and **Export CSV**. Bridge rows show ETH → tUSD and link to `/bridge`. Practice list in mock. | built | `GET/POST/DELETE /api/me/wallets`, `POST /api/me/wallets/challenge`, `GET /api/activity`, `POST /api/activity/sync`, `GET /api/activity/export`, `GET /api/bridge/history?address=…` | none (reads each booking from the contract; wallet signs the link message) |
| `/scan` | Scan a QR: camera, picture or pasted text | built | none | none |
| `/pay` | Review a PromptPay amount (priced in **tUSD**), optionally switch to the test shop, approve tUSD and pay an eligible order or refund | built | `POST /api/quote/preview`, `POST /api/quote`, `POST /api/settle`, `GET /api/order/:id` | `payPromptPay` |
| `/receipt` | Simulated receipt | built | `GET /api/order/:id` | none |
| `/test-qr` | Make a test QR and pick what happens | built | none | none |
| `/top-up` | Test funds: tUSD on Optimism (via Bridge & Convert) and ETH faucet links; simulated bridge in mock | built | none | none |
| `/bridge` | Bridge & Convert: compact mobile card; send ETH on Ethereum Sepolia through Wormhole's Executor Token Bridge to our payout wallet on OP Sepolia (0.01 ETH/tx, daily demo caps); backend automatically sends tUSD; includes `+ Add tUSD` wallet button. Login + demo traveller check required (first visit goes to `/verify?next=/bridge`). 404 unless Quick Pay is live and `NEXT_PUBLIC_BRIDGE=on` | built | `GET /api/bridge/eth-quote?ethWei=…&payer=…`, `GET /api/bridge/quote?ethWei=…`, `POST /api/bridge/convert`, `wallet_watchAsset` | `wrapAndTransferEthWithRelay(…)` (one wallet confirmation) |
| `/login`, `/signup` | Email and password, or Google; `?next=` to come back. 404 without Firebase settings, as are the two below | built | none | none |
| `/reset` | Forgot password | built | none | none |
| `/check-email` | Resend the link, or "I have verified" | built | none | none |
| `/verify` | Traveller check: your own passport photo and selfie, kept in the page's memory only, and a simulated result. A first visit to `/wallet`, `/scan`, `/test-qr`, `/top-up` or `/bookings` is sent here, with `?next=` to come back. Stores only the outcome on the device | built | none | none |
| `/bookings` | Things to book, and the bookings kept on this device | built | `GET /api/booking/:id/terms` when needed | none (reads each booking from the contract) |
| `/bookings/new` | Pick a time and create the booking | built | `POST /api/booking`, `GET /api/booking/:id/terms` | none |
| `/bookings/[id]` | Hold, accept, release, cancel, send evidence, status | built | `GET /api/booking/:id/terms`, the evidence link, `POST` and `GET /api/booking/:id/seller` | USDC `approve`, `offer`, `accept`, `release`, `cancel`, `submitEvidence` |
| `/bookings/[id]/dispute` | File a dispute, with the ETH fee shown before filing | built | `POST /api/booking/:id/evidence`, then `POST /api/booking/:id/dispute` | the `dispute` transaction |
| `/bookings/[id]/ruling` | Ruling and how the money was split | built | `GET /api/booking/:id/terms` when needed, `GET /api/booking/:id`, the evidence link | none |
| `/live` | How the money moves, for an audience: real records replayed from both chains, or a simulation | built | `POST /api/quote/preview` in the Quick Pay simulation | none (reads the chains) |

The API and wallet calls above are what each route makes in live mode. In mock mode screens run on demo data and make none. Request and response shapes are in section 3.3 of `docs/SPEC.md`.

## Mock and live versions
- `/wallet`, `/scan`, `/pay`, `/receipt`, `/top-up`, `/test-qr` and the booking routes have a demo screen and a live screen. The page picks one when it is built, by `NEXT_PUBLIC_QUICKPAY` or `NEXT_PUBLIC_BOOKING`. `/wallet` and `/top-up` are live when either is. Live screens are in `components/live/`.
- Live `/pay` and `/receipt` take `?order=<order id>`, so they survive a reload. `/receipt` reads `GET /api/order/:id` when the device has no stored receipt.
- Live `/wallet` reads balances from the chain (one main balance, the rest folded away) and activity from this device plus the synced account feed. `/activity` is live when either is. On phones `/wallet`, `/bookings` and `/activity` carry a tab bar. Live `/top-up` shows tUSD and ETH balances, links ETH faucets, and points tUSD top-up at `/bridge`. `/bridge` (Quick Pay live, bridge on) is a compact mobile card that sends Sepolia ETH through Wormhole's Executor Token Bridge to our payout wallet on OP Sepolia in one wallet confirmation; the backend (`POST /api/bridge/convert`) automatically swaps it to tUSD and sends the tUSD to the user's address, so there is no second wallet transaction. It includes `+ Add tUSD` via `wallet_watchAsset`, shows a Processing bar with elapsed seconds, and shows `Received … in Ns` when paid. It is now in `ENTRANCES`: first visits require the simulated traveller check, inputs cap at 0.01 ETH, both quotes are refreshed before sending and must match, and the UI surfaces `OVER_CAP`/demo block-list/pause messages from the API. The pending bridge is stored per account (`deviceStorage`): transient errors retry; auth/pause/KYC refusals stop and keep it for “Check again”; other permanent refusals clear it and show the message. `/activity` merges these bridge rows (read from `GET /api/bridge/history?address=…`) with local records and the account's server-backed activity. A signed-in person links wallets with a `personal_sign` message from the Linked wallets panel; `/api/activity` then returns Quick Pay, Protected Booking metadata and Bridge & Convert rows for the uid and linked wallets, across devices. Local orders/bookings are backfilled through `/api/activity/sync` after login or linking. Split ruling 3 shows both the refunded and seller-paid halves rather than calling the full price refunded. Demo AML controls are documented in `docs/AML-DEMO.md`. Live `/test-qr` makes an amount-only QR for the demo shop.

## Accounts
With Firebase set, `/wallet`, `/scan`, `/test-qr`, `/top-up`, `/bookings`, `/activity`, `/verify` and `/pay` without an order need a verified login. `/`, `/live`, `/demo`, `/receipt`, `/bookings/0x…` and `/pay?order=…` stay open. The app calls `GET /api/me` and `PUT /api/me/traveller-check` after login, and `DELETE /api/me` from the wallet's "Delete account"; deletion also unlinks wallets and removes the caller's uid activity indexes.

## Notes
- `/bookings/0x…` is one address for payer and seller: the connected wallet decides what may be done. Status and money come from the contract, not the API or the device.
- The API has no list of bookings, so `/bookings` keeps ids on the device.

## Flags
- `NEXT_PUBLIC_QUICKPAY`: `off`, `mock` (default) or `live`. Read at build time. `live` needs `NEXT_PUBLIC_API_URL`. `off` switches off `/scan`, `/pay` and `/test-qr`; `/receipt` then shows the demo screen, and so do `/wallet` and `/top-up` unless booking is live.
- `NEXT_PUBLIC_BOOKING`: `off`, `mock` (default) or `live` (Arbitrum Sepolia). Read at build time. `live` needs `NEXT_PUBLIC_API_URL`. `off` switches off every `/bookings` route.
- `NEXT_PUBLIC_BRIDGE`: `on` with Quick Pay live enables `/bridge` (one-click Bridge & Convert, direct Wormhole bridge to our payout wallet → automatic tUSD payout). Unset or anything else hides it. Read at build time. Circle CCTP / Move USDC is removed; `/move` is not a route.
