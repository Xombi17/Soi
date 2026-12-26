# frontend (Shreysh)

Next.js web app. Spec 3.3 and 4.3. If the scaffold tool writes its own CLAUDE.md or AGENTS.md, keep this file and delete theirs.

Current facts only. Replace stale lines. Under 60 lines.

## Run and test
From the repo root:
- `pnpm --filter frontend dev`, `test`, `typecheck`, `build`.
- If the pnpm launcher fails on Windows: `pnpm_config_manage_package_manager_versions=false npx -y pnpm@12.8.1 --filter frontend dev`.

## Decisions
- Every screen runs on in-memory demo data in `lib/store.tsx`. No backend, wallet or chain call exists yet.
- Failure states are chosen on `/test-qr` ("What should happen").
- Look: Soi Studio design. Tokens in `styles/tokens.css`, shared pieces in `components/soi.tsx`, pictures in `art/`. A screen picks its ground with `<Screen ground="paper|blue|ink">`.
- Pictures go only through `components/picture.tsx` (`Picture`, or `Art`), with a true `sizes`. With `proxy.ts` this deters copying; it cannot prevent it.
- The site lies on a street map: art in `components/map-art.tsx`, the fixed layer in `components/map.tsx` (one table of places for the landing tour and one for app routes, pointer lens, route), faint colours per ground in `app/map.css`. Landing sections pick their place with `data-place`. Landmarks and route dots that would sit under words are left out, measured at run time.
- Both headers (`.site-bar`, `.bar`) are the same floating card pill. The landing page ends with `art/street.webp` on its own ground colour, `#fbe9db`.
- Motion: timings, page transitions and `[data-reveal]` are in `styles/motion.css`, helpers in `components/motion.tsx`, screen details in `styles/app-motion.css`. Animate transform and opacity only, and check with reduced motion on. Links going back pass `transitionTypes={["back"]}`.
- Short confirmations use `toast()` from `components/toast.tsx`. Errors stay on the page.
- `/` is the landing page: `components/landing.tsx`, `components/wallet-open.tsx` (the wallet that opens on scroll, layered from `art/wallet/`) and `app/landing.css`. Lenis smooths the mouse wheel there only. The app starts at `/wallet`.
- Landing sections with their own files: "How it works" (`components/how.tsx`, `app/how.css`; the whole section is pinned for four screens of scroll, and the distance scrolled picks the step) and the five boxes (`components/bits*.tsx`, `app/bits.css`). Each box plays once when seen, through `useScene`, and again on tap. "One wallet. Two modes." (`components/two-modes.tsx`, `mode-pay.tsx`, `mode-book.tsx`, `app/two-modes.css`): two cards sharing six rows through subgrid, sized to fit one screen from 56rem. Things to buy are pictures; everything drawn is flat with ink outlines.
- Protected Booking rules and demo data are in `lib/bookings.ts`, with tests. Prices stay at or under the 5 USDC contract cap, so not the 30 USDC in the design boards.
- `NEXT_PUBLIC_QUICKPAY` is `off`, `mock` (default) or `live` (`lib/flags.ts`); `live` needs `NEXT_PUBLIC_API_URL`. The live foundation is in `lib/live/` and `components/live/provider.tsx`; no screen uses it yet (plan 03-01, task 2).
- `@walletconnect/ethereum-provider` is pinned to 2.21.8: from 2.21.9 on it pulls a `@reown/appkit` with an install script, and then `pnpm install` fails for the whole repo.
- `lib/qr.ts` reads our own test codes and passes everything else to `@ethcm/qr`. Routes are listed in `ROUTES.md`.
- Balances round down (`format`), charges round up (`usdc`). Money is `bigint` satang and USDC micro-units (`lib/money.ts`). No floating point.
- Pay with any token is simulated: fixed demo prices in `lib/tokens.ts`, swapped to USDC as part of paying. The contracts only take USDC, so refunds and rulings come back as USDC.
- Receipt references are `DEMO-0001`, counted in memory until the backend issues them.
- `agentRules` and `agentUpgrade` are off in `next.config.ts`, so Next does not write its own AGENTS.md.

## Addresses and URLs
None yet.

## Traps
- `next dev` crashed once with a Turbopack internal error. Restart it; the production build was not affected.
- Top Up is a mock from the first brief. Spec v4 removed the bridge from scope; the team has not decided whether the screen stays.
- Copy says nothing leaves the wallet. That becomes false when `payPromptPay` is live: change the approval sheet and receipt wording first.
- The camera needs HTTPS or localhost, so test scanning on a phone through a deployed URL. Real camera scanning is untested.
- Test QR codes are plain text (`PAYFI-TEST|...`), not PromptPay payloads. The backend will reject them.
