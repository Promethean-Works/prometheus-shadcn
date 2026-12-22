"""AI providers and conversations — generic, per-user assistant storage."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field
from sqlmodel import select

from prometheus.auth.deps import AdminUser, Authed, DbSession
from prometheus.db.models import AiConversation, AiProvider

router = APIRouter(prefix="/ai", tags=["ai"])


class AiProviderIn(BaseModel):
    id: str = Field(max_length=32, pattern=r"^[a-z0-9_-]+$")
    kind: str = Field(max_length=32)
    name: str = Field(max_length=64)
    config: str = Field(default="{}")
    secrets: str | None = None


class AiProviderOut(AiProviderIn):
    created_at: str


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


@router.get("/providers", operation_id="listAiProviders")
def list_ai_providers(user: AdminUser, db: DbSession) -> list[AiProviderOut]:
    """List AI providers (admin only)."""
    rows = db.exec(select(AiProvider).order_by(AiProvider.id)).all()
    return [
        AiProviderOut(
            id=r.id,
            kind=r.kind,
            name=r.name,
            config=r.config,
            secrets=r.secrets,
            created_at=r.created_at.isoformat(),
        )
        for r in rows
    ]


@router.post(
    "/providers",
    operation_id="createAiProvider",
    status_code=status.HTTP_201_CREATED,
)
def create_ai_provider(
    body: AiProviderIn,
    user: AdminUser,
    db: DbSession,
) -> AiProviderOut:
    """Create an AI provider (admin only)."""
    existing = db.exec(
        select(AiProvider).where(AiProvider.id == body.id)
    ).first()
    if existing is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Provider already exists")
    provider = AiProvider(
        id=body.id,
        kind=body.kind,
        name=body.name,
        config=body.config,
        secrets=body.secrets,
    )
    db.add(provider)
    db.commit()
    db.refresh(provider)
    return AiProviderOut(
        id=provider.id,
        kind=provider.kind,
        name=provider.name,
        config=provider.config,
        secrets=provider.secrets,
        created_at=provider.created_at.isoformat(),
    )


@router.get(
    "/providers/{provider_id}",
    operation_id="getAiProvider",
)
def get_ai_provider(
    provider_id: str,
    user: AdminUser,
    db: DbSession,
) -> AiProviderOut:
    """Get an AI provider (admin only)."""
    row = db.get(AiProvider, provider_id)
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Provider not found")
    return AiProviderOut(
        id=row.id,
        kind=row.kind,
        name=row.name,
        config=row.config,
        secrets=row.secrets,
        created_at=row.created_at.isoformat(),
    )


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
