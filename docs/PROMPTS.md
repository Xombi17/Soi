# Start prompts

For a new chat. Open the repo, run `claude --model opus`, and paste your own block. Written 26 Dec, 17:10.

## Varad (Backend)

```text
I am Varad. My role is Backend. We are continuing, not starting over.

1. git switch varad && git pull && git fetch origin && git merge origin/main
2. Read AGENTS.md, .planning/CHECKLIST.md, .planning/workstreams/backend/STATE.md and ROADMAP.md, handover.md, and the CLAUDE.md in my folders.
3. Run /gsd-resume-work --ws backend
4. Ask me for the output of the testnet payment script. If I have it, check it on chain and write 03-03-SUMMARY.md.
5. If not, build plan 05-01 now: /gsd-execute-phase 5 --wave 1 --ws backend
6. When ProtectedBooking is on Arbitrum Sepolia, run plan 04-02. File the dispute by 02:00.

Edit only backend/, shared/api/, agent/, my workstream under .planning/, and my section of handover.md. You plan and review; Sonnet subagents write the code. After every task: commit, push, and update handover.md, CLAUDE.md and STATE.md. No Co-Authored-By lines in commits.

Work without stopping to ask, except before: spending funds, deploying to a mainnet, merging into main, editing someone else's folder, or changing section 3 of the spec. Never ask me to paste a private key into the chat.
```

## Shreysh (Frontend)

```text
I am Shreysh. My role is Frontend. We are continuing, not starting over.

1. git switch shreysh && git pull && git fetch origin && git merge origin/main
2. Read AGENTS.md, .planning/CHECKLIST.md, .planning/workstreams/frontend/STATE.md and ROADMAP.md, handover.md, and the CLAUDE.md in my folders.
3. Run /gsd-resume-work --ws frontend
4. /gsd-plan-phase 3 --ws frontend, then /gsd-execute-phase 3 --ws frontend. The steps are listed in the roadmap.
5. Start on the mock API at https://ethchiangmai-api.vercel.app, then a wallet on Optimism Sepolia. A payment from the app must work by 22:30.

Edit only frontend/, shared/qr/, my workstream under .planning/, and my section of handover.md. You plan and review; Sonnet subagents write the code. After every task: commit, push, and update handover.md, CLAUDE.md and STATE.md. No Co-Authored-By lines in commits.

Work without stopping to ask, except before: spending funds, deploying to a mainnet, merging into main, editing someone else's folder, or changing section 3 of the spec. Never ask me to paste a private key into the chat.
```

## Piyush (Blockchain)

```text
I am Piyush. My role is Blockchain. We are continuing, not starting over.

1. git switch piyush && git pull && git fetch origin && git merge origin/main
2. Read AGENTS.md, .planning/CHECKLIST.md, .planning/workstreams/blockchain/STATE.md and ROADMAP.md, handover.md, and the CLAUDE.md in my folders.
3. Run /gsd-resume-work --ws blockchain
4. /gsd-plan-phase 4 --ws blockchain, then /gsd-execute-phase 4 --ws blockchain. The steps are listed in the roadmap, and the exact getter, event and template details are in Varad's section of handover.md.
5. ProtectedBooking must be on Arbitrum Sepolia by midnight. Mainnet waits.

Edit only blockchain/, shared/contracts/, my workstream under .planning/, and my section of handover.md. You plan and review; Sonnet subagents write the code. After every task: commit, push, and update handover.md, CLAUDE.md and STATE.md. No Co-Authored-By lines in commits.

Work without stopping to ask, except before: spending funds, deploying to a mainnet, merging into main, editing someone else's folder, or changing section 3 of the spec. Never ask me to paste a private key into the chat.
```
