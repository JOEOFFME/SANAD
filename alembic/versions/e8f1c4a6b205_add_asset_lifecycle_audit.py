"""Add asset lifecycle audit records.

Revision ID: e8f1c4a6b205
Revises: d1e5a7b9c302
Create Date: 2026-08-11
"""

from collections.abc import Sequence

from alembic import op
import sqlalchemy as sa


revision: str = "e8f1c4a6b205"
down_revision: str | None = "d1e5a7b9c302"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.create_table(
        "asset_lifecycle_events",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("asset_id", sa.Integer(), nullable=True),
        sa.Column("asset_code", sa.String(length=40), nullable=False),
        sa.Column("action", sa.String(length=20), nullable=False),
        sa.Column("reason", sa.Text(), nullable=False),
        sa.Column("before_state", sa.JSON(), nullable=False),
        sa.Column("after_state", sa.JSON(), nullable=False),
        sa.Column("impact", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["asset_id"], ["assets.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_asset_lifecycle_events_asset_id",
        "asset_lifecycle_events",
        ["asset_id"],
    )
    op.create_index(
        "ix_asset_lifecycle_events_asset_code",
        "asset_lifecycle_events",
        ["asset_code"],
    )
    op.create_index(
        "ix_asset_lifecycle_events_action",
        "asset_lifecycle_events",
        ["action"],
    )
    op.create_index(
        "ix_asset_lifecycle_action_created",
        "asset_lifecycle_events",
        ["action", "created_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_asset_lifecycle_action_created",
        table_name="asset_lifecycle_events",
    )
    op.drop_index(
        "ix_asset_lifecycle_events_action",
        table_name="asset_lifecycle_events",
    )
    op.drop_index(
        "ix_asset_lifecycle_events_asset_code",
        table_name="asset_lifecycle_events",
    )
    op.drop_index(
        "ix_asset_lifecycle_events_asset_id",
        table_name="asset_lifecycle_events",
    )
    op.drop_table("asset_lifecycle_events")
