"""add ingestion health and harden sensor readings

Revision ID: c6d4a91e8f32
Revises: 9b6e4f2a8c71
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "c6d4a91e8f32"
down_revision: Union[str, Sequence[str], None] = "9b6e4f2a8c71"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.alter_column(
        "sensor_readings",
        "id",
        existing_type=sa.Integer(),
        type_=sa.BigInteger(),
        existing_nullable=False,
        postgresql_using="id::bigint",
    )
    op.drop_index("ix_readings_asset_sensor_time", table_name="sensor_readings")
    op.execute(
        sa.text(
            """
            DELETE FROM sensor_readings AS duplicate
            USING sensor_readings AS keeper
            WHERE duplicate.asset_id = keeper.asset_id
              AND duplicate.sensor_type = keeper.sensor_type
              AND duplicate.timestamp = keeper.timestamp
              AND duplicate.id > keeper.id
            """
        )
    )
    op.create_index(
        "ix_readings_asset_sensor_time",
        "sensor_readings",
        ["asset_id", "sensor_type", "timestamp"],
        unique=True,
    )

    op.create_table(
        "ingestion_sources",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("source_key", sa.String(length=80), nullable=False),
        sa.Column("protocol", sa.String(length=20), nullable=False),
        sa.Column("status", sa.String(length=24), nullable=False),
        sa.Column("broker_host", sa.String(length=255), nullable=True),
        sa.Column("topic", sa.String(length=255), nullable=True),
        sa.Column("connected_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_heartbeat_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_message_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_event_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_persisted_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "messages_received", sa.BigInteger(), nullable=False, server_default="0"
        ),
        sa.Column(
            "messages_persisted", sa.BigInteger(), nullable=False, server_default="0"
        ),
        sa.Column(
            "messages_rejected", sa.BigInteger(), nullable=False, server_default="0"
        ),
        sa.Column("last_error", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("source_key"),
    )
    op.create_index(
        "ix_ingestion_sources_status",
        "ingestion_sources",
        ["status"],
        unique=False,
    )
    op.create_index(
        "ix_ingestion_sources_last_heartbeat_at",
        "ingestion_sources",
        ["last_heartbeat_at"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index(
        "ix_ingestion_sources_last_heartbeat_at", table_name="ingestion_sources"
    )
    op.drop_index("ix_ingestion_sources_status", table_name="ingestion_sources")
    op.drop_table("ingestion_sources")

    op.drop_index("ix_readings_asset_sensor_time", table_name="sensor_readings")
    op.create_index(
        "ix_readings_asset_sensor_time",
        "sensor_readings",
        ["asset_id", "sensor_type", "timestamp"],
        unique=False,
    )
    op.alter_column(
        "sensor_readings",
        "id",
        existing_type=sa.BigInteger(),
        type_=sa.Integer(),
        existing_nullable=False,
        postgresql_using="id::integer",
    )
