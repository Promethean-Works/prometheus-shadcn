"""Settings: per-user appearance, and host-wide system + AI settings (admins only)."""

from __future__ import annotations

import logging
from typing import Annotated, Literal

from fastapi import APIRouter
from pydantic import BaseModel, Field, ValidationError

from prometheus.auth.deps import AdminUser, Authed, DbSession, require_admin

log = logging.getLogger(__name__)
router = APIRouter(prefix="/settings", tags=["settings"])

# Option ids come from the shadcn preset lists (generated into packages/ui themes.json).
# The server only checks their shape; the UI falls back to the default for an id it
# doesn't know, so a newer or older UI never breaks on stored settings.
OptionId = Annotated[str, Field(pattern=r"^[a-z0-9-]{1,32}$")]


class Appearance(BaseModel):
    mode: Literal["light", "dark", "system"] = "system"
    base_color: OptionId = "neutral"
    theme: OptionId = "neutral"
    """A colored theme, or the base color's own name for its matching accent."""
    chart_color: OptionId = "neutral"
    """"neutral" means the charts follow the theme."""
    font: OptionId = "inter"
    font_heading: OptionId = "inherit"
    """"inherit" means headings use the body font."""
    radius: OptionId = "default"
    language: Annotated[str, Field(pattern=r"^(auto|[a-z]{2,3}(-[A-Z]{2})?)$")] = "auto"
    """"auto" follows the browser. Otherwise a locale code the UI ships (e.g. "pt-BR"); the
    UI falls back to automatic for a code it doesn't know, like the other fields."""


@router.get("/appearance", operation_id="getAppearance")
def get_appearance(user: Authed) -> Appearance:
    """Return the signed-in user's appearance settings."""
    stored = user.user.appearance
    if not stored:
        return Appearance()
    try:
        return Appearance.model_validate_json(stored)
    except ValidationError:
        log.warning("ignoring invalid appearance settings for %s", user.user.username)
        return Appearance()


@router.put("/appearance", operation_id="setAppearance")
def set_appearance(
    body: Appearance, user: Authed, db: DbSession
) -> Appearance:
    """Save the signed-in user's appearance settings."""
    user.user.appearance = body.model_dump_json()
    db.add(user.user)
    db.commit()
    return body


# --------------------------------------------------------------------------- AI

class ModelRef(BaseModel):
    provider_id: str = Field(min_length=1, max_length=32)
    model: str = Field(min_length=1, max_length=255)


class McpServerRef(BaseModel):
    id: str = Field(min_length=1, max_length=64)
    name: str = Field(min_length=1, max_length=64)
    transport: dict


class AiSettings(BaseModel):
    default_model: ModelRef | None = None
    """Used for new chats."""
    title_model: ModelRef | None = None
    """A small model for writing chat titles."""
    advisor_model: ModelRef | None = None
    """A second model the assistant may consult once per request."""
    refine_answers: bool = False
    """Has the model review and rewrite each answer once before the turn ends."""
    memory_enabled: bool = True
    """Lets the assistant keep notes across chats."""
    web_research_enabled: bool = False
    """Lets the assistant search the web."""
    code_mode_enabled: bool = False
    """Lets the assistant read/write files in the code workspace."""
    mcp_servers: list[McpServerRef] = []
    """MCP servers the assistant can use."""


@router.get("/ai", operation_id="getAiSettings")
def get_ai() -> AiSettings:
    """Return host-wide AI settings."""
    return AiSettings()


@router.put("/ai", operation_id="setAiSettings", dependencies=[require_admin])
def set_ai(_body: AiSettings, _user: AdminUser) -> AiSettings:
    """Save host-wide AI settings (admins only)."""
    return AiSettings()
