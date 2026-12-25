// Creates a new app from this template:
//   pnpm create-app ../notes --name Notes --slug notes --repo acme/notes
// Optional: --description "..." and --features assistant,updates (default: all; "" for none).
//
// Copies the files git tracks, writes the new app's identity into them and records in
// .template.json which template commit they came from, for later updates. The server's
// Python package stays `prometheus`, so later template changes are easy to bring over.
import { execFileSync } from "node:child_process"
import fs from "node:fs"
import path from "node:path"
import { fileURLToPath } from "node:url"
import { parseArgs } from "node:util"

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..")
const identity = "apps/server/src/prometheus/app.json"
// The template's own website, and what only makes sense for the template.
const skip = [
  "site/",
  "docs/plans/",
  "scripts/create-app.mjs",
  "scripts/update-app.mjs",
  "scripts/update-app.test.mjs",
  ".github/workflows/template.yml",
  "README.md",
]

function fail(message) {
  console.error(`create-app: ${message}`)
  process.exit(1)
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    name: { type: "string" },
    slug: { type: "string" },
    repo: { type: "string" },
    description: { type: "string" },
    features: { type: "string" },
  },
})
const [target] = positionals
const { name, slug, repo } = values
if (!target || !name?.trim() || !slug || !repo) {
  fail("usage: pnpm create-app <folder> --name <name> --slug <slug> --repo <owner/name>")
}
if (!/^[a-z][a-z0-9-]*$/.test(slug)) {
  fail("--slug must be lowercase letters, digits and dashes, starting with a letter")
}
if (!/^[\w.-]+\/[\w.-]+$/.test(repo)) fail("--repo must look like owner/name")

const read = (file) => fs.readFileSync(path.join(root, file), "utf8")
const available = fs
  .readdirSync(path.join(root, "apps/server/src/prometheus/features"))
  .filter((f) => f.endsWith(".py") && f !== "__init__.py")
  .map((f) => f.slice(0, -3))
const features =
  values.features === undefined
    ? JSON.parse(read(identity)).features
    : values.features.split(",").map((f) => f.trim()).filter(Boolean)
const unknown = features.filter((f) => !available.includes(f))
if (unknown.length) {
  fail(`unknown feature ${unknown.join(", ")} (there is: ${available.join(", ")})`)
}

// pnpm runs scripts from the repo root: resolve against where the user was.
const out = path.resolve(process.env.INIT_CWD ?? process.cwd(), target)
if (fs.existsSync(out) && fs.readdirSync(out).length) fail(`${out} isn't empty`)

const description = values.description ?? `${name.trim()} admin app`
const prefix = slug.toUpperCase().replaceAll("-", "_")

const git = (...args) =>
  execFileSync("git", args, { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] })

// Read before copying: a later update regenerates the app from this commit.
const template = { repo: JSON.parse(read(identity)).repo, commit: git("rev-parse", "HEAD").trim() }
const warn = (message) => console.warn(`create-app: warning: ${message}`)
if (git("status", "--porcelain", "--untracked-files=no").trim()) {
  warn("the template has uncommitted changes. They are copied, but a later update won't know them")
}
try {
  git("merge-base", "--is-ancestor", "HEAD", "origin/main")
} catch (error) {
  // 1 means "not an ancestor"; anything else, that there is no origin/main to compare with.
  if (error.status === 1) {
    warn("this commit isn't on origin/main. A later update fails if the commit is gone")
  }
}

const tracked = git("ls-files", "-z")
  .split("\0")
  .filter((file) => file && !skip.some((s) => file === s || (s.endsWith("/") && file.startsWith(s))))
for (const file of tracked) {
  const to = path.join(out, file)
  fs.mkdirSync(path.dirname(to), { recursive: true })
  fs.copyFileSync(path.join(root, file), to)
}

function edit(file, change) {
  const full = path.join(out, file)
  fs.writeFileSync(full, change(fs.readFileSync(full, "utf8")))
}
const editJson = (file, change) =>
  edit(file, (text) => {
    const data = JSON.parse(text)
    change(data)
    return `${JSON.stringify(data, null, 2)}\n`
  })
