# 03-03 Task 1: use @ethcm/qr

Done in `a83ace3`. Tasks 2 to 4 are not started. Nothing deployed, no transaction sent.

## What changed
- `backend/lib/qr.ts`: `parseQr` keeps its shape and wraps `parsePromptPay`. Stub deleted.
- `backend/lib/quote.ts`: `qrPayload` is trimmed once, then used for parsing and `qrCommitment`.
- `@ethcm/qr` added to backend dependencies, `transpilePackages` and the lockfile.

## Checks
`pnpm -r typecheck`, `pnpm -r test` (qr 40, frontend 4, backend 410), `pnpm -r build` and `backend/scripts/smoke.sh` (19 checks, 0 failed) all passed.

## Behaviour a client can notice

Old stub and new parser were run on the same inputs.

Now accepted, was `BAD_QR`:
- whitespace around the payload;
- a payload without tag `00`, or with it not first.

Now `BAD_QR`, was accepted:
- tag `30` beside tag `29`;
- two payee ids, an empty one beside a filled one, or an unknown sub-tag in tag `29`;
- a payee id that is not 13 digits (phone, national id) or 15 (e-wallet);
- tag `58` present and not `TH`;
- amounts such as `1.` or over 13 characters;
- a payload over 512 characters.

Other:
- An amount of `0` in the QR was `BAD_QR` after the allowlist check; now it is refused before it, so a QR off the list with amount `0` answers `BAD_QR`, not `NOT_ALLOWED`. The same order applies to every newly refused case.
- Messages: "not an EMVCo QR", "malformed QR field" and "QR names no PromptPay recipient" are gone. Format errors say "malformed QR". Zero in the QR says "invalid amount in QR", not "amount must be above zero". Codes and statuses are unchanged.
- The structure is now checked before the CRC, so a damaged payload may say "malformed QR" where it said the checksum does not match.
- The 512 limit is applied after `createQuote` trims, so a padded payload over 512 passes the backend although `parsePromptPay` on the raw string refuses it.

## Test changes
- `qr.test.ts`: the large amount `90071992547409.93` (17 characters) is now `9999999999.99`.
- `qr.test.ts`: added the demo QR, trimming, the stricter refusals and the fixed messages.
- `quote.test.ts`: added the commitment over the trimmed payload.

## For Shreysh
`parsePromptPay` does not require tag `00` = `01`, which EMVCo makes mandatory and first. The stub did. The allowlist still decides who can be paid. Not changed here: `shared/qr` is his.

## Not verified
No photographed shop QR, no deployed server, no live chain.
