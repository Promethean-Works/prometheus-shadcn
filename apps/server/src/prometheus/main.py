"""FastAPI application: the Prometheus API under /api."""

from __future__ import annotations

import contextlib
import logging
from collections.abc import AsyncIterator

from fastapi import FastAPI
from sqlmodel import Session

from prometheus import __version__
from prometheus.ai_secrets import encrypt_plaintext_secrets
from prometheus.api import ai, auth, system, users
from prometheus.api.settings import router as settings_router
from prometheus.api.update import router as update_router
from prometheus.auth.deps import require_user
from prometheus.auth.service import LoginThrottle
from prometheus.config import Settings as SettingsConfig
from prometheus.crypto import SecretBox
from prometheus.db import create_database
from prometheus.identity import APP

log = logging.getLogger(__name__)


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.login_throttle = LoginThrottle()
    yield


def create_app(settings: SettingsConfig | None = None) -> FastAPI:
    config = settings or SettingsConfig()

    app = FastAPI(
        title=APP.name,
        version=__version__,
        lifespan=lifespan,
    )

    db = create_database(config)
    db.migrate()

    app.state.settings = config
    app.state.db = db
    app.state.secret_box = SecretBox(config.data_dir)
    with Session(db.engine) as session:
        encrypt_plaintext_secrets(session, app.state.secret_box)

    # Public: setup, login, status, logout.
    app.include_router(auth.router, prefix="/api")
    # Requires a signed-in session.
    app.include_router(settings_router, prefix="/api", dependencies=[require_user])
    app.include_router(update_router, prefix="/api", dependencies=[require_user])
    app.include_router(system.router, prefix="/api", dependencies=[require_user])
    app.include_router(users.router, prefix="/api", dependencies=[require_user])
    # Conversations require a session; providers are admin only.
    app.include_router(ai.router, prefix="/api", dependencies=[require_user])

    return app
