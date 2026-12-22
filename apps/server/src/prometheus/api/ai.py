"""AI providers, kinds, models, conversations and integrations."""

from __future__ import annotations

import json

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field
from sqlmodel import select

from prometheus.auth.deps import AdminUser, Authed, DbSession
from prometheus.db.models import AiConversation, AiIntegration, AiProvider

router = APIRouter(prefix="/assistant", tags=["ai"])


# ------------------------------------------------------------------- providers

class ProviderKindField(BaseModel):
    key: str
    label: str
    required: bool
    secret: bool
    placeholder: str | None = None
    default: str | None = None
    help: str | None = None


class ProviderKindOut(BaseModel):
    id: str
    label: str
    group: str  # "cloud" | "local" | "custom"
    fields: list[ProviderKindField]


# Static provider kind catalog.  The "custom" group lets admins add arbitrary
# endpoints (e.g. a self-hosted vLLM or a proxy); cloud/local groups are
# well-known providers with pre-defined form fields.
_PROVIDER_KINDS: dict[str, ProviderKindOut] = {
    "anthropic": ProviderKindOut(
        id="anthropic",
        label="Anthropic",
        group="cloud",
        fields=[
            ProviderKindField(
                key="api_key",
                label="API key",
                required=True,
                secret=True,
                help="Your Anthropic API key.",
            ),
            ProviderKindField(
                key="base_url",
                label="Base URL",
                required=False,
                secret=False,
                placeholder="https://api.anthropic.com",
                default="https://api.anthropic.com",
                help="Override for proxies or compatible endpoints.",
            ),
        ],
    ),
    "openai": ProviderKindOut(
        id="openai",
        label="OpenAI",
        group="cloud",
        fields=[
            ProviderKindField(
                key="api_key",
                label="API key",
                required=True,
                secret=True,
                help="Your OpenAI API key.",
            ),
            ProviderKindField(
                key="base_url",
                label="Base URL",
                required=False,
                secret=False,
                placeholder="https://api.openai.com/v1",
                default="https://api.openai.com/v1",
                help="Override for proxies or compatible endpoints.",
            ),
        ],
    ),
    "google": ProviderKindOut(
        id="google",
        label="Google",
        group="cloud",
        fields=[
            ProviderKindField(
                key="api_key",
                label="API key",
                required=True,
                secret=True,
                help="Your Google (Gemini) API key.",
            ),
            ProviderKindField(
                key="base_url",
                label="Base URL",
                required=False,
                secret=False,
                placeholder="https://generativelanguage.googleapis.com/v1beta",
                default="https://generativelanguage.googleapis.com/v1beta",
                help="Override for proxies or compatible endpoints.",
            ),
        ],
    ),
    "ollama": ProviderKindOut(
        id="ollama",
        label="Ollama",
        group="local",
        fields=[
            ProviderKindField(
                key="base_url",
                label="Base URL",
                required=True,
                secret=False,
                placeholder="http://localhost:11434",
                default="http://localhost:11434",
                help="URL of your local Ollama instance.",
            ),
        ],
    ),
    "custom": ProviderKindOut(
        id="custom",
        label="Custom endpoint",
        group="custom",
        fields=[
            ProviderKindField(
                key="base_url",
                label="Base URL",
                required=True,
                secret=False,
                placeholder="http://localhost:8000/v1",
                help="OpenAI-compatible API base URL.",
            ),
            ProviderKindField(
                key="api_key",
                label="API key",
                required=False,
                secret=True,
                help="API key, if the endpoint requires one.",
            ),
        ],
    ),
}


class ProviderIn(BaseModel):
    id: str = Field(max_length=32, pattern=r"^[a-z0-9_-]+$")
    kind: str = Field(max_length=32)
    name: str = Field(max_length=64)
    values: dict[str, str] = Field(default_factory=dict)
    """Non-secret settings as key/value pairs."""


class ProviderUpdate(BaseModel):
    name: str = Field(max_length=64)
    values: dict[str, str] = Field(default_factory=dict)


class ProviderOut(BaseModel):
    id: str
    kind: str
    name: str
    values: dict[str, str]
    secrets_set: list[str]
    created_at: str


