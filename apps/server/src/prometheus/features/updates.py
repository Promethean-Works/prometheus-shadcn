"""Release notices and self-update from the repo's GitHub releases."""

import asyncio

from fastapi import FastAPI
from pydantic_ai import RunContext, Tool
from sqlmodel import Session

from prometheus import audit
from prometheus.api import update
from prometheus.automation import Action
from prometheus.features import Feature
from prometheus.jobs import Job
from prometheus.tooling import ToolContext


def get_update_status(ctx: RunContext[ToolContext]) -> dict:
    """The installed version, the latest release, and whether the update notice is on."""
    with Session(ctx.deps.engine) as db:
        return update.current_status(db).model_dump()


def set_update_notice(ctx: RunContext[ToolContext], enabled: bool) -> str:
    """Turn the notice about new releases on or off."""
    with Session(ctx.deps.engine) as db:
        update.save_enabled(db, enabled)
        audit.record(db, ctx.deps.username, "settings.update_notice", "on" if enabled else "off")
    return "Saved."


async def check_for_updates(app: FastAPI, who: ToolContext, prompt: str, job: Job) -> None:
    def check() -> str | None:
        with Session(who.engine) as db:
            update.check_for_update(db)
            return update.current_status(db).latest

    latest = await asyncio.to_thread(check)
    job.log(f"Latest release: {latest or 'none'}")


feature = Feature(
    actions=(Action("check_for_updates", check_for_updates),),
    routers=(update.router,),
    tools=(Tool(get_update_status), Tool(set_update_notice, requires_approval=True)),
)
