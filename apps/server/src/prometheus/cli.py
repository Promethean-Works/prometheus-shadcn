"""Command line: `prometheus serve`."""

from __future__ import annotations

import argparse
import json
import os
import tempfile
from collections.abc import Sequence
from pathlib import Path

import uvicorn

from prometheus.config import Settings
from prometheus.identity import APP


def _parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(prog=APP.slug)
    commands = parser.add_subparsers(dest="command", required=True)
    serve = commands.add_parser("serve", help="run the API server")
    serve.add_argument("--host", help=f"address to listen on ({APP.env_prefix}HOST)")
    serve.add_argument("--port", type=int, help=f"port to listen on ({APP.env_prefix}PORT)")
    serve.add_argument(
        "--data-dir", type=Path, help=f"folder for the database ({APP.env_prefix}DATA_DIR)"
    )
    serve.add_argument("--reload", action="store_true", help="restart on code changes")
    openapi = commands.add_parser("openapi", help="print or write the OpenAPI schema")
    openapi.add_argument("--output", "-o", type=Path)
    return parser


def _openapi(output: Path | None) -> int:
    from prometheus import features
    from prometheus.main import create_app

    # Building the app migrates a database: give it a throwaway one.
    with tempfile.TemporaryDirectory() as data_dir:
        # Every feature: the typed client must cover the ones this app has off, too.
        app = create_app(Settings(data_dir=Path(data_dir)), enabled=features.available())
        spec = app.openapi()
        app.state.db.engine.dispose()
    # A fixed version, so a release bump doesn't make the generated client stale.
    spec["info"]["version"] = "0"
    text = json.dumps(spec, indent=2) + "\n"
    if output is None:
        print(text, end="")
    else:
        output.write_text(text, encoding="utf-8")
    return 0


def main(argv: Sequence[str] | None = None) -> int:
    args = _parser().parse_args(argv)
    if args.command == "openapi":
        return _openapi(args.output)
    # The app is built by uvicorn, in a child process with --reload: the environment is
    # what reaches it.
    for name in ("host", "port", "data_dir"):
        value = getattr(args, name)
        if value is not None:
            os.environ[f"{APP.env_prefix}{name.upper()}"] = str(value)
    settings = Settings()
    uvicorn.run(
        "prometheus.main:create_app",
        factory=True,
        host=settings.host,
        port=settings.port,
        # An open event stream would otherwise hold up shutdown until its job ends.
        timeout_graceful_shutdown=5,
        reload=args.reload,
        reload_dirs=[str(Path(__file__).parent)] if args.reload else None,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
