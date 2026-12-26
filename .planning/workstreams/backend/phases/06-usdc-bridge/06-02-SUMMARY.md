# 06-02 and 06-03 summary: seller agent, wording, demo order

**Status:** merged (#66, #67) and deployed on 26 Dec with both switches off. The seller agent has never sent a real accept.

## Checked
- 663 backend, 117 frontend, 50 agent, 40 QR and 12 contract-package tests; both typechecks; `smoke.sh` 26 of 26; frontend builds: demo, live with the bridge off (no bridge code inside), live with it on.
- In a browser with a simulated wallet and simulated agent answers: asked, waiting, accepted once the chain says so, refused with reasons, agent off falls back to the old screen, text from the API shown as text.
- With the real API, read-only: the ruling page of dispute 265 shows the claim and the ruling transaction; `/demo` loads all parts in the new order, nothing overflows.
- On chain: `0x2453…d8C6` cast every vote in 260, 261, 262 and 265.
- Pull request 55 (Shreysh) is merged into this branch: tests and builds pass.

## Changed in review
- Seller limit 20 a minute, since the page asks every 4 s. A refused booking no longer says it waits for the seller. Transaction rows are compact, with an icon to copy.

## Not checked
- A real accept, real Redis and Vercel timing. The buyer agent against the seller agent.
- `/live` looks broken in Obscura, which lacks some CSS; look at it in Chrome.
- Camera, WalletConnect and phone wallets.

## To switch things on (Varad)
- `SELLER_AGENT_KEY` on the Vercel project `ethchiangmai-api`: the test seller's key, address `0x8D4e6059DCF8c3773c353c30F9b1c0AE5f98e795`. It had about 0.00099 ETH on Arbitrum Sepolia. Redeploy. Unset it to switch the agent off.
- `NEXT_PUBLIC_BRIDGE=on` on the Vercel project `ethchiangmai`, after one real transfer. Redeploy.
