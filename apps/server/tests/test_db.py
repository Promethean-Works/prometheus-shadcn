from pathlib import Path

from alembic.autogenerate import compare_metadata
from alembic.migration import MigrationContext
from sqlalchemy import inspect
from sqlmodel import SQLModel

import prometheus.db.models  # noqa: F401
from prometheus.config import Settings
from prometheus.db import create_database


def test_migrates_the_database_it_is_given(tmp_path: Path, default_data_dir: Path) -> None:
    """Migrations once always ran on the default database, whatever was configured."""
    db = create_database(Settings(data_dir=tmp_path / "data"))
    db.migrate()
    assert {"users", "sessions", "alembic_version"} <= set(inspect(db.engine).get_table_names())
    assert not default_data_dir.exists()


def test_migrate_is_idempotent(tmp_path: Path) -> None:
    db = create_database(Settings(data_dir=tmp_path / "data"))
    db.migrate()
    db.migrate()


def test_models_match_migrations(tmp_path: Path) -> None:
    """Fails when a model changes without a matching Alembic migration."""
    db = create_database(Settings(data_dir=tmp_path / "data"))
    db.migrate()
    with db.engine.connect() as conn:
        diff = compare_metadata(MigrationContext.configure(conn), SQLModel.metadata)
    assert diff == [], f"models and migrations differ; add a migration: {diff}"
