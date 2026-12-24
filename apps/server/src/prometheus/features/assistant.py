"""AI providers, integrations, chat and their settings."""

from prometheus.api import ai, chat
from prometheus.api.settings import ai_router
from prometheus.features import Feature

feature = Feature(routers=(ai_router, ai.router, chat.router))
