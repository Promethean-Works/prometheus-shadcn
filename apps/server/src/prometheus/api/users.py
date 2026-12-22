"""Users: list accounts (admins only)."""

from __future__ import annotations

from fastapi import APIRouter
from pydantic import BaseModel
from sqlmodel import select

from prometheus.auth.deps import AdminUser, DbSession
from prometheus.db.models import User

router = APIRouter(prefix="/users", tags=["users"])


class UserRow(BaseModel):
    id: int
    username: str
    is_admin: bool
    created_at: str

    @classmethod
    def of(cls, user: User) -> UserRow:
        assert user.id is not None
        return cls(
            id=user.id,
            username=user.username,
            is_admin=user.is_admin,
            created_at=user.created_at.isoformat(),
        )


@router.get("", operation_id="listUsers")
def list_users(_user: AdminUser, db: DbSession) -> list[UserRow]:
    """List all user accounts (admins only)."""
    rows = db.exec(select(User).order_by(User.id)).all()
    return [UserRow.of(r) for r in rows]
