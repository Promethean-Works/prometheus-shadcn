"""Command line: `prometheus serve`."""

from __future__ import annotations

import argparse
import os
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
    return parser


def main(argv: Sequence[str] | None = None) -> int:
    args = _parser().parse_args(argv)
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
        reload=args.reload,
        reload_dirs=[str(Path(__file__).parent)] if args.reload else None,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
