"""Vercel Python 入口：把 ``/api/py?__p=v1/health`` 还原为真实 ``/api/v1/health``。

Vercel 的 Python 函数只暴露单一路径 ``/api/py``，而应用路由都在 ``/api/v1/...`` 下。
本模块用一个极薄的 ASGI 包装做路径重写，再交给 ``src.backend.app:create_app()``。
"""

from __future__ import annotations

import os
import sys
from urllib.parse import parse_qs, urlencode

# 这个文件就是无服务器入口：默认开启 SERVERLESS_MODE，避免冷启动时抢跑 Alembic
# 迁移（多实例并发迁移会互相踩）。显式设置的环境变量仍然优先。
os.environ.setdefault("SERVERLESS_MODE", "true")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from src.backend.app import create_app  # noqa: E402  (路径注入之后才能导入)

_inner = create_app()


class RewritePath:
    """把 ``__p`` 查询参数折叠回 path，其余查询参数原样保留。"""

    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope.get("type") == "http":
            query = scope.get("query_string", b"").decode("latin-1")
            params = parse_qs(query, keep_blank_values=True)
            raw_path = (params.pop("__p", [""]) or [""])[0].strip("/")
            if raw_path and not raw_path.startswith("api/"):
                new_scope = dict(scope)
                new_scope["path"] = "/api/" + raw_path
                new_scope["raw_path"] = new_scope["path"].encode()
                new_scope["query_string"] = urlencode(params, doseq=True).encode()
                scope = new_scope
        await self.app(scope, receive, send)


app = RewritePath(_inner)
