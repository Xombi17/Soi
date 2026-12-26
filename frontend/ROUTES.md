# Routes

| Route | Screen | Status | API calls | Wallet calls |
| --- | --- | --- | --- | --- |
| `/` | Scan a QR: camera, picture or pasted text | built | none | none |
| `/pay` | Review and pay, with refund when the payout fails | built | `POST /api/quote`, `POST /api/settle`, `GET /api/order/:id` | `payPromptPay` |
| `/receipt` | Simulated receipt | built | `GET /api/order/:id` | none |
| `/test-qr` | Make a test QR and pick what happens | built | none | none |
| `/top-up` | Add USDC and ETH for fees (mock) | built | none | none |
| `/bookings` | List of bookings | planned | `GET /api/booking/:id` for each stored id | none |
| `/bookings/new` | Create a booking and offer it | planned | `POST /api/booking` | USDC `approve`, then `offer` |
| `/bookings/[id]` | Booking detail and status | planned | `GET /api/booking/:id`, `GET /api/booking/:id/terms` | `accept`, `release`, `cancel` |
| `/bookings/[id]/dispute` | File a dispute, with the ETH fee shown before filing | planned | `POST /api/booking/:id/evidence`, then `POST /api/booking/:id/dispute` | the `dispute` transaction |
| `/bookings/[id]/ruling` | Ruling and how the money was split | planned | `GET /api/booking/:id` | none |

Built routes run on demo data today: no API or wallet call is made yet. The calls listed for them are the ones they will use. Planned routes are for phase 2. Request and response shapes are in section 3.3 of `docs/SPEC.md`.

## Notes
- The spec has no list-bookings endpoint, so `/bookings` keeps booking ids on the device and loads each with `GET /api/booking/:id`.
- `GET /api/booking/:id` returns the ruling but not the paid amounts, so the split comes from the contract's `Ruled` event.

## Flags
- `NEXT_PUBLIC_QUICKPAY`: `off`, `mock` or `live`.
- `NEXT_PUBLIC_BOOKING`: `off`, `mock` or `live`.

Neither flag is read by the code yet.
