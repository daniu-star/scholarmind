"""user_devices: 设备指纹与信任状态（ORM 已有模型，此前漏建迁移）

Revision ID: m7_user_devices
Revises: m6_research_attempt_checkpoint
Create Date: 2026-12-03
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "m7_user_devices"
down_revision = "m6_research_attempt_checkpoint"
branch_labels = None
depends_on = None


def _exists(table: str) -> bool:
    bind = op.get_bind()
    return table in sa.inspect(bind).get_table_names()


def upgrade() -> None:
    if _exists("user_devices"):
        return
    op.create_table(
        "user_devices",
        sa.Column("id", sa.Integer(), primary_key=True, nullable=False),
        sa.Column("user_id", sa.Integer(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("device_fingerprint", sa.String(length=128), nullable=False),
        sa.Column("device_name", sa.String(length=128), nullable=True),
        sa.Column("trusted", sa.Boolean(), nullable=False, server_default=sa.false()),
        sa.Column("trusted_until", sa.DateTime(), nullable=True),
        sa.Column("last_login_at", sa.DateTime(), nullable=False),
        sa.Column("last_login_ip", sa.String(length=45), nullable=True),
        sa.Column("created_at", sa.DateTime(), nullable=False),
        sa.UniqueConstraint("user_id", "device_fingerprint", name="uq_user_devices_user_fingerprint"),
    )
    op.create_index("ix_user_devices_user_id", "user_devices", ["user_id"])
    op.create_index("idx_user_devices_user_trusted", "user_devices", ["user_id", "trusted"])


def downgrade() -> None:
    if _exists("user_devices"):
        op.drop_table("user_devices")
