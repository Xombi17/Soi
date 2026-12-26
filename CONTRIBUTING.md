# How we work

## Daily loop

1. Get the latest stable code into your branch:
   ```bash
   git switch <yourname>
   git pull
   git fetch origin
   git merge origin/main
   ```
2. Work and commit in small steps. Push often.
3. Update your section in [handover.md](handover.md).
4. Open a pull request from your branch into `mergedTest`.
5. Test on `mergedTest`.
6. When it works, open a pull request from `mergedTest` into `main`.
7. After `main` changes, everyone repeats step 1.

## Rules

- Never commit directly to `main`.
- Use **merge commits** only. Do not squash or rebase between these branches: it makes the same conflicts come back.
- Never force-push `main` or `mergedTest`.
- Merge at least every few hours. Small merges are easier than one large merge at night.
- Fix a problem found on `mergedTest` in your own branch, then merge again. This keeps the branches in step.

## Avoiding conflicts

- Stay inside the folder you are working on. Tell the others before editing someone else's.
- Agree changes to `shared/` with the team, and merge them to `main` early.
- If `pnpm-lock.yaml` conflicts, do not edit it by hand. Run:
  ```bash
  git checkout --theirs pnpm-lock.yaml && pnpm install && git add pnpm-lock.yaml
  ```

## Secrets

- Never commit private keys, seed phrases or API keys.
- Real values go in `.env` or `.env.local` (ignored by git). Commit only `.env.example` with empty values.
- If a secret is committed, treat it as stolen: move any funds and replace the key. Deleting the commit is not enough.
