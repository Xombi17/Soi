# Routes

| Route | Screen | Status | API calls | Wallet calls |
| --- | --- | --- | --- | --- |
| `/` | Landing page | built | none | none |
| `/wallet` | App home: balance, both ways to pay, activity | built | none | none |
| `/scan` | Scan a QR: camera, picture or pasted text | built | none | none |
| `/pay` | Review and pay, with refund when the payout fails | built | `POST /api/quote`, `POST /api/settle`, `GET /api/order/:id` | `payPromptPay` |
| `/receipt` | Simulated receipt | built | `GET /api/order/:id` | none |
| `/test-qr` | Make a test QR and pick what happens | built | none | none |
| `/top-up` | Add USDC and ETH for fees (mock) | built | none | none |
| `/bookings` | Things to book, and your bookings | built | `GET /api/booking/:id` for each stored id | none |
| `/bookings/new` | Create a booking and offer it | built | `POST /api/booking` | USDC `approve`, then `offer` |
| `/bookings/[id]` | Booking detail and status | built | `GET /api/booking/:id`, `GET /api/booking/:id/terms` | `accept`, `release`, `cancel` |
| `/bookings/[id]/dispute` | File a dispute, with the ETH fee shown before filing | built | `POST /api/booking/:id/evidence`, then `POST /api/booking/:id/dispute` | the `dispute` transaction |
| `/bookings/[id]/ruling` | Ruling and how the money was split | built | `GET /api/booking/:id` | none |

The API and wallet calls above are what each route makes in live mode. In mock mode, and on the booking routes in every mode, screens run on demo data and make none. Request and response shapes are in section 3.3 of `docs/SPEC.md`.

## Mock and live versions
- `/wallet`, `/scan`, `/pay`, `/receipt`, `/top-up` and `/test-qr` have a demo screen and a live screen. The page picks one by `NEXT_PUBLIC_QUICKPAY` when it is built. Live screens are in `components/live/`.
- Live `/pay` and `/receipt` take `?order=<order id>`, so they survive a reload. `/receipt` reads `GET /api/order/:id` when the device has no stored receipt.
- Live `/wallet` reads balances from the chain and activity from this device. Live `/top-up` links to public faucets; there is no bridge. Live `/test-qr` makes an amount-only QR for the demo shop.

## Notes
- The spec has no list-bookings endpoint, so `/bookings` will keep booking ids on the device and load each with `GET /api/booking/:id`.
- `GET /api/booking/:id` returns the ruling but not the paid amounts, so the split comes from the contract's `Ruled` event.

## Flags
- `NEXT_PUBLIC_QUICKPAY`: `off`, `mock` (default) or `live`. Read at build time. `live` needs `NEXT_PUBLIC_API_URL`. `off` switches off `/scan`, `/pay` and `/test-qr`; `/wallet`, `/receipt` and `/top-up` then show the demo screens.
- `NEXT_PUBLIC_BOOKING`: `off`, `mock` or `live`. Not read by the code yet.
