// Brings template changes into an app made with create-app:
//   pnpm update-app ../notes                  # to the newest release
//   pnpm update-app ../notes --to v0.3.0      # or any commit of this template
// Optional: --from <ref> for an app without .template.json, --no-install to skip regenerating
// lockfiles and the API client.
//
// The app is generated twice, from the template commit it has and from the new one, each by
// that version's own create-app, so renaming never shows up as a change. The difference is
// applied to a new branch of the app. Nothing is committed or pushed.
import { execFileSync, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..")
const record = ".template.json"
const identity = "apps/server/src/prometheus/app.json"
// Written by tools: when the app and the template both changed one, it is rebuilt, not merged.
const generated = [
  "pnpm-lock.yaml",
  "apps/server/uv.lock",
  "packages/api-client/openapi.json",
  "packages/api-client/src/schema.d.ts",
]

class Failure extends Error {}
const fail = (message) => {
  throw new Failure(message)
}

function git(dir, args, env) {
  return execFileSync("git", ["-C", dir, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, ...env },
    maxBuffer: 1 << 28,
  }).trim()
}
/** git, for questions whose answer may be "no". */
function ask(dir, ...args) {
  try {
    return git(dir, args)
  } catch {
    return null
  }
}

function newestRelease() {
  ask(root, "fetch", "--quiet", "--tags", "origin")
  return git(root, ["tag", "--list", "v*", "--sort=-v:refname"])
    .split("\n")
    .find((tag) => /^v\d+\.\d+\.\d+$/.test(tag))
}

/** The app as the template at `commit` would create it, in `out`. */
function generate(commit, app, out) {
  const source = `${out}-template`
  git(root, ["worktree", "add", "--quiet", "--detach", source, commit])
  try {
    // The app may have features of its own, or ones this version doesn't have yet.
    const has = (feature) =>
      fs.existsSync(path.join(source, "apps/server/src/prometheus/features", `${feature}.py`))
    const run = spawnSync(
      process.execPath,
      [
        path.join(source, "scripts/create-app.mjs"),
        out,
        "--name", app.name,
        "--slug", app.slug,
        "--repo", app.repo,
        "--description", app.description,
        "--features", app.features.filter(has).join(","),
      ],
      { encoding: "utf8", env: { ...process.env, INIT_CWD: "" } }
    )
    if (run.status !== 0) fail(`create-app of ${commit.slice(0, 7)} failed:\n${run.stderr}`)
  } finally {
    git(root, ["worktree", "remove", "--force", source])
  }
}

/** "mode sha" of a file in a tree or commit, or null. */
function entry(app, tree, file) {
  const line = ask(app, "ls-tree", tree, "--", file)
  if (!line) return null
  const [mode, , sha] = line.split(/\s+/)
  return `${mode} ${sha}`
}

/** Stores a generated folder in the app's repository, as a tree. */
function writeTree(app, folder, index) {
  const gitDir = git(app, ["rev-parse", "--absolute-git-dir"])
  const env = { GIT_INDEX_FILE: index }
  const at = [`--git-dir=${gitDir}`, `--work-tree=${folder}`]
  git(folder, [...at, "add", "--all", "--force"], env)
  return git(folder, [...at, "write-tree"], env)
}

/** `tree` with `file` as it is in `other`, so that file shows no change between the two. */
function takeFrom(app, tree, other, file, index) {
  const env = { GIT_INDEX_FILE: index }
  git(app, ["read-tree", tree], env)
  const wanted = entry(app, other, file)
  if (wanted) {
    const [mode, sha] = wanted.split(" ")
    git(app, ["update-index", "--add", "--cacheinfo", `${mode},${sha},${file}`], env)
  } else {
    git(app, ["update-index", "--force-remove", file], env)
  }
  return git(app, ["write-tree"], env)
}

function commitTree(app, tree, message, parent) {
  const who = "update-app"
  return git(app, ["commit-tree", tree, "-m", message, ...(parent ? ["-p", parent] : [])], {
    GIT_AUTHOR_NAME: who,
    GIT_AUTHOR_EMAIL: `${who}@localhost`,
    GIT_COMMITTER_NAME: who,
    GIT_COMMITTER_EMAIL: `${who}@localhost`,
  })
}

function regenerate(app, files) {
  const env = { ...process.env }
  delete env.VIRTUAL_ENV // uv would warn that it isn't the app's
  const steps = [
    ["pnpm", ["install", "--no-frozen-lockfile"], app],
    ["uv", ["lock"], path.join(app, "apps/server")],
    ["pnpm", ["gen:api"], app],
  ]
  for (const [command, args, cwd] of steps) {
    console.log(`\n$ ${command} ${args.join(" ")}`)
    const run = spawnSync(command, args, { cwd, env, stdio: "inherit" })
    if (run.status !== 0) {
      console.error(`update-app: that failed. Fix it, then run it and the rest yourself.`)
      return false
    }
  }
  if (files.length) console.log(`\nRebuilt: ${files.join(", ")}`)
  return true
}

