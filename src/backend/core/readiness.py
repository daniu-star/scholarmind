"""就绪探测的真实检查（P0-08：readyz 曾只执行 ``SELECT 1``，
数据库通、但登录依赖的表/密钥全坏时仍然报 green）。

这里只做可判定的四项，每项返回 ``(ok, detail)``：

1. ``database``  能建立连接并执行一次真实读取；
2. ``schema``    登录与对话依赖的核心表存在（表缺失等于「登录必挂」）；
3. ``auth``      JWT 密钥已配置、非占位符、长度达标；
4. ``config``    托管环境下生产校验确实执行过（否则默认 SQLite 会被静默启用）。
"""

from __future__ import annotations

import logging
import os
from typing import Any, Iterable

from sqlalchemy import inspect

from ..config import _is_placeholder_key, settings

logger = logging.getLogger(__name__)

# 登录、对话、配额三条链路各自的最小依赖表。
REQUIRED_TABLES: tuple[str, ...] = ("users", "conversations", "user_quotas")
MIN_JWT_SECRET_LEN = 32


def is_hosted() -> bool:
    """是否跑在托管/无服务器环境（Vercel 或显式 SERVERLESS_MODE）。"""
    return bool(os.environ.get("VERCEL")) or bool(getattr(settings, "SERVERLESS_MODE", False))


def check_auth() -> tuple[bool, str]:
    key = settings.JWT_SECRET_KEY or ""
    if not key:
        return False, "JWT_SECRET_KEY 未设置"
    if _is_placeholder_key(key):
        return False, "JWT_SECRET_KEY 仍是占位符或自动生成的开发密钥"
    if len(key) < MIN_JWT_SECRET_LEN:
        return False, f"JWT_SECRET_KEY 长度 {len(key)} 不足 {MIN_JWT_SECRET_LEN} 字符"
    return True, "ok"


def check_deployment_config() -> tuple[bool, str]:
    if settings.ENVIRONMENT == "production":
        return True, "ok"
    if is_hosted():
        return (
            False,
            f"托管环境正在以 ENVIRONMENT={settings.ENVIRONMENT} 运行，"
            "生产配置校验未执行（DATABASE_URL / 密钥 / CORS 可能仍是开发默认值）",
        )
    return True, "本地开发环境，不要求生产校验"


async def check_schema(engine: Any) -> tuple[bool, str]:
    if engine is None:
        return False, "数据库引擎未初始化"

    def _names(conn: Any) -> set[str]:
        try:
            return set(inspect(conn).get_table_names())
        except Exception:  # noqa: BLE001 - 任何反射失败都视为未就绪
            return set()

    try:
        async with engine.connect() as conn:
            names = await conn.run_sync(_names)
    except Exception as exc:  # noqa: BLE001
        return False, f"读取表结构失败: {type(exc).__name__}"
    missing = [t for t in REQUIRED_TABLES if t not in names]
    if missing:
        return False, "缺少核心表: " + ", ".join(missing)
    return True, "ok"


def summarize(checks: Iterable[dict[str, Any]]) -> tuple[str, list[str]]:
    """把各项检查压成 ``status`` 与失败原因列表（纯函数，便于单测）。"""
    failed = [c["name"] for c in checks if not c["ok"]]
    return ("ok" if not failed else "degraded"), failed


def log_if_degraded(status: str, failed: list[str]) -> None:
    if status != "ok":
        logger.warning("readiness degraded: %s", ", ".join(failed))
