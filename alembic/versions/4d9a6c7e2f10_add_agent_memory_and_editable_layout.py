"""add agent memory, tool audit, and editable process layout

Revision ID: 4d9a6c7e2f10
Revises: b3016e2d7f20
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "4d9a6c7e2f10"
down_revision: Union[str, Sequence[str], None] = "b3016e2d7f20"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "asset_layouts",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "asset_id",
            sa.Integer(),
            sa.ForeignKey("assets.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("x", sa.Float(), nullable=False),
        sa.Column("y", sa.Float(), nullable=False),
        sa.Column("visible", sa.Boolean(), nullable=False, server_default=sa.true()),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.UniqueConstraint("asset_id", name="uq_asset_layout_asset_id"),
    )
    op.create_index("ix_asset_layouts_asset_id", "asset_layouts", ["asset_id"])

    op.create_table(
        "agent_runs",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "asset_id",
            sa.Integer(),
            sa.ForeignKey("assets.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column(
            "incident_id",
            sa.Integer(),
            sa.ForeignKey("incidents.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("trigger", sa.String(length=30), nullable=False),
        sa.Column("status", sa.String(length=30), nullable=False),
        sa.Column("severity", sa.String(length=20), nullable=False),
        sa.Column("query", sa.Text(), nullable=True),
        sa.Column("summary", sa.Text(), nullable=True),
        sa.Column("confidence", sa.Float(), nullable=True),
        sa.Column("model_name", sa.String(length=120), nullable=True),
        sa.Column("evidence", sa.JSON(), nullable=False),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index("ix_agent_runs_asset_id", "agent_runs", ["asset_id"])
    op.create_index("ix_agent_runs_incident_id", "agent_runs", ["incident_id"])
    op.create_index("ix_agent_runs_trigger", "agent_runs", ["trigger"])
    op.create_index("ix_agent_runs_status", "agent_runs", ["status"])
    op.create_index(
        "ix_agent_runs_asset_created", "agent_runs", ["asset_id", "created_at"]
    )
    op.create_index(
        "ix_agent_runs_status_created", "agent_runs", ["status", "created_at"]
    )

    op.create_table(
        "agent_tool_calls",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "run_id",
            sa.Integer(),
            sa.ForeignKey("agent_runs.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("tool_name", sa.String(length=80), nullable=False),
        sa.Column("arguments", sa.JSON(), nullable=False),
        sa.Column("result", sa.JSON(), nullable=False),
        sa.Column("success", sa.Boolean(), nullable=False),
        sa.Column("duration_ms", sa.Integer(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
        ),
    )
    op.create_index("ix_agent_tool_calls_run_id", "agent_tool_calls", ["run_id"])
    op.create_index(
        "ix_agent_tool_calls_tool_name", "agent_tool_calls", ["tool_name"]
    )

    op.create_table(
        "agent_memories",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column(
            "asset_id",
            sa.Integer(),
            sa.ForeignKey("assets.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column(
            "source_run_id",
            sa.Integer(),
            sa.ForeignKey("agent_runs.id", ondelete="SET NULL"),
            nullable=True,
        ),
        sa.Column("category", sa.String(length=40), nullable=False),
        sa.Column("content", sa.Text(), nullable=False),
        sa.Column("evidence", sa.JSON(), nullable=False),
        sa.Column("confidence", sa.Float(), nullable=False),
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
    )
    op.create_index("ix_agent_memories_asset_id", "agent_memories", ["asset_id"])
    op.create_index(
        "ix_agent_memories_source_run_id", "agent_memories", ["source_run_id"]
    )
    op.create_index("ix_agent_memories_category", "agent_memories", ["category"])
    op.create_index(
        "ix_agent_memories_asset_updated",
        "agent_memories",
        ["asset_id", "updated_at"],
    )

    op.execute(
        sa.text(
            """
            INSERT INTO asset_layouts (asset_id, x, y, visible, updated_at)
            SELECT id,
                   CASE code
                     WHEN 'TREMIE' THEN 0
                     WHEN 'FEED_CONV' THEN 285
                     WHEN 'HP400' THEN 570
                     WHEN 'HP300' THEN 570
                     WHEN 'CRIBLE' THEN 855
                     WHEN 'CONV_A' THEN 1140
                     WHEN 'CONV_B' THEN 1140
                     ELSE 0
                   END,
                   CASE code
                     WHEN 'HP400' THEN 120
                     WHEN 'HP300' THEN 430
                     WHEN 'CONV_A' THEN 120
                     WHEN 'CONV_B' THEN 430
                     ELSE 275
                   END,
                   TRUE,
                   NOW()
            FROM assets
            ON CONFLICT (asset_id) DO NOTHING
            """
        )
    )


def downgrade() -> None:
    op.drop_index("ix_agent_memories_asset_updated", table_name="agent_memories")
    op.drop_index("ix_agent_memories_category", table_name="agent_memories")
    op.drop_index("ix_agent_memories_source_run_id", table_name="agent_memories")
    op.drop_index("ix_agent_memories_asset_id", table_name="agent_memories")
    op.drop_table("agent_memories")

    op.drop_index("ix_agent_tool_calls_tool_name", table_name="agent_tool_calls")
    op.drop_index("ix_agent_tool_calls_run_id", table_name="agent_tool_calls")
    op.drop_table("agent_tool_calls")

    op.drop_index("ix_agent_runs_status_created", table_name="agent_runs")
    op.drop_index("ix_agent_runs_asset_created", table_name="agent_runs")
    op.drop_index("ix_agent_runs_status", table_name="agent_runs")
    op.drop_index("ix_agent_runs_trigger", table_name="agent_runs")
    op.drop_index("ix_agent_runs_incident_id", table_name="agent_runs")
    op.drop_index("ix_agent_runs_asset_id", table_name="agent_runs")
    op.drop_table("agent_runs")

    op.drop_index("ix_asset_layouts_asset_id", table_name="asset_layouts")
    op.drop_table("asset_layouts")
