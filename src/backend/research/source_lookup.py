"""来源解析适配器的生产装配（P0-03）。

背景
====
``research/source_adapters.py`` 只提供适配器协议与注册表，模块自身**不联网**，
HTTP 客户端必须由调用方注入。生产启动代码此前从未注册任何适配器，于是
``evidence_service.resolve_citations()`` 每次都走空注册表，所有引用恒为
``unresolved``（``reason=EXTERNAL_SOURCE_UNAVAILABLE``）。前端却把
"逐条核对到原文"当作卖点——这是「承诺了没做的事」。

本模块只做一件事：在应用启动时把 **DOI → Crossref** 这条真实可用的解析
路径装上。约束：

- **只查 DOI**：``DoiAdapter`` 只处理形如 ``10.xxxx/...`` 的输入；自由文本
  引用不会被猜成某篇论文（AT-018/AT-019 的不补全原则）。
- **可关闭**：``SOURCE_LOOKUP_ENABLED=false`` 时不注册，行为退回旧版
  「全部 unresolved + degraded」，便于离线部署与测试。
- **失败不阻塞启动**：装配异常只记日志，绝不阻止应用启动。
- **幂等**：重复调用不会重复注册（同名适配器原位替换）。
"""
from __future__ import annotations

import logging
from typing import Any, Optional

from ..config import settings
from .source_adapters import (
    CROSSREF_ENDPOINT,
    CROSSREF_PROVIDER,
    DoiAdapter,
    adapter_names,
    register_adapter,
    reset_adapters,
)

logger = logging.getLogger(__name__)

#: 单次元数据查询的超时（秒）。Crossref 正常 1-3s，超过即视为不可用，
#: 由调用方记录为 unresolved，不拖慢用户的来源保存请求。
DEFAULT_TIMEOUT_SECONDS = 6.0


class HttpxJsonClient:
    """最小 HTTP 客户端：只提供 ``DoiAdapter`` 需要的 ``get_json(url)``。

    ``DoiAdapter`` 通过 ``_request_json`` 兼容 ``get_json`` / ``get`` / ``fetch``
    三种形态；这里选最简单的 ``get_json``，返回已解析的 JSON。
    """

    def __init__(self, timeout: float = DEFAULT_TIMEOUT_SECONDS) -> None:
        self._timeout = timeout

    async def get_json(self, url: str) -> Any:
        import httpx  # 延迟导入：离线环境（无 httpx）不应在模块导入期失败

        headers = {
            "Accept": "application/json",
            "User-Agent": (
                "ScholarMind/1.0 (metadata resolution; mailto:"
                f"{getattr(settings, 'CONTACT_EMAIL', '') or 'noreply@example.com'})"
            ),
        }
        async with httpx.AsyncClient(
            timeout=self._timeout, follow_redirects=True
        ) as client:
            response = await client.get(url, headers=headers)
            response.raise_for_status()
            return response.json()


def install_default_adapters(client: Optional[Any] = None) -> tuple[str, ...]:
    """注册生产默认适配器；返回注册后的适配器名元组。

    ``client`` 仅用于测试注入替身；生产传入 ``None`` 时使用
    :class:`HttpxJsonClient`。
    """

    if not getattr(settings, "SOURCE_LOOKUP_ENABLED", True):
        logger.info("source_lookup_disabled reason=SOURCE_LOOKUP_ENABLED")
        return adapter_names()

    http_client = client if client is not None else HttpxJsonClient()
    register_adapter(
        DoiAdapter(
            http_client,
            endpoint=getattr(settings, "CROSSREF_ENDPOINT", CROSSREF_ENDPOINT),
            provider=CROSSREF_PROVIDER,
        )
    )
    names = adapter_names()
    logger.info(f"source_lookup_ready adapters={','.join(names) or 'none'}")
    return names


def reset_default_adapters() -> None:
    """清空注册表（测试与热重载用）。"""

    reset_adapters()


__all__ = [
    "DEFAULT_TIMEOUT_SECONDS",
    "HttpxJsonClient",
    "install_default_adapters",
    "reset_default_adapters",
]
