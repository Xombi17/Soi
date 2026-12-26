# Handover

Edit only your own section, to avoid merge conflicts.

## Piyush

- **Last updated:**
- **Done:**
- **In progress:**
- **Next steps:**
- **Blockers / notes:**

## Shreysh

- **Last updated:** 26 Dec 2026, phase 2 with motion
- **Done:** `@ethcm/qr` parser (40 tests). Every screen on demo data, in the Soi Studio look: landing page with a wallet that opens on scroll, wallet, scan, pay, failure and refund, receipt, test QR, top up, and the five Protected Booking screens. Route map in `frontend/ROUTES.md`.
- **In progress:** nothing.
- **Next steps:** Phase 3: WalletConnect and the real pay flow. Feature flags are not read by the code yet.
- **Blockers / notes:**
  - Pay with any token (USDC, USDT, DAI, ETH) is simulated in the app, at fixed demo prices. The contracts still only take USDC (spec section 3 is unchanged), so a real swap to USDC before paying has to be built, or the picker and the landing page wording removed. We need to decide who does it.
  - Varad: `@ethcm/qr` is ready to replace your QR stub. Read `shared/qr/CLAUDE.md` first. Add it to `transpilePackages`, and convert `amountSatang` (a bigint) before `JSON.stringify`.
  - The parser is tested on 6 published library payloads. Nobody has tried a photographed shop code or the camera on a phone yet.
  - To decide: spec v4 dropped the bridge, but the app still has a mock Top Up screen. Also, Quick Pay needs USDC on Optimism and bookings need it on Arbitrum; the demo shows one balance for both.
  - The app is called Soi for now, from the design. To rename it, change `APP_NAME` and `Logo`; the wallet picture also shows the name.

## Varad

- **Last updated:**
- **Done:**
- **In progress:**
- **Next steps:**
- **Blockers / notes:**

## Merge testing (mergedTest)

- **Last updated:**
- **Branches merged:**
- **Test results:**
- **Known issues:**
