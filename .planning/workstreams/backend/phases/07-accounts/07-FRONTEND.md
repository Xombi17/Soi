# Accounts: what the frontend needs (for Shreysh)

Written 27 Dec by Varad. Login first, then your traveller check, then the wallet, then the app. The backend half is `07-01-PLAN.md`; the shapes below are fixed, so build against them now.

## 0. Before anything else
Run `git merge origin/varad` on your branch. Six files conflict: `app/pay/demo.tsx`, `app/receipt/demo.tsx`, `components/landing.tsx`, `components/soi.tsx`, `components/live/review.tsx`, `components/live/tracking.tsx`. Yours is the new layout, `varad` mostly has shorter wording. Your layout wins; take the new wording where the sentence still exists. Varad will not edit `frontend/` meanwhile.

## 1. Firebase
Project `soi-chiangmai`. Email with password and Google are on; `ethchiangmai.vercel.app` and `localhost` are allowed. Use the `firebase` JS SDK in the browser. These values are public by design, not secrets:

    NEXT_PUBLIC_FIREBASE_API_KEY=AIzaSyCM41DJ6hV29wOkqCjzI5h5w5m8kgkG5n0
    NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=soi-chiangmai.firebaseapp.com
    NEXT_PUBLIC_FIREBASE_PROJECT_ID=soi-chiangmai
    NEXT_PUBLIC_FIREBASE_APP_ID=1:75691158689:web:d913b03168175ffa90d4e0

Passwords go from the browser to Firebase only. Never send one to our API, log it or store it.

## 2. Screens
- `/signup`: email, password (at least 6 characters, as Firebase asks), Google. Then send the verification email.
- `/login`: email, password, Google, "Forgot password".
- Reset: always say "If that address has an account, we sent a link". Never say whether an email is registered, on any screen.
- "Check your email": resend, and "I have verified". After verifying call `user.reload()` and then `getIdToken(true)`: the old token still says unverified.
- Log out, in the wallet. Delete account: `DELETE /api/me` first, then Firebase `deleteUser`.

## 3. Order of the flow
Landing, then sign up or log in, verify email (Google accounts already are), `/verify`, connect wallet, `/wallet`.
- `FirstOpen` sends people to `/verify` before login today. Signed out must go to `/login?next=…` first. Reuse `nextAfter` for `next`, so nobody can be sent to another site.
- Always public: `/`, `/live`, `/demo`, `/receipt`, `/bookings/0x…`, and `/pay?order=…` for a payment that has started. Someone whose login ran out must still finish or refund a payment.
- The main landing button opens `/demo` in the live build. It should enter the app.
- The outcome in `localStorage` belongs to the device. Keep it per account (`soi.traveller-check.<uid>`), or the next person on the phone inherits it.

## 4. Calling the API
Send `Authorization: Bearer <await user.getIdToken()>` from `request()` in `lib/live/api.ts`, to our API only. The SDK renews it. On a 401, ask once for `getIdToken(true)` and retry, then go to `/login`.

| Call | Body | Answer |
| --- | --- | --- |
| `GET /api/me` | none | `Account`; made on the first call |
| `PATCH /api/me` | `{ "name": "Ana" }` | `Account` |
| `PUT /api/me/traveller-check` | `{ "outcome": "approved" }` (or `pending`, `expired`, `mismatch`) | `Account` |
| `DELETE /api/me` | none | 204 |

    type Account = {
      uid: string; email: string | null; emailVerified: boolean; name: string | null;
      travellerCheck: { outcome: TravellerOutcome; checkedAt: number; simulated: true } | null;
      createdAt: number; // unix seconds, as is checkedAt
    }

Errors keep the usual shape, `{ "error": { "code", "message" } }`, with new codes that `isCode` must accept (`ACCOUNT_ERROR_CODES` in `@ethcm/api`):

| Code | HTTP | Do |
| --- | --- | --- |
| `UNAUTHENTICATED` | 401 | Log in |
| `EMAIL_NOT_VERIFIED` | 403 | "Check your email" |
| `INVALID_ACCOUNT` | 400 | Name or outcome refused |
| `BUSY` | 503 or 429 | Try again. Not a reason to log anyone out |

Login will be needed for `POST /api/quote`, `POST /api/booking` and `POST /api/booking/:id/seller`. Everything else stays open: preview, settle, orders, terms, evidence, dispute.

- `/live` asks `POST /api/quote` for a price (`lib/flow/price.ts`). Move it to `POST /api/quote/preview`, or it breaks for visitors.
- The traveller check is reported by the phone, so the server cannot vouch for it. Never treat it as proof, and never send photos, the name on the form or the dates.

## 5. MetaMask
Use wagmi's `metaMask` connector (`wagmi/connectors`) with `@metamask/connect-evm@^2.1.0`. On a phone it opens the MetaMask app and keeps the session in our page. No WalletConnect id is needed. `pnpm-workspace.yaml` already refuses the install script it brings (`protobufjs`), which would otherwise stop `pnpm install`.
- `ConnectSheet` in `components/live/connect.tsx` lists only injected wallets and WalletConnect, so add id `metaMaskSDK`. Hide it where the MetaMask extension or MetaMask's own browser is found, or it shows twice.
- Pass `dapp: { name, url }` and `analytics: { enabled: false }`.
- Do not use `link.metamask.io/dapp/…`: it reopens the site inside MetaMask, without the login.

## 6. Not yours, not now
The Android app (Capacitor) comes after this works on the website. Google sign-in needs a native plugin there, so keep the Google call in one function.

## Done means
On a phone browser: sign up, verify, check, connect MetaMask, pay the test shop, open the receipt, log out, log in as someone else and see nothing of the first person's.
The API's switch (`AUTH_REQUIRED`) stays off until your screens are live, so nothing breaks in between.
