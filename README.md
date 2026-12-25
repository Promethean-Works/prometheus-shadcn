# prometheus-shadcn

Base Next.js + shadcn/ui admin template for Promethean Forge projects.

## Stack

- Next.js 16 (static export), React 19
- shadcn/ui on Base UI (`base-nova` style, preset `b0`, lucide icons)
- Tailwind CSS v4
- Runtime theming: base color, theme, chart color, radius, fonts switched via `data-*` attributes on `<html>`
- Self-hosted fonts (Libre Baskerville headings, Inter/Geist via next/font)
- i18n with i18next (English bundled, other languages load on demand)

## Layout

```
apps/web/          Next.js app
apps/server/       FastAPI backend (see its README)
packages/ui/       shadcn components package (@workspace/ui)
scripts/           theme generation (gen-theme-css.mjs)
```

## Commands (from the repo root)

| Task | Command |
|---|---|
| Install | `pnpm install` |
| Dev server | `pnpm dev` (Next on :3000) |
| Build | `pnpm build` |
| Lint + types | `pnpm lint && pnpm typecheck` |
| Server tests | `cd apps/server && uv run pytest -q` |
| Regenerate the API client (after any route change) | `pnpm gen:api` |
| Regenerate theme CSS | `pnpm gen:theme` |
| Add a dashboard card | a component in `apps/web/components/dashboard`, listed in its feature |
| Add a shadcn component | `pnpm dlx shadcn@latest add <name> -c apps/web` |

## Creating a new app from this template

```sh
pnpm create-app ../notes --name "Notes" --slug notes --repo acme/notes
```

Optional: `--description "..."`, and `--features assistant,updates` to choose the optional
features (those in `app.json` by default, `--features ""` for none). `shell`, `coding` and
`sandbox` are off unless you name them. The slug names the server command, data
folder, database, cookie and environment variables; `{{app}}` in a translation becomes the
name. The Python package stays `prometheus`, so template changes are easy to bring over.
Then replace the logo in `apps/web/components/logo.tsx` and `apps/web/app/icon.svg`.

## Updating an app from the template

From a checkout of this template, with the app's work committed:

```sh
pnpm update-app ../notes              # to the newest release
pnpm update-app ../notes --to origin/main
```

It applies what changed in the template to a new branch of the app and keeps the app's own
changes. Resolve any conflicts, then review and commit; it commits nothing itself. An app
without a `.template.json` also needs `--from <the version it was made from>`.

## Run in a container

```sh
docker compose up -d --build
```

Open http://localhost:8420 and create the first account. The database and `secret.key` live in
the `data` volume. The port is published on this machine only; to serve other machines, put a
TLS proxy in front and set `FORWARDED_ALLOW_IPS` to its address, so cookies are marked secure.
The `sandbox` feature needs a container engine, which the image doesn't have.

If nobody can sign in, set a new password from the machine that runs the container:

```sh
docker compose exec app python -m prometheus reset-password <username> --data-dir /data
```

## Release and update

Push a tag such as `v0.2.0`: the release workflow publishes the image for amd64 and arm64 to `ghcr.io/<repo>` and
creates the GitHub release. Installs then update with
`docker compose pull && docker compose up -d`; with the `updates` feature on, the app says when
a release is out and shows that command. A private repo's releases aren't visible to that check,
and its image needs `docker login ghcr.io`.

## Features

`apps/server/src/prometheus/app.json` lists the optional features that are on. A feature is a
module in `apps/server/src/prometheus/features` (its routes and assistant tools) plus one in
`apps/web/features` (its navigation and settings pages). An assistant tool that changes
anything must set `requires_approval=True`.

The optional features are `assistant` (chat with your own model provider, admins only),
`updates` (new-release notices), `mcp_server` (lets other AI tools use the app), `automation`
(schedules and webhooks), `onboarding` (a first-run guide), `shell`, `coding` (file tools in a
workspace folder), `sandbox` (commands in a Docker or Podman container) and `external_agents`
(another agent answers the chat). The last four act on the server; of them, only `external_agents` is on
in the template.

### What the assistant does

It runs on [Pydantic AI Harness](https://pydantic.dev/docs/ai/harness/). Always on:

- Tool calls with broken JSON are repaired, a failing tool is reported to the model instead of
  ending the reply, loops are interrupted, and near its request limit the model answers with
  what it has.
- Secrets in tool results are replaced before the model sees them, and results that look like
  prompt injection are withheld and written to the audit log.
- Long chats are compacted for the model; you still see all of them. A model whose context
  window isn't known is assumed to hold 32,000 tokens.
- With Ollama, set `OLLAMA_CONTEXT_LENGTH=32768` where it runs. Its default can be 4,096,
  and it cuts off longer prompts without an error. The chat warns you when it is too small.
- It can ask you multiple-choice questions.
- Skills: put a `SKILL.md` (with `name` and `description` front matter) in
  `<data dir>/assistant/skills/<name>/`, and the assistant loads it when it needs it.

In Settings → AI: memory and search of your past chats, web research, a visible plan for long
tasks, a read-only helper for look-ups, a fallback model, how long to think, a spend limit and a
second model that approves clearly safe tool calls.

### Other agents

With `external_agents` on, Settings → AI → Add provider also offers agents that speak the
[Agent Client Protocol](https://agentclientprotocol.com): oh-my-pi (`omp`), Hermes, Claude Code,
Codex, OpenCode, Gemini CLI, Goose, Pi, or any other by its command. Pick one as a chat's model,
or as the default. Its own models are listed too; `default` is whatever it is set up with.

The agent must be installed and signed in on the server, for the user the server runs as (the
container image has none). Claude Code, Codex and Pi need their ACP adapters:
`claude-agent-acp`, `codex-acp` and `pi-acp`.

**An external agent is as powerful as that user account.** It brings its own tools, MCP servers
and settings. It starts in the assistant's workspace folder but isn't confined to it. The chat
shows Approve and Deny only for what the agent asks permission for, so check its approval
settings. The harness features above (redaction, injection screening, compaction, plans, memory)
don't apply to it, and `shell`, `coding` and `sandbox` aren't passed to it. With `mcp_server` on,
an agent that accepts MCP over HTTP can use the app's read-only tools, without asking you. Spend is counted only if
the agent reports it, and the spend limit is checked before each message.

`sandbox` mounts the workspace from the data folder into the container. Where the container
engine only shares some folders with its virtual machine (colima shares your home folder), the
data folder has to be in one of them, or the container sees an empty folder.
