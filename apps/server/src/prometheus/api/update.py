"""Update checks: host-wide notice toggle, cached latest release, and self-update."""

from __future__ import annotations

import logging
import os
import subprocess
import sys
import tempfile
import threading
from datetime import UTC, datetime

import httpx2
from fastapi import APIRouter, HTTPException, status
from pydantic import BaseModel, Field
from sqlmodel import select

from prometheus import __version__, audit
from prometheus.auth.deps import AdminUser, Authed, DbSession, require_admin
from prometheus.db.models import Setting
from prometheus.identity import APP

log = logging.getLogger(__name__)
router = APIRouter(prefix="/settings", tags=["settings"])

GITHUB_REPO = APP.repo
GITHUB_API = f"https://api.github.com/repos/{GITHUB_REPO}/releases"

ENABLED_KEY = "updates.enabled"
LATEST_KEY = "updates.latest"
LAST_CHECKED_KEY = "updates.last_checked"

# Command used to restart this process after a successful self-update.
_RESTART_CMD = [sys.executable, *sys.argv]

# In-memory status of the current self-update (single-process server).
_self_update_status: dict[str, str | None] = {
    "status": "idle",  # idle | preparing | downloading | installing | done | failed
    "version": None,
    "error": None,
    "detail": None,
}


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


class SelfUpdateResult(BaseModel):
    started: bool
    """Whether the self-update was kicked off."""
    version: str | None = None
    """Version being installed (null if it didn't start)."""
    error: str | None = None
    """Error message if the update couldn't start."""


class SelfUpdateStatus(BaseModel):
    status: str
    """idle | preparing | downloading | installing | done | failed"""
    version: str | None = None
    """Version being installed."""
    error: str | None = None
    """Error message if the update failed."""
    detail: str | None = None
    """Additional detail (e.g. pip output tail)."""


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


def _set_self_update_status(
    status: str,
    version: str | None = None,
    error: str | None = None,
    detail: str | None = None,
) -> None:
    _self_update_status["status"] = status
    _self_update_status["version"] = version
    _self_update_status["error"] = error
    _self_update_status["detail"] = detail


def _get_self_update_status() -> dict:
    return dict(_self_update_status)


def _restart() -> None:
    """Re-exec the current process to start the newly installed version.

    Replaces the running server process with a fresh one running the same
    command line, so the new code takes effect.  File descriptors marked
    CLOEXEC (including uvicorn's listening socket) are closed by the kernel
    during exec, so the new process can bind the same port.
    """
    log.info("restarting %s: %s", APP.name, " ".join(_RESTART_CMD))
    os.execv(_RESTART_CMD[0], _RESTART_CMD)


def _perform_self_update(tag: str) -> None:
    """Background task: download the release and install it with pip.

    Runs in a daemon thread so the HTTP response returns immediately.  After a
    successful install the process is re-exec'd so the new version takes
    effect.
    """
    _set_self_update_status("preparing", tag)
    tmp_path: str | None = None
    try:
        source_url = (
            f"https://github.com/{GITHUB_REPO}/archive/refs/tags/{tag}.zip"
        )
        _set_self_update_status("downloading", tag)

        # Download the release source archive to a temp file.
        with (
            httpx2.Client(timeout=120.0, follow_redirects=True) as client,
            client.stream("GET", source_url) as response,
        ):
            response.raise_for_status()
            fd, tmp_path = tempfile.mkstemp(suffix=".zip", prefix=f"{APP.slug}-update-")
            with os.fdopen(fd, "wb") as f:
                for chunk in response.iter_bytes():
                    f.write(chunk)

        _set_self_update_status("installing", tag)

        # Upgrade the installed package from the downloaded archive.
        python = sys.executable
        result = subprocess.run(
            [python, "-m", "pip", "install", "--upgrade", tmp_path],
            capture_output=True,
            text=True,
            timeout=300,
        )

        # Clean up the temp archive.
        if tmp_path and os.path.exists(tmp_path):
            os.unlink(tmp_path)
            tmp_path = None

        if result.returncode != 0:
            tail = (result.stderr or "")[-1500:]
            _set_self_update_status(
                "failed",
                tag,
                error="pip install failed",
                detail=tail or None,
            )
            log.error("self-update to %s failed: %s", tag, tail)
            return

        _set_self_update_status("done", tag)
        log.info("self-update to %s installed; restarting %s now", tag, APP.name)
        # Brief pause so the status is readable before the process is replaced.
        import time

        time.sleep(0.5)
        _restart()
    except Exception as exc:
        if tmp_path and os.path.exists(tmp_path):
            import contextlib

            with contextlib.suppress(OSError):
                os.unlink(tmp_path)
        _set_self_update_status("failed", tag, error=str(exc))
        log.exception("self-update to %s failed", tag)


