"""生产环境错误脱敏。

对外只暴露通用文案与 request_id；异常类型、消息、堆栈一律只进日志。
开发/测试环境保留原始信息，方便本地定位。
"""
from __future__ import annotations

from typing import Optional

from ..config import settings

GENERIC_INTERNAL_MESSAGE = "服务器内部错误，请稍后重试。"


def is_production() -> bool:
    """延迟读取配置，避免模块导入时就固化环境值。"""
    return str(getattr(settings, "ENVIRONMENT", "development")).strip().lower() == "production"


def internal_error_message(exc: Optional[BaseException] = None) -> str:
    """未捕获异常对外的文案：生产恒定，非生产带类型与消息。"""
    if exc is None or is_production():
        return GENERIC_INTERNAL_MESSAGE
    return f"服务器内部错误: {exc}"
