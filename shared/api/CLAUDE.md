# shared/api (Varad)

`@ethcm/api`: request and response types of spec 3.3. Source only, no build step, no runtime dependencies.

Current facts only. Replace stale lines. Under 60 lines.

## Run and test
- `pnpm --filter @ethcm/api typecheck`
- A Next.js app that imports it must list it in `transpilePackages`.

## Decisions
`account.ts` (profiles, `ACCOUNT_ERROR_CODES`, `APP_NOT_VERIFIED` among them) is outside spec 3.3 and leaves its `ERROR_CODES` alone; the frontend was given these shapes (backend phase `07-FRONTEND.md`).

Field names are the spec's. Where the spec gives no type:
- Quote `thbSatang`, `tokenAmount`, `expiry`: decimal strings.
- Request `thbAmount`, `amountUsdc`: decimal strings in whole units, e.g. "120.50". Floats never carry money.
- Receipt `thb`, `usdc`, `rate` and `rate.thbPerUsdc`: display decimal strings. `spreadBps`: number.
- `serviceTime`, `acceptDeadline`: unix seconds, number. `complaintWindow`: seconds, number.
- `arbitrationCost` and `tx.value`: wei as decimal strings. `disputeId`: decimal string. `ruling`: 0, 1, 2 or 3.
- `GET /api/booking/:id/terms` is typed as a plain string.
- `HealthResponse`: `{ok, chain, contract: Hex | null, mode}`. `contract` is null when no chain client is available.
