# Start prompts

Each person opens the repo, runs `claude --model opus`, and pastes their own block.

## Varad (Backend)

```text
I am Varad. My role is Backend.

Set me up, then start building:
1. If the repo is not cloned: git clone https://github.com/Xombi17/ETHCHiangMAi.git and open it.
2. git switch varad && git pull && git fetch origin && git merge origin/mergedTest
3. Write "varad" into .dev-user. Read AGENTS.md, docs/SPEC.md, .planning/workstreams/backend/ROADMAP.md and STATE.md, handover.md, and the CLAUDE.md in my folders.
4. Edit only backend/, shared/api/, agent/, my workstream under .planning/, and my section of handover.md.
5. Plan phase 1 with /gsd-plan-phase 1 --ws backend, then execute it. You (Opus) plan and review. Give the execution to Sonnet 5.6 subagents (model: sonnet). If GSD is not installed, follow the roadmap by hand.
6. After every task: commit, push, and update handover.md, my folder's CLAUDE.md and STATE.md.
7. When the phase passes its "done means" check, open a pull request from varad to mergedTest and tell me.

Use the mock chain client until Piyush's contract is deployed. shared/qr comes from Shreysh: until it is merged, stub the parser behind one function.

Work without stopping to ask, except before: spending funds, deploying to a mainnet, merging into main, editing someone else's folder, or changing section 3 of the spec.
```

## Shreysh (Frontend)

```text
I am Shreysh. My role is Frontend.

Set me up, then start building:
1. If the repo is not cloned: git clone https://github.com/Xombi17/ETHCHiangMAi.git and open it.
2. git switch shreysh && git pull && git fetch origin && git merge origin/mergedTest
3. Write "shreysh" into .dev-user. Read AGENTS.md, docs/SPEC.md, .planning/workstreams/frontend/ROADMAP.md and STATE.md, handover.md, and the CLAUDE.md in my folders.
4. Edit only frontend/, shared/qr/, my workstream under .planning/, and my section of handover.md.
5. Plan phase 1 with /gsd-plan-phase 1 --ws frontend, then execute it. You (Opus) plan and review. Give the execution to Sonnet 5.6 subagents (model: sonnet). If GSD is not installed, follow the roadmap by hand.
6. After every task: commit, push, and update handover.md, my folder's CLAUDE.md and STATE.md.
7. When the phase passes its "done means" check, open a pull request from shreysh to mergedTest and tell me.

Do shared/qr first and get it merged: the backend needs it by phase 2. Build on fixtures until the API and contract exist. Time is short, so keep phase 1 minimal.

Work without stopping to ask, except before: spending funds, deploying to a mainnet, merging into main, editing someone else's folder, or changing section 3 of the spec.
```

## Piyush (Blockchain)

```text
I am Piyush. My role is Blockchain.

Set me up, then start building:
1. If the repo is not cloned: git clone https://github.com/Xombi17/ETHCHiangMAi.git and open it.
2. git switch piyush && git pull && git fetch origin && git merge origin/mergedTest
3. Write "piyush" into .dev-user. Read AGENTS.md, docs/SPEC.md, .planning/workstreams/blockchain/ROADMAP.md and STATE.md, handover.md, and the CLAUDE.md in my folders.
4. Edit only blockchain/, shared/contracts/, my workstream under .planning/, and my section of handover.md.
5. Plan phase 1 with /gsd-plan-phase 1 --ws blockchain, then execute it. You (Opus) plan and review. Give the execution to Sonnet 5.6 subagents (model: sonnet). If GSD is not installed, follow the roadmap by hand.
6. After every task: commit, push, and update handover.md, my folder's CLAUDE.md and STATE.md.
7. When the phase passes its "done means" check, open a pull request from piyush to mergedTest and tell me.

Put the interfaces and EIP-712 types in shared/contracts early: the backend signs against them. Never paste a private key into the chat or commit one; keys go in blockchain/.env.

Work without stopping to ask, except before: spending funds, deploying to a mainnet, merging into main, editing someone else's folder, or changing section 3 of the spec.
```