/** The server's command and its environment variables are named after the slug. */
const commands = (text) =>
  text
    .replaceAll("uv run prometheus ", `uv run ${slug} `)
    .replace(/^prometheus serve/gm, `${slug} serve`)
    .replaceAll("`prometheus serve`", `\`${slug} serve\``)
    .replaceAll("PROMETHEUS_", `${prefix}_`)
    .replaceAll(".local/share/prometheus", `.local/share/${slug}`)
    .replace(/\bPrometheus\b/g, () => name.trim())

fs.writeFileSync(path.join(out, ".template.json"), `${JSON.stringify(template, null, 2)}\n`)

editJson(identity, (app) => Object.assign(app, { name: name.trim(), slug, description, repo, features }))
editJson("package.json", (pkg) => {
  Object.assign(pkg, { name: slug, description })
  delete pkg.scripts["create-app"]
  delete pkg.scripts["update-app"]
  pkg.scripts["gen:api"] = commands(pkg.scripts["gen:api"])
})
// Edited as text: rewriting the JSON would turn numbers like 10000.0 into 10000, and the
// generated client would look out of date.
edit("packages/api-client/openapi.json", (text) =>
  text.replace(/("info": \{\s*"title": )"[^"]*"/, (_, start) => start + JSON.stringify(name.trim()))
)
edit("apps/server/pyproject.toml", (text) =>
  text
    .replace('name = "prometheus-server"', `name = "${slug}-server"`)
    .replace(/^description = .*$/m, () => `description = ${JSON.stringify(description)}`)
    .replace(/^prometheus = "prometheus\.cli:main"$/m, `${slug} = "prometheus.cli:main"`)
)
edit("apps/server/uv.lock", (text) =>
  text.replaceAll('name = "prometheus-server"', `name = "${slug}-server"`)
)
edit("compose.yaml", (text) =>
  text.replace(/image: ghcr\.io\/\S+/, () => `image: ghcr.io/${repo.toLowerCase()}:latest`)
)
for (const file of ["apps/server/README.md", ".vscode/launch.json", ".vscode/tasks.json"]) {
  edit(file, commands)
}
edit("AGENTS.md", (text) => text.replace("Prometheus-shadcn Next.js app", () => `${name.trim()} Next.js app`))
fs.writeFileSync(
  path.join(out, "README.md"),
  `# ${name.trim()}

${description}

Created from [prometheus-shadcn](https://github.com/PrometheanForgeStudio/prometheus-shadcn).
\`.template.json\` records from which commit; keep it, updating from the template needs it.

## Start

\`\`\`sh
pnpm install
cd apps/server && uv run ${slug} serve --data-dir ../../.dev-data/dev --reload
pnpm dev   # in another terminal, at the repo root: http://localhost:3000
\`\`\`

## Run it

\`\`\`sh
docker compose up -d --build   # http://localhost:8420
\`\`\`

Forgotten password, when nobody can sign in:

\`\`\`sh
docker compose exec app python -m prometheus reset-password <username> --data-dir /data
\`\`\`

Push a tag such as \`v0.1.0\` to publish the image to \`ghcr.io/${repo.toLowerCase()}\` and create
the release. After that, \`docker compose pull && docker compose up -d\` updates an install.

## Make it yours

- Name, slug, repo and features: \`${identity}\`
- Logo: \`apps/web/components/logo.tsx\` and \`apps/web/app/icon.svg\`
- Dashboard: \`apps/web/app/(app)/page.tsx\` (features add their cards under \`dashboard\`)
- Database tables: \`apps/server/src/prometheus/db/app_models.py\`, with migrations in
  \`db/app_migrations\` (see its README)
- Your own text: \`apps/web/app-locales\` (see its README)
- A new feature: a module in \`apps/server/src/prometheus/features\` and one in \`apps/web/features\`
`
)
execFileSync("git", ["init", "-q", "-b", "main"], { cwd: out })

console.log(`Created ${name.trim()} in ${out}
Features: ${features.join(", ") || "none"}
Next: cd into it, then pnpm install`)
