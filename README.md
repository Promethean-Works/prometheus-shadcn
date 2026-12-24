# prometheus-shadcn

Base Next.js + shadcn/ui admin template for Promethean Works projects.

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

## Features

`apps/server/src/prometheus/app.json` lists the optional features that are on. A feature is a
module in `apps/server/src/prometheus/features` (its routes and assistant tools) plus one in
`apps/web/features` (its navigation and settings pages). An assistant tool that changes
anything must set `requires_approval=True`.

The optional features are `assistant` (chat with your own model provider, admins only),
`updates` (self-update), `mcp_server` (lets other AI tools use the app), `automation`
(schedules and webhooks), `onboarding` (a first-run guide), `shell`, `coding` (file tools in a
workspace folder) and `sandbox` (commands in a Docker or Podman container). The last three
let the assistant act on the server and are off unless named.

`sandbox` mounts the workspace from the data folder into the container. Where the container
engine only shares some folders with its virtual machine (colima shares your home folder), the
data folder has to be in one of them, or the container sees an empty folder.
