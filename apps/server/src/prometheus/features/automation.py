"""Schedules and webhooks that run the features' actions."""

import asyncio
import contextlib
from collections.abc import AsyncIterator

from fastapi import FastAPI

from prometheus.api import automation as api
from prometheus.automation import Runner
from prometheus.features import Feature


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    app.state.runner = Runner(app)
    watching = asyncio.create_task(app.state.runner.watch())
    yield
    watching.cancel()
    with contextlib.suppress(asyncio.CancelledError):
        await watching


feature = Feature(routers=(api.router,), public_routers=(api.public_router,), lifespan=lifespan)
