"""Command line: `prometheus serve`."""

from __future__ import annotations

import uvicorn

from prometheus.config import Settings
from prometheus.main import create_app


def main() -> int:
    settings = Settings()
    app = create_app(settings)
    uvicorn.run(
        app,
        host=settings.host,
        port=settings.port,
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
