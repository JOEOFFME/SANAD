"""Harden required columns on core operational entities.

Revision ID: d1e5a7b9c302
Revises: c6d4a91e8f32
Create Date: 2026-08-11
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = "d1e5a7b9c302"
down_revision: str | None = "c6d4a91e8f32"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


REQUIRED_COLUMNS = (
    ("assets", "code", sa.String()),
    ("assets", "name", sa.String()),
    ("assets", "asset_type", sa.String()),
    ("topology_edges", "from_asset_id", sa.Integer()),
    ("topology_edges", "to_asset_id", sa.Integer()),
    ("topology_edges", "relation", sa.String()),
    ("sensor_readings", "asset_id", sa.Integer()),
    ("sensor_readings", "sensor_type", sa.String()),
    ("sensor_readings", "value", sa.Float()),
    ("sensor_readings", "unit", sa.String()),
    ("sensor_readings", "timestamp", sa.DateTime(timezone=True)),
    ("incidents", "asset_id", sa.Integer()),
    ("incidents", "symptom_text", sa.Text()),
    ("incidents", "risk_level", sa.String()),
    ("incidents", "resolved", sa.Boolean()),
    ("incidents", "created_at", sa.DateTime(timezone=True)),
    ("node_confidence", "asset_id", sa.Integer()),
    ("node_confidence", "confidence_score", sa.Float()),
    ("node_confidence", "updated_at", sa.DateTime(timezone=True)),
)


def upgrade() -> None:
    connection = op.get_bind()
    invalid_columns: list[str] = []
    for table_name, column_name, _ in REQUIRED_COLUMNS:
        count = connection.execute(
            sa.text(
                f'SELECT count(*) FROM "{table_name}" '
                f'WHERE "{column_name}" IS NULL'
            )
        ).scalar_one()
        if count:
            invalid_columns.append(f"{table_name}.{column_name} ({count})")

    if invalid_columns:
        joined = ", ".join(invalid_columns)
        raise RuntimeError(
            "Required SANAD columns contain NULL values; clean these records "
            f"before retrying the migration: {joined}"
        )

    for table_name, column_name, column_type in REQUIRED_COLUMNS:
        op.alter_column(
            table_name,
            column_name,
            existing_type=column_type,
            nullable=False,
        )


def downgrade() -> None:
    for table_name, column_name, column_type in reversed(REQUIRED_COLUMNS):
        op.alter_column(
            table_name,
            column_name,
            existing_type=column_type,
            nullable=True,
        )