def current_status(db: DbSession) -> UpdateStatus:
    return UpdateStatus(
        enabled=_get_setting(db, ENABLED_KEY) == "true",
        installed=__version__,
        latest=_get_setting(db, LATEST_KEY),
        last_checked=_get_setting(db, LAST_CHECKED_KEY),
    )


def save_enabled(db: DbSession, enabled: bool) -> None:
    _set_setting(db, ENABLED_KEY, "true" if enabled else "false")


@router.get("/update", operation_id="getUpdateStatus")
def get_update_status(user: Authed, db: DbSession) -> UpdateStatus:
    """Return the cached update status for the host."""
    return current_status(db)


@router.put("/update", operation_id="setUpdateNotice", dependencies=[require_admin])
def set_update_notice(body: UpdateToggle, me: AdminUser, db: DbSession) -> UpdateToggle:
    """Turn the update notice on or off (admins only)."""
    save_enabled(db, body.enabled)
    audit.record(db, me.user.username, "settings.update_notice")
    return body


@router.post("/update/check", operation_id="checkForUpdate", dependencies=[require_admin])
def check_for_update(db: DbSession) -> UpdateStatus:
    """Ask GitHub for the latest release and cache it (admins only)."""
    try:
        with httpx2.Client(timeout=10.0) as client:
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


@router.get("/update/self/status", operation_id="getSelfUpdateStatus")
def get_self_update_status(_user: Authed) -> SelfUpdateStatus:
    """Return the current self-update status (admins can read it)."""
    s = _get_self_update_status()
    return SelfUpdateStatus(
        status=s["status"] or "idle",
        version=s["version"],
        error=s["error"],
        detail=s["detail"],
    )


@router.post("/update/self", operation_id="selfUpdate", dependencies=[require_admin])
def self_update(me: AdminUser, db: DbSession) -> SelfUpdateResult:
    """Download and install the latest release (admins only).

    Returns immediately; the install runs in the background.  Poll
    /api/settings/update/self/status for progress.  After a successful install
    The server restarts itself to run the new version.
    """
    s = _get_self_update_status()
    if s["status"] in ("preparing", "downloading", "installing"):
        return SelfUpdateResult(
            started=False,
            version=s["version"],
            error="A self-update is already in progress",
        )

    # Determine the latest release to install.  Use the cached latest if we
    # have one; otherwise ask GitHub right now.
    latest = _get_setting(db, LATEST_KEY)
    installed = __version__
    if not latest or latest == installed:
        try:
            with httpx2.Client(timeout=10.0) as client:
                response = client.get(
                    GITHUB_API, headers={"Accept": "application/vnd.github+json"}
                )
                response.raise_for_status()
                releases = response.json()
        except Exception as exc:  # network or GitHub failure
            log.warning("couldn't check for updates before self-update: %s", exc)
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
        latest = best_tag
        if latest is not None:
            _set_setting(db, LATEST_KEY, latest)
        _set_setting(db, LAST_CHECKED_KEY, datetime.now(UTC).isoformat())

    if not latest or latest == installed:
        return SelfUpdateResult(
            started=False, version=installed, error=f"{APP.name} is already up to date"
        )

    audit.record(db, me.user.username, "update.install", latest)
    _set_self_update_status("idle", latest)
    thread = threading.Thread(target=_perform_self_update, args=(latest,), daemon=True)
    thread.start()

    return SelfUpdateResult(started=True, version=latest)


@router.post("/update/restart", operation_id="restartApp", dependencies=[require_admin])
def restart_app() -> dict:
    """Restart the server process (admins only).

    Re-execs the server so newly installed code takes effect.  The response may
    not arrive before the process is replaced, so callers should treat a
    connection drop as success.
    """
    # Run in a short-delayed thread so the HTTP response can flush first.
    import time

    def _delayed_restart():
        time.sleep(0.5)
        _restart()

    threading.Thread(target=_delayed_restart, daemon=True).start()
    return {"restarting": True}
