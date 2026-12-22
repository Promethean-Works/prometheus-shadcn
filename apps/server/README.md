# Prometheus server

Self-hosted admin dashboard backend for Prometheus projects: users, settings, and AI.

## Install

Until 0.1.0 ships only release candidates are published, and GitHub's `releases/latest` skips them. The installer also re-queries `releases/latest` at runtime, so pin the candidate with `--version` (it otherwise falls back to an older published rc):

```sh
curl -fsSL https://github.com/Promethean-Works/athena/releases/download/v0.1.0-rc.11/install.sh | bash -s -- --version 0.1.0-rc.11
```

When a new RC is released, update **both** version occurrences above (the download URL and `--version`) so they show the same latest rc.

## Run

```
prometheus serve
```

The API is served under `/api`. First visit `/api/auth/status` — if `setup_required` is
`true`, create the first admin account with `POST /api/auth/setup`.

## Configure

Environment variables are prefixed with `PROMETHEUS_`, e.g.
`PROMETHEUS_PORT=8420 PROMETHEUS_DATA_DIR=~/.local/share/prometheus`.
