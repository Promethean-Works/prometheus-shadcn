"""Alembic environment. Prometheus runs migrations from code (prometheus.db.engine), passing
an open connection, which decides the database that is migrated. The alembic command line
isn't used."""

from alembic import context
from sqlmodel import SQLModel

import prometheus.db.models  # noqa: F401  (registers tables on SQLModel.metadata)

context.configure(
    connection=context.config.attributes["connection"],
    target_metadata=SQLModel.metadata,
    render_as_batch=True,
)
with context.begin_transaction():
    context.run_migrations()
