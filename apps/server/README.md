# Prometheus server

Self-hosted admin dashboard backend for Prometheus projects: users, settings, and AI.

## Run

```
prometheus serve
```

The API is served under `/api`. First visit `/api/auth/status` — if `setup_required` is
`true`, create the first admin account with `POST /api/auth/setup`.

## Configure

Environment variables are prefixed with `PROMETHEUS_`, e.g.
`PROMETHEUS_PORT=8420 PROMETHEUS_DATA_DIR=~/.local/share/prometheus`.
