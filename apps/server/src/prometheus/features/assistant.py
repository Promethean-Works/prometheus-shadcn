"""AI providers, integrations, chat and their settings."""

from prometheus.api import ai
from prometheus.api.settings import ai_router
from prometheus.features import Feature

feature = Feature(routers=(ai_router, ai.router))
