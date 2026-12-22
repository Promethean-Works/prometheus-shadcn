"""FastAPI application: the Prometheus API under /api."""

from __future__ import annotations

import contextlib
import logging
from collections.abc import AsyncIterator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from prometheus import __version__
from prometheus.api import ai, auth, users
from prometheus.api.settings import router as settings_router
from prometheus.api.system import router as system_router
from prometheus.api.update import router as update_router
from prometheus.auth.deps import require_user
from prometheus.auth.service import LoginThrottle
from prometheus.config import Settings as SettingsConfig
from prometheus.db import create_database

log = logging.getLogger(__name__)


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.login_throttle = LoginThrottle()
    yield


def create_app(settings: SettingsConfig | None = None) -> FastAPI:
    config = settings or SettingsConfig()

    app = FastAPI(
        title="Prometheus",
        version=__version__,
        lifespan=lifespan,
    )

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    db = create_database(config)
    db.migrate()

    app.state.settings = config
    app.state.db = db

    # Public: setup, login, status, logout.
    app.include_router(auth.router, prefix="/api")
    # Requires a signed-in session.
    app.include_router(settings_router, prefix="/api", dependencies=[require_user])
    app.include_router(system_router, prefix="/api", dependencies=[require_user])
    app.include_router(update_router, prefix="/api", dependencies=[require_user])
    # Users: list accounts (admins only).
    app.include_router(users.router, prefix="/api", dependencies=[require_user])
    # Conversations require a session; providers are admin only.
    app.include_router(ai.router, prefix="/api", dependencies=[require_user])

    return app
