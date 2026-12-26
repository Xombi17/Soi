# 08: Security audit of the API

27 Dec, Varad's request. Read every route and library file under `backend/`, plus dependencies, git history, CI and the live API's headers. Checked against Next.js's own guidance (every route handler is a public endpoint: check, validate, limit), Cloudflare's API checklist (the parts that are not about Workers) and Firebase's docs. Not looked at: contracts, frontend code in depth, Vercel project settings, a load test.

## Found
| # | Severity | Finding | Where | Action |
| --- | --- | --- | --- | --- |
| 1 | High | No request limit. One real quote id with invented hashes holds a server and the RPC for up to 20 s a request, as often as anyone likes | `POST /api/settle` | Fix, 08-01 |
| 2 | Medium | No request limit on routes that read the chain or build a dispute | `GET /api/order/:id`, `GET /api/booking/:id`, `POST …/dispute` | Fix |
| 3 | Medium | Every call runs a full chain, Redis and bank check | `/api/health`, `/api/bank/health` | Fix: share one result for 10 s |
| 4 | Medium | Anyone may register and then call the API from their own program. A login says who, not from which app | all guarded routes | Fix: Firebase App Check, behind a switch |
| 5 | Low | Store-only reads have no limit | terms, evidence, payout, seller answer | Fix |
| 6 | Low | API answers lack `nosniff` and a locked-down CSP | all | Fix |
| 7 | Low | `AUTH_REQUIRED` missing in production means "off", silently | `lib/env.ts` | After launch: refuse to run without it, as `CHAIN_MODE` does |
| 8 | Low | A logout or a disabled account is noticed only when its token ends, within an hour | `lib/auth` | Accepted for now |
| 9 | Medium | `main` deploys to production, yet needs no review and no green checks | GitHub settings | Varad decides |
| 10 | Medium | Package alerts, all in the frontend's wallet packages: `ws`, `zod` 3, `es-toolkit`, `decode-uri-component`. None is in the backend | `frontend` | Shreysh, after MetaMask is in |
| 11 | Medium | pnpm 12.8.1 has a critical alert (a malicious package can write outside the store); fixed in 12.10.0 | root `package.json` | Varad decides: shared file |
| 12 | Low | The site has no CSP, and now holds login tokens | `frontend/next.config.ts` | Shreysh |

Findings 1 to 6 are fixed by 08-01 (27 Dec). App Check is built but off: it needs a reCAPTCHA key, `APP_CHECK=on`, `FIREBASE_PROJECT_NUMBER=75691158689` and `FIREBASE_APP_IDS`, and the website has to send the header first.

## Checked and fine
- Tokens: RS256 only, issuer, audience, expiry, key id; forged, unsigned and altered ones refused, also with the real Firebase project.
- Input: every body goes through zod with a 16 KB cap counted while reading; ids are checked before they become store keys.
- Errors: fixed texts. No stack, address, key, QR or token reaches a caller, and logs drop URLs and stored values.
- Money: the server cannot pay twice (lock, chain state, one payout record). Evidence needs the payer's signature, bound to booking, chain, contract and expiry.
- Secrets: none found in git history. The KBank sandbox pair is one the bank publishes. Secrets are compared in constant time; ids come from the system's secure random source.
- Request limits cannot be dodged with a fake address: Vercel overwrites `x-forwarded-for`.
- CORS: exact origins, no wildcard, no cookies. It only guides browsers and is not what protects the API.
