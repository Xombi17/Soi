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
- Look: `styles/tokens.css` holds all colours, type and motion, and the website will import it. Pillars in `components/light.tsx` light up one per payment step. Orange light means something stopped.
- `lib/qr.ts` reads our own test codes and passes everything else to `@ethcm/qr`. Routes are listed in `ROUTES.md`.
- Money is `bigint` satang and USDC micro-units (`lib/money.ts`). No floating point.
- Receipt references are `DEMO-0001`, counted in memory until the backend issues them.
- `agentRules` and `agentUpgrade` are off in `next.config.ts`, so Next does not write its own AGENTS.md.

## Addresses and URLs
None yet.

## Traps
- Top Up is a mock from the first brief. Spec v4 removed the bridge from scope; the team has not decided whether the tab stays.
- Copy says nothing leaves the wallet. That becomes false when `payPromptPay` is live: change the approval sheet and receipt wording first.
- The camera needs HTTPS or localhost, so test scanning on a phone through a deployed URL. Real camera scanning is untested.
- Test QR codes are plain text (`PAYFI-TEST|...`), not PromptPay payloads. The backend will reject them.
