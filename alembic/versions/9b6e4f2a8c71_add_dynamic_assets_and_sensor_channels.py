"""add dynamic assets and sensor channels

Revision ID: 9b6e4f2a8c71
Revises: 7f2c8a1d5b34
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "9b6e4f2a8c71"
down_revision: Union[str, Sequence[str], None] = "7f2c8a1d5b34"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "assets", sa.Column("image_key", sa.String(length=80), nullable=True)
    )
    op.create_table(
        "sensor_channels",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("asset_id", sa.Integer(), nullable=False),
        sa.Column("sensor_key", sa.String(length=80), nullable=False),
        sa.Column("sensor_type", sa.String(length=40), nullable=False),
        sa.Column("label", sa.String(length=100), nullable=False),
        sa.Column("unit", sa.String(length=20), nullable=False),
        sa.Column("normal_min", sa.Float(), nullable=False),
        sa.Column("normal_max", sa.Float(), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column("sort_order", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["asset_id"], ["assets.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("asset_id", "sensor_key", name="uq_sensor_channel_key"),
    )
    op.create_index(
        "ix_sensor_channels_asset_id", "sensor_channels", ["asset_id"], unique=False
    )
    op.create_index(
        "ix_sensor_channels_asset_enabled",
        "sensor_channels",
        ["asset_id", "enabled"],
        unique=False,
    )

    op.execute(
        sa.text(
            """
            UPDATE assets
            SET image_key = CASE
                WHEN asset_type = 'hopper' THEN 'hopper'
                WHEN asset_type = 'conveyor' THEN 'conveyor'
                WHEN asset_type = 'screen' THEN 'screen'
                WHEN asset_type = 'crusher' THEN 'cone_crusher'
                ELSE asset_type
            END
            """
        )
    )
    op.execute(
        sa.text(
            """
            INSERT INTO sensor_channels (
                asset_id, sensor_key, sensor_type, label, unit,
                normal_min, normal_max, enabled, sort_order, created_at, updated_at
            )
            SELECT assets.id, defaults.sensor_key, defaults.sensor_type,
                   defaults.label, defaults.unit, defaults.normal_min,
                   defaults.normal_max, true, defaults.sort_order,
                   CURRENT_TIMESTAMP, CURRENT_TIMESTAMP
            FROM assets
            CROSS JOIN (
                VALUES
                    ('vibration', 'vibration', 'Vibration', 'mm/s', 2.0, 6.0, 0),
                    ('temperature', 'temperature', 'Température', 'C', 40.0, 75.0, 1),
                    ('throughput', 'throughput', 'Débit', 't/h', 80.0, 150.0, 2)
            ) AS defaults(
                sensor_key, sensor_type, label, unit,
                normal_min, normal_max, sort_order
            )
            """
        )
    )


def downgrade() -> None:
    op.drop_index("ix_sensor_channels_asset_enabled", table_name="sensor_channels")
    op.drop_index("ix_sensor_channels_asset_id", table_name="sensor_channels")
    op.drop_table("sensor_channels")
    op.drop_column("assets", "image_key")
