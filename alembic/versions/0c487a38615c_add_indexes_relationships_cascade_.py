"""initial SANAD operational schema

Revision ID: 0c487a38615c
Revises:
Create Date: 2026-07-17
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "0c487a38615c"
down_revision: Union[str, Sequence[str], None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "assets",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("code", sa.String(), nullable=False),
        sa.Column("name", sa.String(), nullable=False),
        sa.Column("asset_type", sa.String(), nullable=False),
        sa.Column("manual_ref", sa.String(), nullable=True),
    )
    op.create_index("ix_assets_code", "assets", ["code"], unique=True)
    op.create_table(
        "topology_edges",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("from_asset_id", sa.Integer(), nullable=False),
        sa.Column("to_asset_id", sa.Integer(), nullable=False),
        sa.Column("relation", sa.String(), server_default="feeds_into", nullable=False),
        sa.ForeignKeyConstraint(["from_asset_id"], ["assets.id"]),
        sa.ForeignKeyConstraint(["to_asset_id"], ["assets.id"]),
    )
    op.create_index("ix_topology_edges_from_asset_id", "topology_edges", ["from_asset_id"])
    op.create_index("ix_topology_edges_to_asset_id", "topology_edges", ["to_asset_id"])
    op.create_table(
        "sensor_readings",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("asset_id", sa.Integer(), nullable=False),
        sa.Column("sensor_type", sa.String(), nullable=False),
        sa.Column("value", sa.Float(), nullable=False),
        sa.Column("unit", sa.String(), nullable=False),
        sa.Column("timestamp", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["asset_id"], ["assets.id"]),
    )
    op.create_index("ix_sensor_readings_asset_id", "sensor_readings", ["asset_id"])
    op.create_index("ix_sensor_readings_sensor_type", "sensor_readings", ["sensor_type"])
    op.create_index("ix_sensor_readings_timestamp", "sensor_readings", ["timestamp"])
    op.create_index(
        "ix_readings_asset_sensor_time",
        "sensor_readings",
        ["asset_id", "sensor_type", "timestamp"],
    )
    op.create_table(
        "incidents",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("asset_id", sa.Integer(), nullable=False),
        sa.Column("symptom_text", sa.Text(), nullable=False),
        sa.Column("diagnosis", sa.Text(), nullable=True),
        sa.Column("fix_steps", sa.Text(), nullable=True),
        sa.Column("risk_level", sa.String(), server_default="medium", nullable=False),
        sa.Column("resolved", sa.Boolean(), server_default=sa.false(), nullable=False),
        sa.Column("operator_feedback", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["asset_id"], ["assets.id"]),
    )
    op.create_index("ix_incidents_asset_id", "incidents", ["asset_id"])
    op.create_table(
        "node_confidence",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("asset_id", sa.Integer(), nullable=False),
        sa.Column("confidence_score", sa.Float(), server_default="0.8", nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(["asset_id"], ["assets.id"]),
    )
    op.create_index("ix_node_confidence_asset_id", "node_confidence", ["asset_id"])


def downgrade() -> None:
    op.drop_table("node_confidence")
    op.drop_table("incidents")
    op.drop_table("sensor_readings")
    op.drop_table("topology_edges")
    op.drop_table("assets")
