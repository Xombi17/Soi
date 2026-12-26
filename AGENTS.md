# Rules for every agent in this repo

## 1. First: find out who you are working for

Do this before any other work, in every new session.

1. Read `.dev-user` in the repo root (local, ignored by git). If it names a person in the table, say in one line who you are working with and their role, then continue.
2. If it is missing, ask two questions and wait: **"What user are you?"** and **"What is your role?"**
3. Check the answer against the table. If it does not match, stop and ask. Then write the name (`varad`, `shreysh` or `piyush`) into `.dev-user`.
4. Check `git branch --show-current` equals that person's branch. If not, say so and ask before switching.

| User | Role | Branch | GSD workstream | May edit |
| --- | --- | --- | --- | --- |
| Varad | Backend | `varad` | `backend` | `backend/`, `shared/api/`, `agent/` |
| Shreysh | Frontend | `shreysh` | `frontend` | `frontend/`, `shared/qr/` |
| Piyush | Blockchain | `piyush` | `blockchain` | `blockchain/`, `shared/contracts/` |

## 2. Then load context

1. `docs/SPEC.md`: the only spec.
2. `.planning/workstreams/<workstream>/ROADMAP.md` and `STATE.md`: your phases and where you stopped.
3. `handover.md`: notes from the others.

## 3. Boundaries

- Edit only your folders, your workstream under `.planning/`, and your section of `handover.md`.
- Need a change in someone else's folder? Do not make it. Write the request under your section in `handover.md` and tell the user.
- Section 3 of the spec (interfaces) changes only when all three people agree.
- Shared files (`CLAUDE.md`, `AGENTS.md`, `docs/SPEC.md`, root `package.json`, `.gitignore`, `pnpm-workspace.yaml`): change only when the user asks, in a separate small pull request.
- If another role's work is not ready, use the mock described in the spec. Do not write it for them.

## 4. Workflow (GSD)

- Always name your workstream: `/gsd-plan-phase 1 --ws <workstream>`, then `/gsd-execute-phase 1 --ws <workstream>`. Resume with `/gsd-resume-work --ws <workstream>`.
- If GSD is not installed, follow your `ROADMAP.md` by hand and keep `STATE.md` current.
- At the end of a phase: run its "done means" check, update `STATE.md` and `handover.md`, commit, push.
- Work autonomously inside your folders. Ask before deploying to a mainnet, spending funds or merging into `main`.

## 5. Git

- Start each phase with `git fetch origin && git merge origin/main`.
- Merge path, one person at a time: your branch → PR → `mergedTest` → test → PR → `main`.
- Merge commits only. No rebase, squash or force-push. Never commit to `main`.
- Details: `CONTRIBUTING.md`.

## 6. Safety

- Never commit keys, seed phrases or `.env` files.
- Receipts always say "SIMULATED: no money was sent" and use `DEMO-` references. No bank names, logos or Mini-QR.
- Quotes and bookings accept only the team's allowlisted QR codes and sellers.
- Do not claim something works until you have run it.

## 7. Comments and writing

- Comment only what the code cannot say: why, not what. No narration or banner comments.
- Do not reformat or rename code outside your task.
