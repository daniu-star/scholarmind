"""管理员维护 LLM 服务凭证的回归测试。

覆盖：
1. 匿名 → 401；普通用户 → 403（凭证写接口不得对任何登录用户开放）
2. 管理员读取 → 200，且响应里**不出现明文 Key**
3. 管理员写入 → 立即应用到运行时 settings、库里落密文、接口只回后四位
4. api_key 传 None 表示「不改 Key」，旧 Key 不被清空
5. 删除配置 → 回退到环境变量（source=environment），行被移除
6. 自检端点把上游错误原样带回（不吞异常、不返回 500）

测试策略：独立 sqlite + init_db 建表 + 种子 admin/normal，注入 app.state，
不依赖 lifespan；自检用桩替换 ``svc.probe``，避免真实出网。
"""
from __future__ import annotations

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from ...db.session import (
    create_async_engine_from_url,
    create_async_sessionmaker_from_engine,
    init_db,
)
from ...models.orm import LlmConfig, User
from ...services import llm_config_service as svc
from ...services.auth_service import create_access_token, get_password_hash

FAKE_KEY = "sk-test-0123456789abcdef"


async def _seed_users(session_factory) -> tuple[int, int]:
    async with session_factory() as session:
        admin = User(
            username="admin",
            password_hash=get_password_hash("adminpass123"),
            nickname="Admin",
            is_active=True,
            plan="pro",
            role="admin",
        )
        normal = User(
            username="normaluser",
            password_hash=get_password_hash("normalpass123"),
            nickname="Normal",
            is_active=True,
            plan="free",
        )
        session.add_all([admin, normal])
        await session.commit()
        await session.refresh(admin)
        await session.refresh(normal)
        return admin.id, normal.id


@pytest_asyncio.fixture(scope="function")
async def cred_client(tmp_path, monkeypatch):
    db_file = tmp_path / "test_llm_config.db"
    db_url = f"sqlite+aiosqlite:///{db_file.as_posix()}"
    monkeypatch.setattr("src.backend.config.settings.DATABASE_URL", db_url)
    monkeypatch.setattr("src.backend.config.settings.ADMIN_USERNAMES", "admin")

    engine = create_async_engine_from_url(db_url)
    await init_db(engine)
    session_factory = create_async_sessionmaker_from_engine(engine)
    admin_id, normal_id = await _seed_users(session_factory)

    from src.backend.app import create_app

    app = create_app()
    app.state.db_engine = engine
    app.state.db_session_factory = session_factory

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        client._admin_id = admin_id  # type: ignore[attr-defined]
        client._normal_id = normal_id  # type: ignore[attr-defined]
        client._sf = session_factory  # type: ignore[attr-defined]
        yield client

    await engine.dispose()


def _bearer(user_id: int) -> dict[str, str]:
    token = create_access_token({"sub": str(user_id), "username": "test"})
    return {"Authorization": f"Bearer {token}"}


@pytest.mark.asyncio
async def test_anonymous_rejected(cred_client):
    res = await cred_client.get("/api/v1/admin/llm-config")
    assert res.status_code == 401


@pytest.mark.asyncio
async def test_normal_user_forbidden(cred_client):
    res = await cred_client.get(
        "/api/v1/admin/llm-config", headers=_bearer(cred_client._normal_id)
    )
    assert res.status_code == 403


@pytest.mark.asyncio
async def test_admin_read_never_returns_plaintext(cred_client, monkeypatch):
    monkeypatch.setattr("src.backend.config.settings.DEEPSEEK_API_KEY", FAKE_KEY)
    res = await cred_client.get(
        "/api/v1/admin/llm-config", headers=_bearer(cred_client._admin_id)
    )
    assert res.status_code == 200
    body = res.json()["data"]
    assert body["source"] == "environment"
    assert body["has_api_key"] is True
    assert body["api_key_hint"].endswith("cdef")
    assert FAKE_KEY not in res.text  # 明文绝不出现在任何响应里


@pytest.mark.asyncio
async def test_admin_write_applies_immediately_and_masks_key(cred_client, monkeypatch):
    from src.backend.config import settings
    from src.backend.utils.llm_client import llm_client

    monkeypatch.setattr(settings, "DEEPSEEK_BASE_URL", "https://api.deepseek.com")
    llm_client._client = object()  # 制造「已有缓存连接」的状态

    payload = {
        "provider": "custom",
        "base_url": "https://gateway.example.com/v1",
        "model_flash": "gw-fast",
        "model_pro": "gw-pro",
        "api_key": FAKE_KEY,
        "disable_thinking": True,
    }
    res = await cred_client.put(
        "/api/v1/admin/llm-config",
        json=payload,
        headers=_bearer(cred_client._admin_id),
    )
    assert res.status_code == 200, res.text
    data = res.json()["data"]
    assert data["source"] == "database"
    assert data["provider"] == "custom"
    assert data["api_key_hint"].endswith("cdef")
    assert FAKE_KEY not in res.text

    # 立即生效：settings 被改写、客户端缓存被丢弃
    assert settings.DEEPSEEK_BASE_URL == "https://gateway.example.com/v1"
    assert settings.DEEPSEEK_API_KEY == FAKE_KEY
    assert settings.DEEPSEEK_MODEL_FLASH == "gw-fast"
    assert settings.LLM_DISABLE_THINKING is True
    assert llm_client._client is None

    # 库里存的是密文，不是明文
    async with cred_client._sf() as session:
        row = await svc.load_row(session)
        assert row is not None
        assert row.api_key_encrypted and FAKE_KEY not in row.api_key_encrypted
        assert svc.decrypt_api_key(row.api_key_encrypted) == FAKE_KEY


