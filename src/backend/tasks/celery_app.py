"""
⚠ DEPRECATED: tasks/ 目录已合并到 scheduler/，本文件将在下个版本删除。
新代码请使用: from src.backend.scheduler.celery_app import celery_app, is_available
图表任务（chart_tasks）已在架构 V2 中移除：服务端不再渲染图片。
"""
from __future__ import annotations
import warnings

warnings.warn(
    "tasks.celery_app is deprecated, use scheduler.celery_app instead",
    DeprecationWarning,
    stacklevel=2,
)

from ..scheduler.celery_app import celery_app, is_available  # noqa: E402, F401
