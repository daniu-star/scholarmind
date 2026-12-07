"""P0-07 回归：错误响应的脱敏与 CORS 策略。

两个独立缺陷，同一个文件：

1. `is_dev = True` 恒真 —— 生产环境 5xx 把 `{exc}` 与异常类型回给前端；
2. `_cors_headers()` 对任意 Origin 回显 `Allow-Origin` + `Allow-Credentials: true` ——
   错误响应变成「任何站点都能带 cookie 读取」的跨域端点。

测试手法：直接构造最小 FastAPI app 并 `register_error_handlers()`，
再用 `settings` 的 `model_copy` 临时覆盖环境，避免整套 create_app 启动。
"""
from __future__ import annotations

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from src.backend.config import settings
from src.backend.core.redaction import (
    GENERIC_INTERNAL_MESSAGE,
    internal_error_message,
    is_production,
)
from src.backend.middleware.error_handler import register_error_handlers

SECRET = "postgresql://user:hunter2@db.internal/scholarmind"


def _make_app() -> FastAPI:
    app = FastAPI()
    register_error_handlers(app)

    @app.get("/boom")
    async def boom():
        raise RuntimeError(SECRET)

    @app.get("/http500")
    async def http500():
        from fastapi import HTTPException

        raise HTTPException(status_code=500, detail=SECRET)

    @app.get("/http422")
    async def http422():
        from fastapi import HTTPException

        raise HTTPException(status_code=422, detail="字段 title 不能为空")

    return app


@pytest.fixture()
def as_production(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "production", raising=False)
    yield


@pytest.fixture()
def as_development(monkeypatch):
    monkeypatch.setattr(settings, "ENVIRONMENT", "development", raising=False)
    yield


# ── 1. 生产环境：错误细节必须被脱敏 ─────────────────────────────


def test_production_redacts_unhandled_exception(as_production):
    assert is_production() is True
    client = TestClient(_make_app(), raise_server_exceptions=False)
    resp = client.get("/boom")

    assert resp.status_code == 500
    body = resp.json()
    assert body["error"]["message"] == GENERIC_INTERNAL_MESSAGE
    # `details` 为 None 时序列化层会整个省掉该键，故用 get 判空
    assert body["error"].get("details") is None
    # 关键断言：堆栈线索与凭据都不得出现
    assert "hunter2" not in resp.text
    assert "RuntimeError" not in resp.text
    assert "db.internal" not in resp.text


def test_production_redacts_http_500_detail(as_production):
    client = TestClient(_make_app(), raise_server_exceptions=False)
    resp = client.get("/http500")

    assert resp.status_code == 500
    assert resp.json()["error"]["message"] == GENERIC_INTERNAL_MESSAGE
    assert "hunter2" not in resp.text


def test_production_keeps_4xx_detail(as_production):
    """4xx 是给用户看的，不能被脱敏掉——否则表单错误会变成「服务器内部错误」。"""
    client = TestClient(_make_app(), raise_server_exceptions=False)
    resp = client.get("/http422")

    assert resp.status_code == 422
    assert "字段 title 不能为空" in resp.text


def test_development_keeps_detail(as_development):
    """开发环境保留原文，否则本地调试无法定位。"""
    assert is_production() is False
    assert SECRET in internal_error_message(RuntimeError(SECRET))

    client = TestClient(_make_app(), raise_server_exceptions=False)
    resp = client.get("/boom")
    assert resp.status_code == 500
    assert "hunter2" in resp.text


# ── 2. CORS：错误响应复用白名单，不再回显任意 Origin ──────────────

EVIL_ORIGIN = "https://evil.example.com"


@pytest.fixture()
def whitelist(monkeypatch):
    monkeypatch.setattr(
        settings, "CORS_ORIGINS", ["https://www.quannengyanjiu.cn"], raising=False
    )
    monkeypatch.setattr(settings, "CORS_ALLOW_ALL_IN_DEV", False, raising=False)
    yield


def test_error_response_does_not_echo_unknown_origin(as_production, whitelist):
    client = TestClient(_make_app(), raise_server_exceptions=False)
    resp = client.get("/http422", headers={"Origin": EVIL_ORIGIN})

    assert resp.headers.get("access-control-allow-origin") is None
    assert resp.headers.get("access-control-allow-credentials") is None


def test_error_response_allows_whitelisted_origin(as_production, whitelist):
    good = "https://www.quannengyanjiu.cn"
    client = TestClient(_make_app(), raise_server_exceptions=False)
    resp = client.get("/http422", headers={"Origin": good})

    assert resp.headers.get("access-control-allow-origin") == good
    assert resp.headers.get("access-control-allow-credentials") == "true"
    assert resp.headers.get("vary") == "Origin"


def test_error_response_without_origin_is_unchanged(as_production, whitelist):
    """curl / 健康检查脚本不带 Origin，保持旧行为以免误伤。"""
    client = TestClient(_make_app(), raise_server_exceptions=False)
    resp = client.get("/http422")

    assert resp.headers.get("access-control-allow-origin") == "*"
