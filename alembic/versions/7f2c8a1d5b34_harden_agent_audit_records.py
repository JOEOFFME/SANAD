"""harden existing agent audit records

Revision ID: 7f2c8a1d5b34
Revises: 4d9a6c7e2f10
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "7f2c8a1d5b34"
down_revision: Union[str, Sequence[str], None] = "4d9a6c7e2f10"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.execute(
        sa.text(
            """
            UPDATE agent_tool_calls
            SET arguments = '{}'::json
            WHERE arguments IS NULL OR arguments::text = 'null'
            """
        )
    )
    op.execute(
        sa.text(
            """
            UPDATE agent_tool_calls
            SET result = '{}'::json
            WHERE result IS NULL OR result::text = 'null'
            """
        )
    )
    op.execute(
        sa.text(
            """
            DELETE FROM agent_memories
            WHERE source_run_id IN (
                SELECT id
                FROM agent_runs
                WHERE status = 'completed'
                  AND severity = 'normal'
                  AND trigger = 'anomaly'
                  AND COALESCE(
                        NULLIF(evidence -> 'latest_telemetry' ->> 'silent_count', ''),
                        '0'
                      )::integer > 0
            )
            """
        )
    )
    op.execute(
        sa.text(
            """
            UPDATE agent_runs
            SET status = 'model_unavailable',
                severity = 'warning',
                summary = NULL,
                confidence = NULL,
                model_name = NULL,
                error = 'La réponse du modèle contredit les preuves opérationnelles; aucune réponse n''a été publiée.'
            WHERE status = 'completed'
              AND severity = 'normal'
              AND trigger = 'anomaly'
              AND COALESCE(
                    NULLIF(evidence -> 'latest_telemetry' ->> 'silent_count', ''),
                    '0'
                  )::integer > 0
            """
        )
    )


def downgrade() -> None:
    pass