@pytest.mark.asyncio
async def test_write_without_key_keeps_existing_key(cred_client):
    headers = _bearer(cred_client._admin_id)
    base = {
        "provider": "custom",
        "base_url": "https://gateway.example.com/v1",
        "model_flash": "gw-fast",
        "model_pro": "gw-pro",
        "disable_thinking": True,
    }
    first = await cred_client.put(
        "/api/v1/admin/llm-config", json={**base, "api_key": FAKE_KEY}, headers=headers
    )
    assert first.status_code == 200

    # 只改模型、不带 Key
    second = await cred_client.put(
        "/api/v1/admin/llm-config",
        json={**base, "model_flash": "gw-fast-2", "api_key": None},
        headers=headers,
    )
    assert second.status_code == 200
    assert second.json()["data"]["model_flash"] == "gw-fast-2"

    async with cred_client._sf() as session:
        row = await svc.load_row(session)
        assert svc.decrypt_api_key(row.api_key_encrypted) == FAKE_KEY


@pytest.mark.asyncio
async def test_delete_reverts_to_environment(cred_client, monkeypatch):
    monkeypatch.setattr("src.backend.config.settings.DEEPSEEK_BASE_URL", "https://api.deepseek.com")
    headers = _bearer(cred_client._admin_id)
    await cred_client.put(
        "/api/v1/admin/llm-config",
        json={
            "provider": "custom",
            "base_url": "https://gateway.example.com/v1",
            "model_flash": "gw-fast",
            "api_key": FAKE_KEY,
        },
        headers=headers,
    )

    res = await cred_client.delete("/api/v1/admin/llm-config", headers=headers)
    assert res.status_code == 200
    assert res.json()["data"]["source"] == "environment"

    async with cred_client._sf() as session:
        assert await svc.load_row(session) is None


@pytest.mark.asyncio
async def test_probe_reports_upstream_error(cred_client, monkeypatch):
    async def _fake_probe(**_kwargs):
        return {"ok": False, "detail": "AuthenticationError: invalid api key"}

    # 注意：pytest 下测试文件与 app 可能持有同名模块的两个对象，
    # 因此直接打桩「路由模块实际持有的 svc」最稳妥。
    from src.backend.routers import admin_llm_config as router_mod

    monkeypatch.setattr(router_mod.svc, "probe", _fake_probe)
    res = await cred_client.post(
        "/api/v1/admin/llm-config/probe",
        json={"base_url": "https://gateway.example.com/v1", "model": "gw-fast"},
        headers=_bearer(cred_client._admin_id),
    )
    assert res.status_code == 200
    assert res.json()["data"]["ok"] is False
    assert "invalid api key" in res.json()["data"]["detail"]


@pytest.mark.asyncio
async def test_rejects_bad_base_url_and_empty_model(cred_client):
    headers = _bearer(cred_client._admin_id)
    bad_url = await cred_client.put(
        "/api/v1/admin/llm-config",
        json={"provider": "custom", "base_url": "gateway.example.com", "model_flash": "x"},
        headers=headers,
    )
    assert bad_url.status_code == 400

    bad_model = await cred_client.put(
        "/api/v1/admin/llm-config",
        json={"provider": "custom", "base_url": "https://gw.example.com/v1", "model_flash": "  "},
        headers=headers,
    )
    assert bad_model.status_code == 400


@pytest.mark.asyncio
async def test_unknown_provider_rejected(cred_client):
    res = await cred_client.put(
        "/api/v1/admin/llm-config",
        json={
            "provider": "openai",
            "base_url": "https://gw.example.com/v1",
            "model_flash": "x",
        },
        headers=_bearer(cred_client._admin_id),
    )
    assert res.status_code == 400
    assert "不支持的底座" in res.text


def test_encrypt_roundtrip_and_masking():
    cipher = svc.encrypt_api_key(FAKE_KEY)
    assert cipher != FAKE_KEY
    assert svc.decrypt_api_key(cipher) == FAKE_KEY
    assert svc.mask_api_key(FAKE_KEY) == "…cdef"
    assert svc.mask_api_key("short") == "*" * 5
    # 旧密文（换过密钥）应降级为空串而不是抛异常
    assert svc.decrypt_api_key("not-a-fernet-token") == ""
