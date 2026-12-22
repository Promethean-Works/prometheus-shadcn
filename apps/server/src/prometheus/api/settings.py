"""Account settings: theme, language (and arbitrary key/value preferences)."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field
from sqlmodel import select

from prometheus.auth.deps import Authed, DbSession
from prometheus.db.models import Setting

router = APIRouter(prefix="/settings", tags=["settings"])


class SettingValue(BaseModel):
    value: str = Field(max_length=4096)


class SettingList(BaseModel):
    key: str
    value: str


@router.get("", operation_id="listSettings")
def list_settings(user: Authed, db: DbSession) -> list[SettingList]:
    """Return all settings for the signed-in user."""
    rows = db.exec(
        select(Setting).where(Setting.user_id == user.user.id).order_by(Setting.key)
    ).all()
    return [SettingList(key=r.key, value=r.value) for r in rows]


@router.get("/{key}", operation_id="getSetting")
def get_setting(key: str, user: Authed, db: DbSession) -> SettingValue:
    """Return a single setting for the signed-in user."""
    row = db.exec(
        select(Setting).where(Setting.key == key, Setting.user_id == user.user.id)
    ).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Setting not found")
    return SettingValue(value=row.value)


@router.put("/{key}", operation_id="putSetting")
def put_setting(
    key: str,
    body: SettingValue,
    user: Authed,
    db: DbSession,
) -> SettingValue:
    """Create or update a setting for the signed-in user."""
    row = db.exec(
        select(Setting).where(Setting.key == key, Setting.user_id == user.user.id)
    ).first()
    if row is None:
        row = Setting(key=key, value=body.value, user_id=user.user.id)
        db.add(row)
    else:
        row.value = body.value
        db.add(row)
    db.commit()
    return SettingValue(value=row.value)


@router.delete("/{key}", operation_id="deleteSetting", status_code=status.HTTP_204_NO_CONTENT)
def delete_setting(key: str, user: Authed, db: DbSession) -> None:
    """Delete a setting for the signed-in user."""
    row = db.exec(
        select(Setting).where(Setting.key == key, Setting.user_id == user.user.id)
    ).first()
    if row is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Setting not found")
    db.delete(row)
    db.commit()
