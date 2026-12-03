"""writing drafts

Revision ID: m9_writing_draft
Revises: m8_trial_credit_split
Create Date: 2026-12-04
"""
from alembic import op
import sqlalchemy as sa

revision = "m9_writing_draft"
down_revision = "m8_trial_credit_split"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "writing_drafts",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=True),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False, unique=True),
        sa.Column("title", sa.String(length=200), nullable=False, server_default="未命名文稿"),
        sa.Column("content", sa.Text(), nullable=False, server_default=""),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.Column("updated_at", sa.DateTime(), nullable=False),
    )
    op.create_index("ix_writing_drafts_user_id", "writing_drafts", ["user_id"])


def downgrade() -> None:
    op.drop_index("ix_writing_drafts_user_id", table_name="writing_drafts")
    op.drop_table("writing_drafts")
