# 06-01 summary: Move USDC

**Status:** built and reviewed, in progress. Waits for one real transfer. Not merged, not deployed.

## Checked
- 86 frontend tests, typecheck, mock and live builds. The mock build has no bridge code.
- Against real Circle data: the checker reads a real completed Optimism to Arbitrum transfer; a second `receiveMessage` of it is refused with "Nonce already used". Both send calls pass simulation.
- In a browser with a simulated wallet and simulated chain answers, balances real: both directions; double tap asks the wallet once; reload while moving resumes and arrives; declining either step; amounts too low, too high, over the balance and malformed; no source ETH; Circle failing to deliver, then "Finish it yourself"; reload before the wallet answered; the "Move USDC" offer on a booking short of USDC. 390 px wide looks right.

## Changed in review
- The arrival link and check use the transaction Circle saw arrive, not its first attempt.

## Not checked
- A real transfer from the app. A phone wallet. Scrolling to `#move` from other pages. The offer on `/pay` and on holding a booking (same component as the one tested).
- A hand-made finish on the real chain. If Circle's fast approval has expired it is refused, and asking Circle for a new one is not built.
- Small transfers lose a visible share to the fee: about 0.08 USDC to Arbitrum, 0.05 to Optimism.

## Next
Run the live build on a laptop with a funded wallet, move 1 USDC to Arbitrum, record both transaction ids here, then open the pull request.
