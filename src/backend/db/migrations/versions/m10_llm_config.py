"""llm service credentials (admin-managed, encrypted at rest)

Revision ID: m10_llm_config
Revises: m9_writing_draft
Create Date: 2026-12-07
"""
from alembic import op
import sqlalchemy as sa

revision = "m10_llm_config"
down_revision = "m9_writing_draft"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 单行配置表：id 恒为 1，没有行表示「沿用环境变量」。
    # api_key 只存 Fernet 密文；api_key_hint 存后四位供界面核对。
    op.create_table(
        "llm_configs",
        sa.Column("id", sa.Integer(), primary_key=True, autoincrement=False),
        sa.Column("provider", sa.String(length=32), nullable=False, server_default="deepseek"),
        sa.Column("base_url", sa.String(length=256), nullable=False, server_default=""),
        sa.Column("model_flash", sa.String(length=128), nullable=False, server_default=""),
        sa.Column("model_pro", sa.String(length=128), nullable=False, server_default=""),
        sa.Column("api_key_encrypted", sa.Text(), nullable=False, server_default=""),
        sa.Column("api_key_hint", sa.String(length=16), nullable=False, server_default=""),
        sa.Column("disable_thinking", sa.Boolean(), nullable=False, server_default=sa.text("false")),
        sa.Column("updated_by", sa.Integer(), nullable=True),
        sa.Column("updated_at", sa.DateTime(), nullable=False, server_default=sa.text("CURRENT_TIMESTAMP")),
    )


def downgrade() -> None:
    op.drop_table("llm_configs")
