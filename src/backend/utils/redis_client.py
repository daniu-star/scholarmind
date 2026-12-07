"""
Redis 异步客户端单例

提供 redis.asyncio.Redis 的单例访问，供：
- PipelineStateRepo 持久化 pipeline/review 状态
- RedisRateLimitMiddleware 分布式限流
- 其他需要共享状态的场景

特性：
- 懒加载，首次调用时初始化
- ping 健康检查
- 不可用时返回 None（调用方需自行降级）
"""
from __future__ import annotations

import structlog
from typing import Optional

from src.backend.config import settings

logger = structlog.get_logger(__name__)


def _mask_redis_url(url: str) -> str:
    """脱敏 Redis URL 中的密码，避免日志泄露。

    redis://user:password@host:6379/0 → redis://user:***@host:6379/0
    """
    import re
    return re.sub(r"://([^:]*):([^@]*)@", r"://\1:***@", url)

# redis.asyncio 在 Python 3.8+ 可用
try:
    import redis.asyncio as aioredis
    _REDIS_AVAILABLE = True
except ImportError:  # pragma: no cover
    _REDIS_AVAILABLE = False
    aioredis = None  # type: ignore


_redis_client: Optional["aioredis.Redis"] = None
_redis_available: Optional[bool] = None  # None=未检测, True=可用, False=不可用


def _is_hello_unsupported(exc: Exception) -> bool:
    """判断异常是否为「Redis 版本过低、不认识 HELLO 握手命令」。"""
    text = str(exc).lower()
    return "unknown command" in text and "hello" in text


async def _quiet_close(client) -> None:
    try:
        await client.aclose()
    except Exception:
        pass


async def create_redis_client(url: str, **kwargs):
    """创建并验证一个可用的 Redis 客户端（带旧版协议回退）。

    redis-py 8 建连时会发 ``HELLO``；Redis 4/5 不认识该命令，返回
    ``ResponseError: unknown command 'HELLO'``。若直接放弃，限流中间件会对
    ``/api/v1/agent/chat`` 等路径 fail-closed 返回 503，聊天功能整体不可用。
    因此这里探测失败后回退到 RESP2（``protocol=2``，不发 HELLO）再试一次。
    """
    client = aioredis.from_url(url, **kwargs)
    try:
        await client.ping()
        return client
    except Exception as exc:
        await _quiet_close(client)
        if not _is_hello_unsupported(exc):
            raise
        logger.info(f"redis_hello_unsupported url={_mask_redis_url(url)} fallback=protocol2")
    client = aioredis.from_url(url, protocol=2, **kwargs)
    try:
        await client.ping()
    except Exception:
        await _quiet_close(client)
        raise
    return client


async def get_redis() -> Optional["aioredis.Redis"]:
    """获取 Redis 异步客户端单例

    Returns:
        redis.asyncio.Redis 实例；若 Redis 不可用则返回 None
    """
    global _redis_client, _redis_available

    if not _REDIS_AVAILABLE:
        if _redis_available is None:
            logger.warning("redis_package_unavailable hint=pip install redis>=5.0.0")
            _redis_available = False
        return None

    if _redis_client is not None and _redis_available:
        return _redis_client

    if _redis_available is False:
        return None

    try:
        _redis_client = await create_redis_client(
            settings.REDIS_URL,
            encoding="utf-8",
            decode_responses=True,
            socket_connect_timeout=2,
            socket_timeout=5,
        )
        _redis_available = True
        logger.info(f"redis_connected url={_mask_redis_url(settings.REDIS_URL)}")
        return _redis_client
    except Exception as e:
        _redis_available = False
        _redis_client = None
        logger.warning(
            f"redis_unavailable url={_mask_redis_url(settings.REDIS_URL)} error={e} hint=Pipeline 状态将降级为内存模式"
        )
        return None


async def close_redis() -> None:
    """关闭 Redis 连接（应用 shutdown 时调用）"""
    global _redis_client, _redis_available
    if _redis_client is not None:
        try:
            await _redis_client.close()
        except Exception as e:
            logger.warning(f"redis_close_error error={e}")
        finally:
            _redis_client = None
            _redis_available = None


def is_redis_available() -> bool:
    """查询 Redis 是否可用（必须先调用 get_redis 检测）"""
    return bool(_redis_available)


async def reset_redis_state() -> None:
    """重置 Redis 状态（仅供测试使用）"""
    global _redis_client, _redis_available
    if _redis_client is not None:
        try:
            await _redis_client.close()
        except Exception:
            pass
    _redis_client = None
    _redis_available = None
