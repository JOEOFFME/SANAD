"""add documents and incident lifecycle

Revision ID: 8f4e2c1a9b77
Revises: 0c487a38615c
Create Date: 2026-07-29
"""

from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa

revision: str = "8f4e2c1a9b77"
down_revision: Union[str, Sequence[str], None] = "0c487a38615c"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "incidents",
        sa.Column("acknowledged", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.add_column("incidents", sa.Column("assigned_to", sa.String(), nullable=True))
    op.add_column(
        "incidents", sa.Column("acknowledged_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "incidents", sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "incidents",
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
    )
    op.create_unique_constraint(
        "uq_topology_edge_relation",
        "topology_edges",
        ["from_asset_id", "to_asset_id", "relation"],
    )
    op.create_table(
        "asset_documents",
        sa.Column("id", sa.Integer(), primary_key=True),
        sa.Column("asset_id", sa.Integer(), nullable=False),
        sa.Column("title", sa.String(), nullable=False),
        sa.Column("filename", sa.String(), nullable=False),
        sa.Column("stored_name", sa.String(), nullable=False, unique=True),
        sa.Column("media_type", sa.String(), nullable=False),
        sa.Column("size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("checksum_sha256", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(), server_default="ready", nullable=False),
        sa.Column("extracted_text", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("indexed_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(["asset_id"], ["assets.id"]),
        sa.UniqueConstraint(
            "asset_id", "checksum_sha256", name="uq_asset_document_checksum"
        ),
    )
    op.create_index(
        "ix_asset_documents_asset_id", "asset_documents", ["asset_id"], unique=False
    )
    op.create_index(
        "ix_asset_documents_checksum_sha256",
        "asset_documents",
        ["checksum_sha256"],
        unique=False,
    )


def downgrade() -> None:
    op.drop_index("ix_asset_documents_checksum_sha256", table_name="asset_documents")
    op.drop_index("ix_asset_documents_asset_id", table_name="asset_documents")
    op.drop_table("asset_documents")
    op.drop_constraint(
        "uq_topology_edge_relation", "topology_edges", type_="unique"
    )
    op.drop_column("incidents", "updated_at")
    op.drop_column("incidents", "resolved_at")
    op.drop_column("incidents", "acknowledged_at")
    op.drop_column("incidents", "assigned_to")
    op.drop_column("incidents", "acknowledged")
