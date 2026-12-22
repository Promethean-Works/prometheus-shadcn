"""Update checks: host-wide notice toggle and cached latest release from GitHub."""

from __future__ import annotations

import logging
from datetime import UTC, datetime

from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field
from sqlmodel import select

from prometheus import __version__
from prometheus.auth.deps import Authed, DbSession, require_admin
from prometheus.db.models import Setting

log = logging.getLogger(__name__)
router = APIRouter(prefix="/settings", tags=["settings"])

GITHUB_REPO = "Promethean-Works/prometheus-shadcn"
GITHUB_API = f"https://api.github.com/repos/{GITHUB_REPO}/releases"

ENABLED_KEY = "updates.enabled"
LATEST_KEY = "updates.latest"
LAST_CHECKED_KEY = "updates.last_checked"


class UpdateStatus(BaseModel):
    enabled: bool
    """Whether the update notice is shown."""
    installed: str
    """Version running on this server."""
    latest: str | None = None
    """Latest release tag known to the server (null until first check)."""
    last_checked: str | None = None
    """ISO timestamp of the last successful check."""


class UpdateToggle(BaseModel):
    enabled: bool = Field(description="Turn the daily update notice on or off.")


def _parse_version(tag: str):
    """Parse a GitHub tag into a comparable version, stripping a leading ``v``.

    Returns None for tags that aren't parseable (so they never win the max).
    ``packaging.version`` understands ``rc`` (``0.1.0-rc.10``), which is why a plain
    string comparison would miss release candidates.
    """
    from packaging.version import InvalidVersion, Version

    tag = tag.strip()
    if tag.startswith("v"):
        tag = tag[1:]
    try:
        return Version(tag)
    except InvalidVersion:
        return None


def _get_setting(db: DbSession, key: str) -> str | None:
    row = (
        db.exec(select(Setting).where(Setting.key == key).where(Setting.user_id.is_(None)))
        .first()
    )
    return row.value if row else None


def _set_setting(db: DbSession, key: str, value: str) -> None:
    row = (
        db.exec(select(Setting).where(Setting.key == key).where(Setting.user_id.is_(None)))
        .first()
    )
    if row is None:
        row = Setting(key=key, value=value, user_id=None)
        db.add(row)
    else:
        row.value = value
    db.commit()


@router.get("/update", operation_id="getUpdateStatus")
def get_update_status(user: Authed, db: DbSession) -> UpdateStatus:
    """Return the cached update status for the host."""
    enabled = _get_setting(db, ENABLED_KEY) == "true"
    return UpdateStatus(
        enabled=enabled,
        installed=__version__,
        latest=_get_setting(db, LATEST_KEY),
        last_checked=_get_setting(db, LAST_CHECKED_KEY),
    )


@router.put("/update", operation_id="setUpdateNotice", dependencies=[require_admin])
def set_update_notice(body: UpdateToggle, db: DbSession) -> UpdateToggle:
    """Turn the update notice on or off (admins only)."""
    _set_setting(db, ENABLED_KEY, "true" if body.enabled else "false")
    return body


@router.post("/update/check", operation_id="checkForUpdate", dependencies=[require_admin])
def check_for_update(db: DbSession) -> UpdateStatus:
    """Ask GitHub for the latest release and cache it (admins only)."""
    import httpx

    try:
        with httpx.Client(timeout=10.0) as client:
            response = client.get(
                GITHUB_API, headers={"Accept": "application/vnd.github+json"}
            )
            response.raise_for_status()
            releases = response.json()
    except Exception as exc:  # network or GitHub failure
        log.warning("couldn't check for updates: %s", exc)
        raise HTTPException(
            status.HTTP_502_BAD_GATEWAY, "Couldn't check for updates"
        ) from exc

    best_tag: str | None = None
    best_version = None
    for release in releases:
        if not isinstance(release, dict):
            continue
        tag = release.get("tag_name")
        if not isinstance(tag, str):
            continue
        parsed = _parse_version(tag)
        if parsed is None:
            continue
        if best_version is None or parsed > best_version:
            best_tag = tag
            best_version = parsed

    now = datetime.now(UTC).isoformat()
    if best_tag is not None:
        _set_setting(db, LATEST_KEY, best_tag)
    _set_setting(db, LAST_CHECKED_KEY, now)

    return UpdateStatus(
        enabled=_get_setting(db, ENABLED_KEY) == "true",
        installed=__version__,
        latest=best_tag,
        last_checked=now,
    )
