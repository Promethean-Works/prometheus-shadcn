// Runs update-app for real: a copy of this template gets new commits, an app made from it
// gets its own, and the update has to bring both together.
//   node --test scripts/update-app.test.mjs     (needs git, pnpm and uv; installs packages)
import assert from "node:assert/strict"
import { execFileSync, spawnSync } from "node:child_process"
import fs from "node:fs"
import os from "node:os"
import path from "node:path"
import { after, before, test } from "node:test"
import { fileURLToPath } from "node:url"

const here = path.join(path.dirname(fileURLToPath(import.meta.url)), "..")
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "update-app-test-"))
const template = path.join(tmp, "template")
const env = {
  ...process.env,
  INIT_CWD: "",
  GIT_AUTHOR_NAME: "test",
  GIT_AUTHOR_EMAIL: "test@localhost",
  GIT_COMMITTER_NAME: "test",
  GIT_COMMITTER_EMAIL: "test@localhost",
}

const git = (dir, ...args) =>
  execFileSync("git", ["-C", dir, ...args], { encoding: "utf8", env }).trim()
const read = (dir, file) => fs.readFileSync(path.join(dir, file), "utf8")
function edit(dir, file, change) {
  fs.writeFileSync(path.join(dir, file), change(read(dir, file)))
}
function commit(dir, message) {
  git(dir, "add", "--all")
  git(dir, "commit", "--quiet", "--no-verify", "--allow-empty", "-m", message)
  return git(dir, "rev-parse", "HEAD")
}
const node = (...args) => spawnSync(process.execPath, args, { encoding: "utf8", env })

function createApp(name, ref) {
  const app = path.join(tmp, name)
  git(template, "checkout", "--quiet", ref)
  const run = node(path.join(template, "scripts/create-app.mjs"), app, "--name", "Notes",
    "--slug", "notes", "--repo", "acme/notes")
  assert.equal(run.status, 0, run.stderr)
  git(template, "checkout", "--quiet", "main")
  commit(app, "init")
  return app
}
const update = (app, ...args) => node(path.join(template, "scripts/update-app.mjs"), app, ...args)

const page = "apps/web/app/(app)/page.tsx"
let start

before(() => {
  execFileSync("git", ["clone", "--quiet", "--no-tags", here, template])
  git(template, "checkout", "--quiet", "-B", "main")
  // Test the scripts as they are now, committed or not.
  for (const script of ["create-app.mjs", "update-app.mjs"]) {
    fs.copyFileSync(path.join(here, "scripts", script), path.join(template, "scripts", script))
  }
  start = commit(template, "start")
})
after(() => fs.rmSync(tmp, { recursive: true, force: true }))

/** A new template commit on top of the start, tagged so it can be named. */
function release(tag, change) {
  git(template, "reset", "--quiet", "--hard", start)
  change(template)
  commit(template, tag)
  git(template, "tag", "--force", tag)
}

test("applies the template's changes and keeps the app's", () => {
  const app = createApp("clean", start)
  edit(app, "apps/server/src/prometheus/db/app_models.py", (t) => `${t}# the app's table\n`)
  const head = commit(app, "app work")
  release("v900.0.0", (t) => {
    edit(t, page, (text) => `${text}// from the template\n`)
    fs.writeFileSync(path.join(t, "apps/web/lib/added.ts"), "export const added = 1\n")
  })

  const run = update(app, "--no-install") // no --to: the newest release
  assert.equal(run.status, 0, run.stderr)
  assert.match(read(app, page), /from the template/)
  assert.ok(fs.existsSync(path.join(app, "apps/web/lib/added.ts")))
  assert.match(read(app, "apps/server/src/prometheus/db/app_models.py"), /the app's table/)
  assert.match(read(app, "apps/server/src/prometheus/app.json"), /"Notes"/)
  assert.equal(JSON.parse(read(app, ".template.json")).commit, git(template, "rev-parse", "v900.0.0"))
  assert.equal(git(app, "branch", "--show-current"), "template-update-v900.0.0")
  assert.equal(git(app, "rev-parse", "HEAD"), head, "nothing is committed")
})

test("leaves a real conflict for the owner to resolve", () => {
  const app = createApp("conflict", start)
  const title = (who) => (text) => text.replace('"use client"', `"use client" // ${who}`)
  edit(app, page, title("the app"))
  commit(app, "app work")
  release("v901.0.0", (t) => edit(t, page, title("the template")))

  const run = update(app, "--to", "v901.0.0")
  assert.equal(run.status, 2, run.stderr + run.stdout)
  assert.match(run.stdout, /Resolve these conflicts:\n {2}apps\/web\/app\/\(app\)\/page\.tsx/)
  assert.match(read(app, page), /<<<<<<< [\s\S]*the app[\s\S]*=======[\s\S]*the template/)
  assert.equal(git(app, "diff", "--name-only", "--diff-filter=U"), page)
})

test("rebuilds lockfiles that both sides changed", () => {
  const app = createApp("locks", start)
  const add = (dir, manifest, name) =>
    edit(dir, manifest, (text) => {
      const pkg = JSON.parse(text)
      pkg.dependencies[name] = "*"
      return `${JSON.stringify(pkg, null, 2)}\n`
    })
  const install = (dir) =>
    execFileSync("pnpm", ["install", "--no-frozen-lockfile"], { cwd: dir, env, stdio: "ignore" })
  add(app, "apps/web/package.json", "is-odd")
  install(app)
  commit(app, "app dependency")
  release("v902.0.0", (t) => {
    add(t, "packages/ui/package.json", "is-number")
    install(t)
  })

  const run = update(app, "--to", "v902.0.0")
  assert.equal(run.status, 0, run.stderr + run.stdout)
  assert.match(run.stdout, /Rebuilt: pnpm-lock\.yaml/)
  const lock = read(app, "pnpm-lock.yaml")
  assert.match(lock, /is-odd/)
  assert.match(lock, /is-number/)
  assert.doesNotMatch(lock, /^<<<<<<< /m)
  execFileSync("pnpm", ["install", "--frozen-lockfile"], { cwd: app, env, stdio: "ignore" })
})

test("refuses what it can't do safely", () => {
  release("v903.0.0", (t) => edit(t, page, (text) => `${text}// later\n`))
  const app = createApp("refuse", "v903.0.0")

  let run = update(app, "--to", start)
  assert.match(run.stderr, /newer than/)
  fs.writeFileSync(path.join(app, "note.txt"), "mine\n")
  run = update(app, "--to", "v903.0.0")
  assert.match(run.stderr, /uncommitted changes/)
  fs.rmSync(path.join(app, "note.txt"))
  fs.rmSync(path.join(app, ".template.json"))
  commit(app, "an app from before the record")
  run = update(app, "--to", "v903.0.0")
  assert.match(run.stderr, /--from/)
  assert.equal(git(app, "branch", "--show-current"), "main")

  run = update(app, "--from", "v903.0.0", "--to", "v903.0.0")
  assert.match(run.stdout, /Already at/)
})
