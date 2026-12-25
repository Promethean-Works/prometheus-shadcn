# Plan: bring template changes into apps

Status: steps 1 to 3 are built; the rest is proposed.

## Goal

An app made with `create-app` can take later fixes and features from the template, keeping
its own changes. Conflicts show up as ordinary git conflicts.

## Approach

Run from a template checkout:

```sh
pnpm update-app ../notes            # to the newest release
pnpm update-app ../notes --to v0.3.0
```

1. Each app records where it came from in `.template.json`: the template repo and commit.
2. `update-app` checks out that commit and the target release, and runs **each version's own**
   `create-app` with the app's name, slug, repo, description and features. The result is two
   clean copies of the app: as it was generated, and as it would be generated now.
3. It stores both copies as commits in the app's repository, the new one on top of the old,
   and runs `git cherry-pick --no-commit` of the new one on a new branch.
4. A lockfile or the API client that both sides changed is rebuilt rather than merged: the
   app's is kept and brought up to date (`pnpm install`, `uv lock`, `pnpm gen:api`), writes the new commit to `.template.json`, and leaves the result for
   review. It never commits or pushes.

The renaming is done by `create-app` on both sides, so it never appears as a change. No shared
git history is needed, so squash merges in an app don't break later updates.

### Tried

v0.1.1 to the `reset-password` branch, on a generated app with its own edits to the
dashboard page, `app.json` and README: `git merge-tree` merged it with no conflicts and kept
the edits. Not tried: a real conflict, `cherry-pick`, or regenerating the lockfiles.

### Not chosen

| Option | Why not |
|---|---|
| Add the template as a git remote and merge | No shared history, and every renamed line conflicts |
| Copier or a similar tool | Needs placeholders in the source, so the template stops running as an app |
| Publish the shared code as packages | A large restructure; worth another look once several apps exist |

## What has to change first

Do these before an app adds its own code, because they are hard to change afterwards.

1. **Migrations (done).** Template and app would both add `0010_…` on top of `0009`, giving
   Alembic two heads, and `upgrade head` then fails. Apps have their own folder and branch
   (`db/app_migrations`) and their own models (`db/app_models.py`).
2. **Translations (done).** Apps put their strings in `apps/web/app-locales`, merged over
   the template's.

## Steps

One pull request each.

1. The migration branch, separate models and separate translation files (done).
2. `create-app` writes `.template.json`, warns when the template has uncommitted changes or
   an unmerged commit, and skips `docs/plans/` (done).
3. `update-app`, with `--from <ref>` for apps made before step 2 (done, with tests for a clean
   update, a conflict and both sides changing a lockfile).
4. A CI job: generate from the last release, edit the app, update to the pull request's code,
   then run the app's checks. This catches template changes that apps can't take.
5. Release notes that list anything an app owner has to do by hand.

## Limits

- Updates go to released tags, so a fix reaches apps only after a release.
- `create-app`'s options must stay backwards compatible, since old versions of it are run.
- An app that rewrote a file the template keeps changing will resolve that conflict each time.

## To decide

- Should apps be told about new template releases, for example by a scheduled workflow that
  opens a pull request? Suggested: not until `update-app` has been used by hand a few times.
