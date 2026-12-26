# 06-04 summary: the Move USDC page and a clean Top up

**Status:** built, reviewed, on `phase6`. Not deployed. Still no real transfer.

## Checked
- 120 frontend tests, typecheck, three builds (bridge code only in the build that has it on; `/move` is 404 without it).
- Browser with a simulated wallet, real balances: too low, too high, over the balance, malformed, wrong network, allow, move, double tap asks once, journey, arrived, declined keeps the amount, flip, empty wallet. Seen at 1440, 1024, 390 and 320 px; `/top-up` at 1440 and 390.

## Changed in review
- A fee already shown holds while it still covers Circle's advised (`med`) fee. Before, a rise of a fraction of a cent blocked the move.
- The arriving amount shows two decimals, rounded down; the exact one is in its `title`.
- It no longer says "You sent" while the wallet is still asking. No landmarks behind these two pages.

## Not checked
- A real transfer, a phone wallet, a screen reader. "Finish it yourself" and "Stop looking" were tested on the old layout, with the same logic.
