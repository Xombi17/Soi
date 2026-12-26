# frontend

Mobile-first web app (Next.js): scan, review, pay, receipt and top up. See section 6 of the spec.

## Run

From the repo root, with the pnpm version pinned in `package.json`:

```
pnpm install
pnpm --filter frontend dev
```

Checks: `pnpm --filter frontend typecheck`, `test` and `build`.

## What is real and what is not

Every screen works, but the wallet, quote, payment, payout and top up are stand-ins held in memory (`lib/store.tsx`). Nothing calls the backend, a chain or Relay yet. QR reading (camera, picture, pasted text) is real. Only codes made on the "Make a test QR" screen can be paid.

When wired up, it calls the backend at `NEXT_PUBLIC_API_URL`, and types and ABIs come from `shared/`. Before real USDC is sent, change the copy that says nothing leaves the wallet, including the receipt.

## Look

Colours, type, spacing and motion live in `styles/tokens.css`. The website should import the same file.

- Money moving fills the screen with green. A problem is solid orange and always has one next step.
- The baht amount is the largest thing on any payment screen.
- One typeface: Prompt, a Thai and Latin family.