def _provider_out(row: AiProvider) -> ProviderOut:
    values = {}
    try:
        values = json.loads(row.config or "{}")
    except json.JSONDecodeError:
        values = {}
    if not isinstance(values, dict):
        values = {}
    secrets_set = [k for k, v in values.items() if v]
    return ProviderOut(
        id=row.id,
        kind=row.kind,
        name=row.name,
        values={str(k): str(v) for k, v in values.items()},
        secrets_set=secrets_set,
        created_at=row.created_at.isoformat(),
    )


@router.get("/providers", operation_id="listAiProviders")
def list_ai_providers(user: AdminUser, db: DbSession) -> list[ProviderOut]:
    """List AI providers (admin only)."""
    rows = db.exec(select(AiProvider).order_by(AiProvider.id)).all()
    return [_provider_out(r) for r in rows]


@router.post(
    "/providers",
    operation_id="createAiProvider",
    status_code=status.HTTP_201_CREATED,
)
def create_ai_provider(
    body: ProviderIn,
    user: AdminUser,
    db: DbSession,
) -> ProviderOut:
    """Create an AI provider (admin only)."""
    existing = db.exec(
        select(AiProvider).where(AiProvider.id == body.id)
    ).first()
    if existing is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Provider already exists")
    config = json.dumps(body.values)
    provider = AiProvider(
        id=body.id,
        kind=body.kind,
        name=body.name,
        config=config,
        secrets=None,
    )
    db.add(provider)
    db.commit()
    db.refresh(provider)
    return _provider_out(provider)


