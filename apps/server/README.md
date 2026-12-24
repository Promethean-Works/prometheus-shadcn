# Prometheus server

Self-hosted admin dashboard backend for Prometheus projects: users, settings, and AI.

## Develop

Needs [uv](https://docs.astral.sh/uv/). From `apps/server`:

```sh
uv sync                 # create .venv from uv.lock
uv run pytest -q
uv run ruff check .
uv run prometheus serve --data-dir ../../.dev-data/dev --reload
```

## Run

```
prometheus serve
```

The API is served under `/api`. First visit `/api/auth/status` — if `setup_required` is
`true`, create the first admin account with `POST /api/auth/setup`.

## Forgotten password

An admin can reset anyone's password on the Users page. If nobody can sign in, run this on
the server, with the same `--data-dir` the server uses:

```sh
uv run prometheus reset-password <username>
```

It asks for the new password and signs that user out everywhere.

## Configure

Environment variables are prefixed with `PROMETHEUS_`, e.g.
`PROMETHEUS_PORT=8420 PROMETHEUS_DATA_DIR=~/.local/share/prometheus`.
To serve the web UI from the same server, run `pnpm build` and set
`PROMETHEUS_WEB_DIR` to `apps/web/out`.

Signed-in admins find the API docs at `/api/docs`.

`prometheus serve` also takes `--host`, `--port` and `--data-dir`, which win over the environment.

## Secrets

AI provider keys and integration tokens are encrypted with `secret.key` in the data folder,
created on first use. Back it up with the database: without it they have to be entered again.
