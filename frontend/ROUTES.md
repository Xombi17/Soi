# Routes

| Route | Screen | Status | API calls | Wallet calls |
| --- | --- | --- | --- | --- |
| `/` | Landing page | built | none | none |
| `/demo` | Live testnet walkthrough, optional `?order=0x…` | built | Bank health, sample slip verification, order and payout status | No signature |
| `/wallet` | App home: one balance, scan to pay, the three newest activity entries; the rest under "Wallet and account" | built | none | none (reads balances) |
| `/activity` | Payments kept on this device, by day, with a spending summary, search and filters; practice list in mock | built | none | none |
| `/scan` | Scan a QR: camera, picture or pasted text | built | none | none |
| `/pay` | Review a PromptPay amount, optionally switch to the test shop, pay an eligible order or refund | built | `POST /api/quote/preview`, `POST /api/quote`, `POST /api/settle`, `GET /api/order/:id` | `payPromptPay` |
| `/receipt` | Simulated receipt | built | `GET /api/order/:id` | none |
| `/test-qr` | Make a test QR and pick what happens | built | none | none |
| `/top-up` | Test funds: balances and faucet links; a simulated bridge in mock | built | none | none |
| `/bridge` | Bridge & Convert: compact mobile card; send ETH on Ethereum Sepolia through Wormhole's Executor Token Bridge to our payout wallet on OP Sepolia (0.01 ETH/tx, daily demo caps); backend automatically sends tUSD; includes `+ Add tUSD` wallet button. Login + demo traveller check required (first visit goes to `/verify?next=/bridge`). 404 unless Quick Pay is live and `NEXT_PUBLIC_BRIDGE=on` | built | `GET /api/bridge/eth-quote?ethWei=…&payer=…`, `GET /api/bridge/quote?ethWei=…`, `POST /api/bridge/convert`, `wallet_watchAsset` | `wrapAndTransferEthWithRelay(…)` (one wallet confirmation) |
| `/login`, `/signup` | Email and password, or Google; `?next=` to come back. 404 without Firebase settings, as are the two below | built | none | none |
| `/reset` | Forgot password | built | none | none |
| `/check-email` | Resend the link, or "I have verified" | built | none | none |
| `/verify` | Traveller check: your own passport photo and selfie, kept in the page's memory only, and a simulated result. A first visit to `/wallet`, `/scan`, `/test-qr` or `/top-up` is sent here, with `?next=` to come back. Stores only the outcome on the device | built | none | none |
| `/live` | How the money moves, for an audience: real payments replayed from the chain, or a simulation | built | `POST /api/quote/preview` in the simulation | none (reads the chain) |

The API and wallet calls above are what each route makes in live mode. In mock mode screens run on demo data and make none. Request and response shapes are in section 3.3 of `docs/SPEC.md`.

## Mock and live versions
- `/wallet`, `/scan`, `/pay`, `/receipt`, `/top-up` and `/test-qr` have a demo screen and a live screen. The page picks one when it is built, by `NEXT_PUBLIC_QUICKPAY`. Live screens are in `components/live/`.
- Live `/pay` and `/receipt` take `?order=<order id>`, so they survive a reload. `/receipt` reads `GET /api/order/:id` when the device has no stored receipt.
- Live `/wallet` reads balances from the chain (one main balance, the rest folded away) and activity from this device. On phones `/wallet` and `/activity` carry a tab bar. Live `/top-up` shows balances and links to public faucets. `/bridge` (Quick Pay live, bridge on) is a compact mobile card that sends Sepolia ETH through Wormhole's Executor Token Bridge to our payout wallet on OP Sepolia in one wallet confirmation; the backend (`POST /api/bridge/convert`) automatically swaps it to tUSD and sends the tUSD to the user's address, so there is no second wallet transaction. It includes `+ Add tUSD` via `wallet_watchAsset`, shows a Processing bar with elapsed seconds, and shows `Received … in Ns` when paid. It is now in `ENTRANCES`: first visits require the simulated traveller check, inputs cap at 0.01 ETH, and the UI surfaces `OVER_CAP`/demo block-list/pause messages from the API. Demo AML controls are documented in `docs/AML-DEMO.md`. Live `/test-qr` makes an amount-only QR for the demo shop.

## Accounts
With Firebase set, `/wallet`, `/scan`, `/test-qr`, `/top-up`, `/activity`, `/bridge`, `/verify` and `/pay` without an order need a verified login. `/`, `/live`, `/demo`, `/receipt` and `/pay?order=…` stay open. The app calls `GET /api/me` and `PUT /api/me/traveller-check` after login, and `DELETE /api/me` from the wallet's "Delete account".

## Notes
- Protected Booking and Move USDC were removed on 27 Dec 2026; their routes answer 404.

## Flags
- `NEXT_PUBLIC_QUICKPAY`: `off`, `mock` (default) or `live`. Read at build time. `live` needs `NEXT_PUBLIC_API_URL`. `off` switches off `/scan`, `/pay` and `/test-qr`; `/receipt`, `/wallet` and `/top-up` then show the demo screens.
- `NEXT_PUBLIC_BRIDGE`: `on`, with Quick Pay live, enables `/bridge` (one-click Bridge & Convert, direct Wormhole bridge to our team wallet → automatic tUSD payout). Unset or anything else hides it. Read at build time.