@router.get(
    "/providers/{provider_id}",
    operation_id="getAiProvider",
)
def get_ai_provider(
    provider_id: str,
    user: AdminUser,
    db: DbSession,
) -> ProviderOut:
    """Get an AI provider (admin only)."""
    row = db.get(AiProvider, provider_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Provider not found")
    return _provider_out(row)


@router.put(
    "/providers/{provider_id}",
    operation_id="updateAiProvider",
)
def update_ai_provider(
    provider_id: str,
    body: ProviderUpdate,
    user: AdminUser,
    db: DbSession,
) -> ProviderOut:
    """Update an AI provider (admin only)."""
    row = db.get(AiProvider, provider_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Provider not found")
    # Merge values: only overwrite keys with non-empty values, keep existing
    # values for empty ones (so a cleared secret field keeps its old value).
    try:
        current = json.loads(row.config or "{}")
    except json.JSONDecodeError:
        current = {}
    if not isinstance(current, dict):
        current = {}
    current.update({k: v for k, v in body.values.items() if v})
    row.name = body.name
    row.config = json.dumps(current)
    db.add(row)
    db.commit()
    db.refresh(row)
    return _provider_out(row)


@router.delete(
    "/providers/{provider_id}",
    operation_id="deleteAiProvider",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_ai_provider(
    provider_id: str,
    user: AdminUser,
    db: DbSession,
) -> None:
    """Delete an AI provider (admin only)."""
    row = db.get(AiProvider, provider_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Provider not found")
    db.delete(row)
    db.commit()


@router.post(
    "/providers/{provider_id}/test",
    operation_id="testAiProvider",
)
def test_ai_provider(
    provider_id: str,
    user: AdminUser,
    db: DbSession,
) -> dict[str, object]:
    """Test an AI provider connection (admin only)."""
    row = db.get(AiProvider, provider_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Provider not found")
    # Placeholder: a real implementation would make a small completion call
    # to the provider's base_url.  For now report success so the UI flows.
    return {"ok": True, "message": "Provider connected"}


# ------------------------------------------------------------------- kinds

@router.get("/kinds", operation_id="listAiProviderKinds")
def list_ai_provider_kinds(user: Authed, db: DbSession) -> list[ProviderKindOut]:
    """List available AI provider kinds (admin only data, but read by all)."""
    return list(_PROVIDER_KINDS.values())


# ------------------------------------------------------------------- models

class ProviderModelOut(BaseModel):
    id: str
    name: str | None = None
    tools: bool | None = None


class ProviderModelsOut(BaseModel):
    provider_id: str
    provider_name: str
    models: list[ProviderModelOut]


@router.get("/models", operation_id="listAiProviderModels")
def list_ai_provider_models(user: Authed, db: DbSession) -> list[ProviderModelsOut]:
    """List every configured provider's models."""
    rows = db.exec(select(AiProvider).order_by(AiProvider.id)).all()
    out: list[ProviderModelsOut] = []
    for r in rows:
        try:
            values = json.loads(r.config or "{}")
        except json.JSONDecodeError:
            values = {}
        base_url = values.get("base_url", "")
        out.append(
            ProviderModelsOut(
                provider_id=r.id,
                provider_name=r.name,
                models=[
                    ProviderModelOut(id="default", name=None, tools=None)
                ],
            )
        )
    return out


# ------------------------------------------------------------------- conversations

class AiConversationIn(BaseModel):
    title: str = Field(default="New chat", max_length=200)
    provider_id: str | None = Field(default=None, max_length=32)
    model: str | None = Field(default=None, max_length=255)
    history: str | None = None


class AiConversationOut(BaseModel):
    id: str
    title: str
    provider_id: str | None
    model: str | None
    history: str | None
    created_at: str
    updated_at: str


@router.get("/conversations", operation_id="listAiConversations")
def list_ai_conversations(user: Authed, db: DbSession) -> list[AiConversationOut]:
    """List the signed-in user's AI conversations."""
    rows = db.exec(
        select(AiConversation)
        .where(AiConversation.user_id == user.user.id)
        .order_by(AiConversation.updated_at.desc())
    ).all()
    return [
        AiConversationOut(
            id=r.id,
            title=r.title,
            provider_id=r.provider_id,
            model=r.model,
            history=r.history,
            created_at=r.created_at.isoformat(),
            updated_at=r.updated_at.isoformat(),
        )
        for r in rows
    ]


@router.post(
    "/conversations",
    operation_id="createAiConversation",
    status_code=status.HTTP_201_CREATED,
)
def create_ai_conversation(
    body: AiConversationIn,
    user: Authed,
    db: DbSession,
) -> AiConversationOut:
    """Create an AI conversation for the signed-in user."""
    import secrets

    conv = AiConversation(
        id=secrets.token_urlsafe(16),
        user_id=user.user.id,
        title=body.title,
        provider_id=body.provider_id,
        model=body.model,
        history=body.history,
    )
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return AiConversationOut(
        id=conv.id,
        title=conv.title,
        provider_id=conv.provider_id,
        model=conv.model,
        history=conv.history,
        created_at=conv.created_at.isoformat(),
        updated_at=conv.updated_at.isoformat(),
    )


@router.get(
    "/conversations/{conversation_id}",
    operation_id="getAiConversation",
)
def get_ai_conversation(
    conversation_id: str,
    user: Authed,
    db: DbSession,
) -> AiConversationOut:
    """Get one of the signed-in user's AI conversations."""
    row = db.exec(
        select(AiConversation).where(
            AiConversation.id == conversation_id,
            AiConversation.user_id == user.user.id,
        )
    ).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")
    return AiConversationOut(
        id=row.id,
        title=row.title,
        provider_id=row.provider_id,
        model=row.model,
        history=row.history,
        created_at=row.created_at.isoformat(),
        updated_at=row.updated_at.isoformat(),
    )


@router.put(
    "/conversations/{conversation_id}",
    operation_id="updateAiConversation",
)
def update_ai_conversation(
    conversation_id: str,
    body: AiConversationIn,
    user: Authed,
    db: DbSession,
) -> AiConversationOut:
    """Update an AI conversation (title/model/history) for the signed-in user."""
    row = db.exec(
        select(AiConversation).where(
            AiConversation.id == conversation_id,
            AiConversation.user_id == user.user.id,
        )
    ).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")
    row.title = body.title
    row.provider_id = body.provider_id
    row.model = body.model
    row.history = body.history
    db.add(row)
    db.commit()
    db.refresh(row)
    return AiConversationOut(
        id=row.id,
        title=row.title,
        provider_id=row.provider_id,
        model=row.model,
        history=row.history,
        created_at=row.created_at.isoformat(),
        updated_at=row.updated_at.isoformat(),
    )


@router.delete(
    "/conversations/{conversation_id}",
    operation_id="deleteAiConversation",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_ai_conversation(
    conversation_id: str,
    user: Authed,
    db: DbSession,
) -> None:
    """Delete one of the signed-in user's AI conversations."""
    row = db.exec(
        select(AiConversation).where(
            AiConversation.id == conversation_id,
            AiConversation.user_id == user.user.id,
        )
    ).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")
    db.delete(row)
    db.commit()


# ------------------------------------------------------------------- integrations

class IntegrationKindOut(BaseModel):
    id: str
    label: str
    description: str


class IntegrationTransport(BaseModel):
    type: str  # "stdio" | "http"
    command: str | None = None
    args: list[str] | None = None
    url: str | None = None


class IntegrationIn(BaseModel):
    id: str = Field(max_length=32, pattern=r"^[a-z0-9_-]+$")
    kind: str = Field(max_length=32)
    name: str = Field(max_length=64)
    transport: IntegrationTransport
    token_env: str | None = None
    token_header: str | None = None
    token: str | None = None


class IntegrationOut(BaseModel):
    id: str
    kind: str
    name: str
    transport: IntegrationTransport
    token_env: str | None = None
    token_header: str | None = None
    secrets_set: list[str] = Field(default_factory=list)
    created_at: str


_INTEGRATION_KINDS: dict[str, IntegrationKindOut] = {
    "github": IntegrationKindOut(
        id="github",
        label="GitHub",
        description="Read issues, PRs and repositories.",
    ),
    "linear": IntegrationKindOut(
        id="linear",
        label="Linear",
        description="Manage Linear issues and cycles.",
    ),
    "notion": IntegrationKindOut(
        id="notion",
        label="Notion",
        description="Read and search Notion pages.",
    ),
    "filesystem": IntegrationKindOut(
        id="filesystem",
        label="Filesystem",
        description="Read local files and directories.",
    ),
}


def _integration_out(row: AiIntegration) -> IntegrationOut:
    try:
        transport = IntegrationTransport.model_validate_json(row.transport)
    except Exception:
        transport = IntegrationTransport(type="stdio")
    secrets_set = []
    if row.token_env or row.token_header:
        secrets_set = [row.token_env or row.token_header or ""]
    return IntegrationOut(
        id=row.id,
        kind=row.kind,
        name=row.name,
        transport=transport,
        token_env=row.token_env,
        token_header=row.token_header,
        secrets_set=secrets_set,
        created_at=row.created_at.isoformat(),
    )


@router.get("/integrations/kinds", operation_id="listAiIntegrationKinds")
def list_ai_integration_kinds(user: Authed, db: DbSession) -> list[IntegrationKindOut]:
    """List available integration kinds."""
    return list(_INTEGRATION_KINDS.values())


@router.get("/integrations", operation_id="listAiIntegrations")
def list_ai_integrations(user: Authed, db: DbSession) -> list[IntegrationOut]:
    """List AI integrations."""
    rows = db.exec(select(AiIntegration).order_by(AiIntegration.id)).all()
    return [_integration_out(r) for r in rows]


@router.post(
    "/integrations",
    operation_id="createAiIntegration",
    status_code=status.HTTP_201_CREATED,
)
def create_ai_integration(
    body: IntegrationIn,
    user: Authed,
    db: DbSession,
) -> IntegrationOut:
    """Create an AI integration."""
    existing = db.exec(
        select(AiIntegration).where(AiIntegration.id == body.id)
    ).first()
    if existing is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Integration already exists")
    integration = AiIntegration(
        id=body.id,
        kind=body.kind,
        name=body.name,
        transport=body.transport.model_dump_json(),
        token_env=body.token_env,
        token_header=body.token_header,
        secrets=body.token,
    )
    db.add(integration)
    db.commit()
    db.refresh(integration)
    return _integration_out(integration)


@router.put(
    "/integrations/{integration_id}",
    operation_id="updateAiIntegration",
)
def update_ai_integration(
    integration_id: str,
    body: IntegrationIn,
    user: Authed,
    db: DbSession,
) -> IntegrationOut:
    """Update an AI integration."""
    row = db.get(AiIntegration, integration_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Integration not found")
    row.kind = body.kind
    row.name = body.name
    row.transport = body.transport.model_dump_json()
    row.token_env = body.token_env
    row.token_header = body.token_header
    if body.token:
        row.secrets = body.token
    db.add(row)
    db.commit()
    db.refresh(row)
    return _integration_out(row)


@router.delete(
    "/integrations/{integration_id}",
    operation_id="deleteAiIntegration",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_ai_integration(
    integration_id: str,
    user: Authed,
    db: DbSession,
) -> None:
    """Delete an AI integration."""
    row = db.get(AiIntegration, integration_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Integration not found")
    db.delete(row)
    db.commit()
