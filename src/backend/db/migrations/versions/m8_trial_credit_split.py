"""split trial credits into generation / revision buckets

试用额度原本只有一个 `shared_pipeline_credits` 计数器，导致「送一次完整体验」
的额度也能被拿去跑写作/生成。现在拆成两桶：

- `trial_revision_credits`：覆盖「采纳修改」（research revision）
- `trial_generation_credits`：覆盖写作/大纲生成（默认 0）

付费套餐仍用 `shared_pipeline_credits`，两类任务都能消费。

Revision ID: m8_trial_credit_split
Revises: m7_user_devices
Create Date: 2026-12-03
"""
from __future__ import annotations

import sqlalchemy as sa
from alembic import op

revision = "m8_trial_credit_split"
down_revision = "m7_user_devices"
branch_labels = None
depends_on = None

_COLUMNS = (
    ("trial_generation_credits", "0"),
    ("trial_revision_credits", "0"),
)


def _columns() -> set[str]:
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    return {col["name"] for col in inspector.get_columns("user_quotas")}


def upgrade() -> None:
    existing = _columns()
    with op.batch_alter_table("user_quotas") as batch:
        for name, default in _COLUMNS:
            if name in existing:
                continue
            batch.add_column(
                sa.Column(name, sa.Integer(), nullable=False, server_default=default)
            )

    # 存量免费档用户：把尚未用掉的试用额度搬进修订桶，避免体验被凭空收回。
    # 已付费用户（plan != 'free'）保持 shared_pipeline_credits 不动。
    op.execute(
        """
        UPDATE user_quotas
           SET trial_revision_credits = shared_pipeline_credits,
               shared_pipeline_credits = 0
         WHERE plan = 'free'
           AND shared_pipeline_credits > 0
        """
    )


def downgrade() -> None:
    op.execute(
        """
        UPDATE user_quotas
           SET shared_pipeline_credits = shared_pipeline_credits + trial_revision_credits,
               trial_revision_credits = 0,
               trial_generation_credits = 0
        """
    )
    existing = _columns()
    with op.batch_alter_table("user_quotas") as batch:
        for name, _ in _COLUMNS:
            if name in existing:
                batch.drop_column(name)
