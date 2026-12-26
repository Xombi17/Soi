# shared/qr (Shreysh)

`@ethcm/qr`: the one PromptPay parser for both apps. Spec 3.3. No dependencies.

## Run and test
From the repo root: `pnpm --filter @ethcm/qr test`.

## Use it
1. Add `"@ethcm/qr": "workspace:*"` to `dependencies`.
2. In a Next app, add `"@ethcm/qr"` to `transpilePackages` in `next.config.ts`.
3. `import { parsePromptPay } from "@ethcm/qr"`.

The result is a union on `ok`:
- `ok: true`: `target` (`type` is `phone`, `nationalId` or `ewallet`; `value` is the raw digits), `maskedId`, `amountSatang` (`bigint`, or `null` when the code has no amount), `dynamic`.
- `ok: false`: `code: "BAD_QR"` and `reason`, one of `format`, `crc`, `not-promptpay`, `currency`, `amount`.

It returns a result for any input and does not throw.

## Decisions
- Source ships with no build step, so only erasable TypeScript (no enum, namespace or parameter properties).
- Tag 29 only. A code that also carries tag 30 (bill payment) is rejected. So is any sub-tag in tag 29 beside the AID and one payee id.
- The error code is the spec's `BAD_QR`.

## Traps
- `amountSatang` is a `bigint`: `JSON.stringify` throws unless you convert it to a string first.
- `target.value` is a phone number or national id. Never log it or return it to a client; use `maskedId`.
- A valid parse is not an allowlist check. A CRC is not a signature, so the server's allowlist decides who can be paid.
- The tests use published library vectors. No photographed shop code has been tested yet.
