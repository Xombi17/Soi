# frontend

Landing page and mobile-first web app (Next.js): wallet, scan, pay, receipt, and top up. See section 6 of the spec; Protected Booking was removed on 27 Dec 2026.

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

The design is the Soi Studio kit. Colours, type and spacing are in `styles/tokens.css`, shared pieces (top bar, rows, progress track, notes, icons) in `components/soi.tsx`, and pictures in `art/`. The website and the app use the same ones.

- Ink on rice paper. Blue is for the main action, orange is for warnings and always carries ink text.
- The ground tells you where you are: paper to decide, blue while money moves and on the receipt, ink for the camera and split rulings.
- Everything lies on a quiet street map of Chiang Mai (`components/map.tsx`). It travels with the scroll on the landing page and moves to another place on each app screen.
- The violet and orange shape appears behind the padlock on the landing page only.
- One large amount sits at the top of each payment screen.
- Figtree for text, JetBrains Mono for references, Anuphan for Thai and the baht sign.
- Motion is in `styles/motion.css` and `components/motion.tsx`. Pages slide the way you are going, and the landing wallet opens as you scroll. "How it works" stays pinned while the scroll changes the text and the phone's screen. With reduced motion on, the wallet is shown already open and nothing slides.
- The app name is `APP_NAME` in `lib/config.ts`. The name also appears on the wallet picture and in `Logo`.
