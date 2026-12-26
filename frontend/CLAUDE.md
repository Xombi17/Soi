# frontend (Shreysh)

Next.js web app. Spec 3.3 and 4.3. If the scaffold tool writes its own CLAUDE.md or AGENTS.md, keep this file and delete theirs.

Current facts only. Replace stale lines. Under 60 lines.

## Run and test
From the repo root:
- `pnpm --filter frontend dev`, `test`, `typecheck`, `build`.
- If the pnpm launcher fails on Windows: `pnpm_config_manage_package_manager_versions=false npx -y pnpm@12.8.1 --filter frontend dev`.

## Decisions
- Live /pay calls /api/quote/preview for supported Thai PromptPay transfers before connecting. Only eligible previews proceed to a signed quote. For external recipients, users can explicitly switch to the team test shop with the same amount up to 5 USDC. Recheck eligibility before signing. The original recipient receives nothing.
- Checkout keeps the original scan details visible after switching to the demo shop. The full ID and payload are opt-in and are cleared from the tab scan state when payment starts.
- The receipt shows the confirmed testnet payment time in ICT and a compact THB simulation disclosure. Expand Transaction details to check the payout record and copy transaction IDs. The original masked PromptPay ID is available on the device that scanned it for payments made after this change. Public receipts omit it.
- The activity page at `/demo` shows the separate KBank slip check and Arbitrum Sepolia rulings. Dispute 262 was filed straight on the contract, so the API answers 404 for it and its name is in `ITEM_WITHOUT_TERMS` (`lib/live/booking/check.ts`).
- The live ruling page reads the claim, the seller's statement, the juror's reasoning and the ruling transaction from Arbitrum Sepolia logs (`readCase`, `caseOf`), not from the API. Evidence sent after the vote is shown apart. Always filter those logs by address: the RPC refuses long ranges without it.
- Landing prices come from `samplePrice` (`lib/money.ts`): 33.88 plus the 0.4% fee in live mode, 32.40 in the demo. The `/live` page asks the API and falls back to 32.40.
- Screens come in two versions, chosen at build time by `NEXT_PUBLIC_QUICKPAY` and `NEXT_PUBLIC_BOOKING`: `mock` (default, in-memory demo data), `live` (needs `NEXT_PUBLIC_API_URL`), `off`. A route's `page.tsx` picks `demo.tsx` beside it or a screen in `components/live/`. Compare `process.env.NEXT_PUBLIC_…` there directly and import dynamically, or wallet code lands in the demo build.
- Quick Pay live is on Optimism Sepolia; booking live is on Arbitrum Sepolia (`lib/live/booking/`, `components/live/booking/`). `/wallet` and `/top-up` are live when either is. `useWallet("booking")` reads the booking chain.
- `/bookings/0x…` is one address for payer and seller. Chain state is the truth for status and money. The test seller, the only one the API accepts, is `0x8D4e6059DCF8c3773c353c30F9b1c0AE5f98e795`.
- The seller's agent (`lib/live/booking/seller.ts`, `components/live/booking/seller.tsx`): the payer's page asks `POST /api/booking/:id/seller` once; any odd answer means "agent off". Only the chain says "accepted".
- One AI juror has cast every vote in our disputes. Say "a Kleros court decides", never that several people read a case.
- Filing a dispute and sending the evidence are two transactions; the second must follow within 15 minutes.
- Demo failure states are chosen on `/test-qr` ("What should happen"). In live mode that page makes PromptPay codes for the made-up shop on the server's allowlist (`demoPayload`).
- Look: Soi Studio design. Tokens in `styles/tokens.css`, shared pieces in `components/soi.tsx`, pictures in `art/`. A screen picks its ground with `<Screen ground="paper|blue|ink">`.
- Pictures go only through `components/picture.tsx` (`Picture`, or `Art`), with a true `sizes`. With `proxy.ts` this deters copying; it cannot prevent it.
- The site lies on a street map: art in `components/map-art.tsx`, the fixed layer in `components/map.tsx` (one table of places for the landing tour and one for app routes, pointer lens, route), faint colours per ground in `app/map.css`. Landing sections pick their place with `data-place`. Landmarks and route dots that would sit under words are left out, measured at run time.
- Both headers (`.site-bar`, `.bar`) are the same floating card pill. The landing page ends with `art/street.webp` on its own ground colour, `#fbe9db`.
- Motion: timings, page transitions and arrivals are in `styles/motion.css`, helpers in `components/motion.tsx`, screen details in `styles/app-motion.css`. `Reveal` (site) and `Screen` (app, through `Arrive`) set `data-rise` only out of sight, and reset a block once it has left, so it arrives again from either side; a title with `data-scan` is scanned in. Move only opacity, transforms and clip-path, and check with reduced motion on. Links going back pass `transitionTypes={["back"]}`.
- Short confirmations use `toast()` from `components/toast.tsx`. It shows under the header, in `.top-region` with the offline line (`components/live/offline.tsx`, live only). `--bar` in `globals.css` is the header's height. Errors stay on the page.
- Every route sets a `title` (the layout adds the app's name). A screen whose only heading is a `Stopped` passes `main`; loading screens have an `h1.sr`. Crashes show `components/crashed.tsx` (`app/error.tsx`, `app/global-error.tsx`), unknown addresses `app/not-found.tsx`. None may import wallet code.
- A live payment still settling 75 s after it was mined offers the refund when the contract allows (`slowAt`, `useRefund` in `tracking.tsx`).
- `/` is the landing page: `components/landing.tsx`, `components/wallet-open.tsx` (the wallet that opens on scroll, layered from `art/wallet/`) and `app/landing.css`. Lenis smooths the mouse wheel there only. The app starts at `/wallet`.
- Landing sections with their own files: "How it works" (`components/how.tsx`, `app/how.css`; the whole section is pinned for four screens of scroll, and the distance scrolled picks the step) and the five boxes (`components/bits*.tsx`, `app/bits.css`). Each box plays when seen, through `useScene`, again after it has been off screen, and on tap. "One wallet. Two modes." (`components/two-modes.tsx`, `mode-pay.tsx`, `mode-book.tsx`, `app/two-modes.css`): the two passes from the hero wallet, blown up: orange is Quick Pay, cream is Protected Booking. Die-cut edges are masks on a pseudo-element, and the section is one screen from 56rem. `components/mode-morph.tsx` moves the 218 squares of the QR into the price and the tick; the shapes come from `lib/pixels.ts`, with tests.
- `/live` shows a jury how the money moves: real testnet records replayed and followed over WebSocket, or a simulation. Data in `lib/flow/` (`feed.ts` streams and re-reads, `story.ts` turns records into steps and sentences, `types.ts` is the contract between the two halves), a flowchart in `components/flow/` (positions in `chart.tsx`, drawings in `pictures.tsx`; the Soi app is the frame, people and jurors stand outside it), styles in `app/live/live.css`. It works in every build mode and sends nothing. The simulation asks our API for a real price; the API only answers `localhost:3000` and the deployed site, elsewhere it uses the sample price.
- Public RPCs limit `eth_getLogs`: 10,000 blocks on sepolia.optimism.io, 50,000 on publicnode. Always ask in chunks.
- Demo booking rules and data are in `lib/bookings.ts`, with tests; live rules are in `lib/live/booking/view.ts`. Prices stay at or under the 5 USDC contract cap, so not the 30 USDC in the design boards.
- Live payments: `lib/live/` holds the logic, with tests (`settle.ts` retries, `confirm.ts` finds a payment after a reload, `payments.ts` stores them on the device). A payment is saved before the wallet is asked, because a phone may drop the tab. Never say "nothing was sent" once the wallet was asked, unless the wallet declined or the chain says so.
- WalletConnect shows only when `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` is set. Without it: wallets in the browser, and MetaMask. MetaMask Connect (`lib/live/metamask.ts`) opens the app from a phone browser and is hidden where MetaMask is already found. It wraps wagmi's connector: keeps the extension listed, downloads the SDK only when used, and turns analytics off (wagmi drops that option). Recheck all three after upgrading wagmi.
- `@walletconnect/ethereum-provider` is pinned to 2.21.8: from 2.21.9 on it pulls a `@reown/appkit` with an install script, and then `pnpm install` fails for the whole repo.
- `lib/qr.ts` reads our own test codes and passes everything else to `@ethcm/qr`. Live review masks the recipient and reveals the ID and payload only on request. A valid checksum does not verify the recipient or make the QR eligible for payment. Routes are listed in `ROUTES.md`.
- Balances round down (`format`), charges round up (`usdc`). Money is `bigint` satang and USDC micro-units (`lib/money.ts`). No floating point.
- Pay with any token exists in the demo only: fixed prices in `lib/tokens.ts`, labelled as a simulated swap. Live mode takes USDC only.
- Phones have a tab bar (`Tabs` in `components/soi.tsx`) on `/wallet`, `/bookings` and `/activity` only, never on scan or payment screens. The wallet and `/activity` share rows (`components/live/history.tsx`); the rules, search and spending sums are in `lib/live/history.ts`, with days in Thailand time. History is per browser: 200 finished payments (`payments.ts`). Spending counts settled shop payments only.
- `app/manifest.ts` and `public/icons/` make the app installable, starting at `/wallet`. There is no service worker and no install prompt on purpose: login, wallets and history in an installed iPhone app are untested.
- Demo receipt references are counted in memory; live ones come from the API. `/receipt?order=0x…` also works on another device.
- `agentRules` and `agentUpgrade` are off in `next.config.ts`, so Next does not write its own AGENTS.md.
- Accounts (Firebase) are on only when `NEXT_PUBLIC_FIREBASE_API_KEY` is set. `lib/account/gate.ts` decides who sees what (login, email, traveller check); only `firebase.ts` imports the SDK, and only from code behind that variable. Payments, bookings, moves and the check are stored per account (`deviceStorage`). The token goes only on the calls in `NEEDS_LOGIN` (`lib/live/api.ts`). Never say whether an email is registered.
- To test signed in without a real account: placeholder Firebase values and a replaced `window.fetch` in the page. Never create accounts in the real project to test.

## Addresses and URLs
- https://ethchiangmai.vercel.app/demo runs both modes live on testnets. The deployed /scan accepts a static PromptPay payload through Paste text and shows the masked details on /pay. The example order expires after seven days. Refresh exampleOrder and exampleTx in lib/live/demo.ts together.
- Contract and USDC addresses come from `@ethcm/contracts/addresses.json`. Never type them.
- API: https://ethchiangmai-api.vercel.app, real testnet. It accepts browser calls only from `http://localhost:3000` and https://ethchiangmai.vercel.app, so run live mode on port 3000.

## Traps
- `next dev` crashed once with a Turbopack internal error. Restart it; the production build was not affected.
- The simulated Top Up is in the demo only. Live `/top-up` shows balances and faucet links; other screens link to its `#gas` and `#bookings` cards.
- `NEXT_PUBLIC_BRIDGE=on` (both modes live) adds `/move`, its links and offers. Unset builds none of it in and `/move` is a 404: compare `process.env.NEXT_PUBLIC_BRIDGE` directly where the code is imported (`app/move/page.tsx`).
- Move USDC (`lib/live/bridge/`, `components/live/bridge.tsx`): Circle CCTP V2 with forwarding, no backend of ours. No real transfer has been made yet, so do not call it working. The main button shows one step (`step.ts`). A transfer is saved before the wallet is asked; dismissed ones are kept (`closed`) so the log search cannot reuse their hash.
- Bridge from Sepolia (`app/bridge/`, `lib/live/tusd-bridge.ts`, `components/live/tusd-bridge.tsx`): Portal Bridge link opens Sepolia→OP Sepolia ETH, then `EthToTusdSwap.swap()` mints tUSD at 1577e6/ETH; quote comes from `GET /api/bridge/quote`. Needs `TUSD_BRIDGE` (`QUICKPAY=live`, `NEXT_PUBLIC_BRIDGE=on`). Not yet tested end to end with a real Portal transfer.
- The camera needs HTTPS or localhost, so test scanning on a phone through a deployed URL. Real camera scanning is untested.
- Demo test codes are plain text (`PAYFI-TEST|...`). The API and live mode reject them.
