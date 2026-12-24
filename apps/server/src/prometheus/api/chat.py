"""Chat with the assistant. Admins only: replies spend the providers' keys, and the
tools can see and change the app."""

from __future__ import annotations

import functools
import json

from fastapi import APIRouter, HTTPException, Request, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from pydantic_ai import DeferredToolResults, ToolDenied
from pydantic_ai.models import Model
from sqlmodel import Session, select

from prometheus import audit
from prometheus.ai_secrets import unseal
from prometheus.api.settings import AiSettings, ModelRef, load_ai_settings
from prometheus.assistant import chat, history, providers
from prometheus.assistant.turns import Turns
from prometheus.auth.deps import AdminUser, CurrentUser, DbSession
from prometheus.crypto import SecretBox
from prometheus.db.models import AiConversation, AiIntegration, AiProvider
from prometheus.tooling import ToolContext

router = APIRouter(prefix="/ai/conversations", tags=["assistant"])

SSE = {"Cache-Control": "no-cache", "X-Accel-Buffering": "no"}
STREAM = {200: {"content": {"text/event-stream": {}}}}


class ChatOut(BaseModel):
    title: str
    model: ModelRef | None
    """The chat's own model, or the default for new chats."""
    messages: list[history.ChatMessage]
    running: bool
    """A reply is being written; read again shortly."""


class MessageIn(BaseModel):
    text: str = Field(min_length=1, max_length=100_000)
    model: ModelRef | None = None
    """Switch the chat to this model."""


class ApprovalsIn(BaseModel):
    decisions: dict[str, bool]
    """Every waiting tool call's id, approved or not."""


def _turns(request: Request) -> Turns:
    return request.app.state.turns


def _conversation(db: Session, conversation_id: str, me: CurrentUser) -> AiConversation:
    row = db.get(AiConversation, conversation_id)
    if row is None or row.user_id != me.user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Conversation not found")
    return row


def _model_ref(row: AiConversation, settings: AiSettings) -> ModelRef | None:
    if row.provider_id and row.model:
        return ModelRef(provider_id=row.provider_id, model=row.model)
    return settings.default_model


def build_model(db: Session, box: SecretBox, ref: ModelRef) -> tuple[str, Model]:
    provider = db.get(AiProvider, ref.provider_id)
    if provider is None:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT, "That model's provider is gone; pick another"
        )
    values = {**json.loads(provider.config or "{}"), **unseal(box, provider.secrets)}
    return provider.kind, providers.build_model(provider.kind, values, ref.model)


def _request(
    request: Request, db: Session, me: CurrentUser, row: AiConversation
) -> chat.Request:
    """Everything a reply needs. Fails here, before the stream, if no model is set."""
    if _turns(request).running(row.id):
        raise HTTPException(status.HTTP_409_CONFLICT, "A reply is still being written")
    box: SecretBox = request.app.state.secret_box
    settings = load_ai_settings(db)
    ref = _model_ref(row, settings)
    if ref is None:
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_CONTENT, "Pick a model first")
    limit = settings.spend_limit_usd
    if limit and row.cost_usd >= limit:
        raise HTTPException(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            f"This chat reached the spend limit of ${limit:g}. Start a new one.",
        )
    kind, model = build_model(db, box, ref)

    def optional(other: ModelRef | None) -> Model | None:
        if other is None or db.get(AiProvider, other.provider_id) is None:
            return None
        return build_model(db, box, other)[1]

    return chat.Request(
        conversation_id=row.id,
        context=ToolContext(
            request.app.state.db.engine,
            me.user.id,
            me.user.username,
            request.app.state.settings.data_dir,
        ),
        model=model,
        title_model=optional(settings.title_model),
        advisor_model=optional(settings.advisor_model),
        tools=request.app.state.tools,
        integrations=list(db.exec(select(AiIntegration)).all()),
        box=box,
        memory=settings.memory_enabled,
        web_search=settings.web_research_enabled and kind in providers.WEB_SEARCH_KINDS,
        messages=history.load(row.history),
        review_model=optional(settings.review_model) if settings.review_tool_calls else None,
        spent=row.cost_usd,
        spend_limit=limit,
    )


def _stream(request: Request, turn: chat.Request) -> StreamingResponse:
    events = _turns(request).start(turn.conversation_id, functools.partial(chat.run_turn, turn))
    return StreamingResponse(events, media_type="text/event-stream", headers=SSE)


@router.get("/{conversation_id}/chat", operation_id="getChat")
async def get_chat(
    conversation_id: str, request: Request, me: AdminUser, db: DbSession
) -> ChatOut:
    row = _conversation(db, conversation_id, me)
    return ChatOut(
        title=row.title,
        model=_model_ref(row, load_ai_settings(db)),
        messages=history.ui_messages(history.load(row.history)),
        running=_turns(request).running(row.id),
    )


# `async`: a reply is a task on the event loop, and checking that none is running and
# starting one must happen without another request in between.
@router.post(
    "/{conversation_id}/messages",
    operation_id="sendChatMessage",
    response_class=StreamingResponse,
    responses=STREAM,
)
async def send_message(
    conversation_id: str, body: MessageIn, request: Request, me: AdminUser, db: DbSession
) -> StreamingResponse:
    """Events: `text` (more of the reply), `tool`, `tool_result`, `error` and `done`."""
    row = _conversation(db, conversation_id, me)
    if body.model:
        row.provider_id, row.model = body.model.provider_id, body.model.model
        db.add(row)
        db.commit()
    turn = _request(request, db, me, row)
    turn.prompt = body.text
    if waiting := history.unanswered(turn.messages):
        denied = ToolDenied("Not approved: the admin sent a new message instead.")
        turn.approvals = DeferredToolResults(
            approvals={c.tool_call_id: denied for c in waiting}
        )
    return _stream(request, turn)


@router.post(
    "/{conversation_id}/approvals",
    operation_id="decideChatApprovals",
    response_class=StreamingResponse,
    responses=STREAM,
)
async def decide_approvals(
    conversation_id: str, body: ApprovalsIn, request: Request, me: AdminUser, db: DbSession
) -> StreamingResponse:
    """Approve or deny the waiting tool calls; the reply then goes on."""
    row = _conversation(db, conversation_id, me)
    turn = _request(request, db, me, row)
    waiting = {c.tool_call_id: c.tool_name for c in history.unanswered(turn.messages)}
    if not waiting or body.decisions.keys() != waiting.keys():
        raise HTTPException(status.HTTP_409_CONFLICT, "Those approvals are no longer waiting")
    for call_id, approved in body.decisions.items():
        action = "assistant.approve" if approved else "assistant.deny"
        audit.record(db, me.user.username, action, waiting[call_id])
    turn.approvals = DeferredToolResults(
        approvals={
            call_id: True if approved else ToolDenied("The admin denied this.")
            for call_id, approved in body.decisions.items()
        }
    )
    return _stream(request, turn)


@router.post(
    "/{conversation_id}/stop", operation_id="stopChat", status_code=status.HTTP_202_ACCEPTED
)
async def stop_chat(
    conversation_id: str, request: Request, me: AdminUser, db: DbSession
) -> None:
    """Stop the reply being written, keeping what it has so far."""
    row = _conversation(db, conversation_id, me)
    if not _turns(request).stop(row.id):
        raise HTTPException(status.HTTP_409_CONFLICT, "No reply is being written")
