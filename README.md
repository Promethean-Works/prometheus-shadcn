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

Copy this directory, then:

1. `pnpm install`
2. `pnpm dev`
3. Set the app's name, slug, description and GitHub repo in
   `apps/server/src/prometheus/app.json`. The slug names the data folder, database, cookie
   and environment variables; `{{app}}` in a translation becomes the name.
4. Replace the logo in `apps/web/components/logo.tsx` and `apps/web/app/icon.svg`.
5. Customize `apps/web/components/nav.ts`, `app/(app)/layout.tsx`, and the locales.
6. Add shadcn components as needed: `pnpm dlx shadcn@latest add <name> -c apps/web`
