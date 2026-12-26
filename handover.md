# Handover

Edit only your own section, to avoid merge conflicts.

## Piyush

- **Last updated:**
- **Done:**
- **In progress:**
- **Next steps:**
- **Blockers / notes:**

## Shreysh

- **Last updated:** 26 Dec 2026, phase 1
- **Done:** `@ethcm/qr` parser (40 tests). Frontend app with the Quick Pay screens on demo data: scan, pay, failure and refund, receipt, test QR. Shared look in `frontend/styles/tokens.css`. Route map in `frontend/ROUTES.md`.
- **In progress:** nothing.
- **Next steps:** Phase 2: the five Protected Booking screens on fixtures, and the feature flags.
- **Blockers / notes:**
  - Varad: `@ethcm/qr` is ready to replace your QR stub. Read `shared/qr/CLAUDE.md` first. Add it to `transpilePackages`, and convert `amountSatang` (a bigint) before `JSON.stringify`.
  - Merging: `pnpm-lock.yaml` conflicts between `shreysh` and `varad`, because both add it. Keep either side, run `pnpm install --lockfile-only --fix-lockfile`, and commit. A plain install can skip new packages. No other file conflicts.
  - The parser is tested on 6 published library payloads. Nobody has tried a photographed shop code or the camera on a phone yet.
  - To decide: spec v4 dropped the bridge, but the app still has a mock Top Up tab.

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
