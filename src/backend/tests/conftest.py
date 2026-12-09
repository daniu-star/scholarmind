"""
ScholarMind 测试夹具
使用 httpx.AsyncClient + 内存 SQLite + Mock 服务
"""
from __future__ import annotations

import os

# 测试环境: 禁用速率限制, 避免测试间互相触发 429
os.environ.setdefault("RATE_LIMIT_ENABLED", "false")
# 测试环境: 付费门禁默认关闭。生产靠 Vercel 环境变量开启，若本机 .env 里
# 也写成 true，会让「免费账号能聊 20 次」这类用例在本地意外变成 402。
# 需要验证门禁的用例用 monkeypatch 单独打开。
os.environ["PAID_ONLY_MODE"] = "false"
# P0 Task 3.9: 测试环境注入 JWT_SECRET_KEY（>=32 字符），避免 PyJWT 抛
# InvalidKeyError("HMAC key must not be empty")。settings 在模块导入时读取该 env var。
os.environ.setdefault(
    "JWT_SECRET_KEY",
    "test-secret-key-for-scholarmind-tests-min-32-characters-long",
)

import pytest
import pytest_asyncio
from typing import AsyncGenerator

from httpx import ASGITransport, AsyncClient

from ..db.session import create_async_engine_from_url, create_async_sessionmaker_from_engine, init_db
from ..db.repository.conversation import ConversationRepository
from ..db.repository.skill import SkillRepository
from ..db.repository.chart import ChartRepository


# ── 测试数据库 ──────────────────────────────────────────────

TEST_DATABASE_URL = "sqlite+aiosqlite:///test_scholarmind.db"


@pytest_asyncio.fixture(scope="function")
async def test_db():
    """创建测试数据库会话"""
    engine = create_async_engine_from_url(TEST_DATABASE_URL)
    await init_db(engine)
    session_factory = create_async_sessionmaker_from_engine(engine)

    async with session_factory() as session:
        yield session
        await session.rollback()

    # 清理
    await engine.dispose()


@pytest_asyncio.fixture(scope="function")
async def conv_repo(test_db):
    """对话仓储 fixture"""
    yield ConversationRepository(test_db)


@pytest_asyncio.fixture(scope="function")
async def skill_repo(test_db):
    """技能仓储 fixture"""
    yield SkillRepository(test_db)


@pytest_asyncio.fixture(scope="function")
async def chart_repo(test_db):
    """图表仓储 fixture"""
    yield ChartRepository(test_db)


# ── HTTP 客户端 ─────────────────────────────────────────────

@pytest_asyncio.fixture(scope="function")
async def async_client() -> AsyncGenerator[AsyncClient, None]:
    """异步 HTTP 测试客户端（匿名，未鉴权）"""
    from ..app import create_app

    app = create_app()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as client:
        yield client


@pytest_asyncio.fixture(scope="function")
async def authed_async_client() -> AsyncGenerator[AsyncClient, None]:
    """异步 HTTP 测试客户端（已鉴权，user_id=1）

    P1 Task 12 修复：upload 端点改为强制鉴权后，原 async_client 未带 token
    会被 401 拦截。此 fixture 创建独立 app + SQLite + 种子用户，生成 access
    token 并设置为默认 Authorization header，专供 upload_security 等安全回归测试使用。
    """
    import tempfile
    from ..app import create_app
    from ..db.session import (
        create_async_engine_from_url,
        create_async_sessionmaker_from_engine,
        init_db,
    )
    from ..models.orm import User
    from ..services.auth_service import create_access_token, get_password_hash

    # 独立临时 SQLite（避免污染 test_scholarmind.db）
    tmp_db = tempfile.NamedTemporaryFile(suffix=".db", delete=False)
    tmp_db.close()
    db_url = f"sqlite+aiosqlite:///{tmp_db.name}"

    import os as _os
    _os.environ["DATABASE_URL"] = db_url

    engine = create_async_engine_from_url(db_url)
    await init_db(engine)
    session_factory = create_async_sessionmaker_from_engine(engine)

    # 种子测试用户
    async with session_factory() as session:
        test_user = User(
            username="upload_test_user",
            password_hash=get_password_hash("test_pass_123"),
            nickname="UploadTestUser",
            is_active=True,
            plan="free",
        )
        session.add(test_user)
        await session.commit()
        await session.refresh(test_user)
        user_id = test_user.id

    app = create_app()
    app.state.db_engine = engine
    app.state.db_session_factory = session_factory

    token = create_access_token({"sub": str(user_id), "username": "upload_test_user"})
    transport = ASGITransport(app=app)
    async with AsyncClient(
        transport=transport,
        base_url="http://test",
        headers={"Authorization": f"Bearer {token}"},
    ) as client:
        yield client

    await engine.dispose()
    _os.unlink(tmp_db.name)


# ── Mock 服务 ────────────────────────────────────────────────

@pytest.fixture
def mock_deepseek(monkeypatch):
    """Mock DeepSeek API 调用"""

    class MockResponse:
        class Choice:
            def __init__(self, content):
                self.message = type("Message", (), {"content": content})()

        def __init__(self, content="这是模拟的AI回复"):
            self.choices = [self.Choice(content)]

    class MockChat:
        class Completions:
            async def create(self, **kwargs):
                return MockResponse()

        completions = Completions()

    async def mock_chat_create(*args, **kwargs):
        return MockResponse()

    monkeypatch.setattr(
        "openai.resources.chat.completions.AsyncCompletions.create",
        mock_chat_create,
    )