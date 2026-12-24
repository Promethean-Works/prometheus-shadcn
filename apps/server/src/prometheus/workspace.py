"""The one folder the coding and sandbox features work in, inside the data folder."""

from pathlib import Path


def root(data_dir: Path) -> Path:
    folder = data_dir / "assistant" / "workspace"
    folder.mkdir(parents=True, exist_ok=True)
    return folder.resolve()


def path(data_dir: Path, relative: str) -> Path | None:
    """A path inside the workspace, or None if it leads out (also through a link)."""
    base = root(data_dir)
    found = (base / relative).resolve()
    return found if found.is_relative_to(base) else None