function main() {
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      to: { type: "string" },
      from: { type: "string" },
      "no-install": { type: "boolean" },
    },
  })
  if (positionals.length !== 1) {
    fail("usage: pnpm update-app <app folder> [--to <ref>] [--from <ref>] [--no-install]")
  }
  // pnpm runs scripts from the repo root: resolve against where the user was.
  const app = path.resolve(process.env.INIT_CWD || process.cwd(), positionals[0])

  const top = fs.existsSync(app) ? ask(app, "rev-parse", "--show-toplevel") : null
  if (!top || fs.realpathSync(top) !== fs.realpathSync(app)) fail(`${app} isn't a git repository`)
  if (!ask(app, "rev-parse", "--verify", "HEAD")) fail("commit the app first")
  if (git(app, ["status", "--porcelain"])) fail("the app has uncommitted changes")
  if (!fs.existsSync(path.join(app, identity))) fail(`${app} has no ${identity}`)
  const identityNow = JSON.parse(fs.readFileSync(path.join(app, identity), "utf8"))

  const recorded = fs.existsSync(path.join(app, record))
    ? JSON.parse(fs.readFileSync(path.join(app, record), "utf8"))
    : null
  const fromRef = values.from ?? recorded?.commit
  if (!fromRef) {
    fail(`the app has no ${record}: name the template version it was made from with --from`)
  }
  const toRef = values.to ?? newestRelease() ?? fail("there is no release: use --to")
  const commitOf = (ref) =>
    ask(root, "rev-parse", "--verify", "--quiet", `${ref}^{commit}`) ??
    fail(`${ref} isn't a commit of this template (try: git fetch --tags)`)
  const from = commitOf(fromRef)
  const to = commitOf(toRef)
  const label = /^[0-9a-f]{40}$/.test(toRef) ? to.slice(0, 7) : toRef.replaceAll(/[^\w.-]/g, "-")

  if (from === to) return console.log(`Already at ${toRef}.`)
  if (ask(root, "merge-base", "--is-ancestor", to, from) !== null) {
    // Going on would take features away.
    fail(`the app is newer than ${toRef}. Wait for a release, or use --to origin/main`)
  }

  const branch = `template-update-${label}`
  if (ask(app, "rev-parse", "--verify", "--quiet", `refs/heads/${branch}`)) {
    fail(`the app already has a branch ${branch}`)
  }

  const work = fs.mkdtempSync(path.join(os.tmpdir(), "update-app-"))
  let conflicts, rebuild
  try {
    console.log(`Generating ${identityNow.name} from ${from.slice(0, 7)} and ${to.slice(0, 7)}...`)
    generate(from, identityNow, path.join(work, "old"))
    generate(to, identityNow, path.join(work, "new"))
    const index = path.join(work, "index")
    const base = writeTree(app, path.join(work, "old"), `${index}-old`)
    let next = writeTree(app, path.join(work, "new"), `${index}-new`)

    rebuild = generated.filter((file) => {
      const [was, is, ours] = [base, next, "HEAD"].map((tree) => entry(app, tree, file))
      return was !== is && was !== ours && is !== ours
    })
    // The record is written below, so it never conflicts.
    for (const file of [...rebuild, record]) {
      next = takeFrom(app, next, base, file, `${index}-new`)
    }

    const baseCommit = commitTree(app, base, `template ${from.slice(0, 7)}`)
    const change = commitTree(app, next, `template ${label}`, baseCommit)

    const before = ask(app, "symbolic-ref", "--short", "HEAD") ?? git(app, ["rev-parse", "HEAD"])
    git(app, ["switch", "--quiet", "--create", branch])
    const pick = spawnSync(
      "git",
      ["-C", app, "cherry-pick", "--no-commit", "--allow-empty", change],
      { encoding: "utf8" }
    )
    conflicts = git(app, ["diff", "--name-only", "--diff-filter=U"]).split("\n").filter(Boolean)
    if (pick.status !== 0 && !conflicts.length) {
      git(app, ["switch", "--quiet", before])
      git(app, ["branch", "--quiet", "-D", branch])
      fail(`git couldn't apply the changes:\n${pick.stderr}`)
    }
  } finally {
    fs.rmSync(work, { recursive: true, force: true })
  }

  const repo = recorded?.repo ?? JSON.parse(git(root, ["show", `${to}:${identity}`])).repo
  fs.writeFileSync(path.join(app, record), `${JSON.stringify({ repo, commit: to }, null, 2)}\n`)
  git(app, ["add", record])

  console.log(`\nTemplate ${label} is applied on branch ${branch}. Nothing is committed.`)
  const byHand = "pnpm install --no-frozen-lockfile && (cd apps/server && uv lock) && pnpm gen:api"
  if (conflicts.length) {
    console.log(`\nResolve these conflicts:\n${conflicts.map((f) => `  ${f}`).join("\n")}`)
    console.log(`\nThen run: ${byHand}`)
    process.exitCode = 2
  } else if (values["no-install"]) {
    console.log(`Before committing, run: ${byHand}`)
  } else if (!regenerate(app, rebuild)) {
    process.exitCode = 1
  }
  if (rebuild.includes("pnpm-lock.yaml") || rebuild.includes("apps/server/uv.lock")) {
    console.log(
      "\nThe app and the template both changed a lockfile. The app's is kept, to be brought up to " +
        "date with the manifests, so version bumps the template made only in its lockfile are left out."
    )
  }
}

try {
  main()
} catch (error) {
  if (!(error instanceof Failure)) throw error
  console.error(`update-app: ${error.message}`)
  process.exitCode = 1
}
