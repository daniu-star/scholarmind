"""手机号账户、免费对话额度与付费 Pipeline 权益测试。"""

from __future__ import annotations

import re

import pytest
from datetime import datetime, timezone
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from ..config import settings
from sqlalchemy import func, select

from ..db.session import (
    create_async_engine_from_url,
    create_async_sessionmaker_from_engine,
    init_db,
)
from ..services.entitlement_service import EntitlementError, EntitlementService
from ..services import email_service
from ..models.orm import VerificationCode


@pytest_asyncio.fixture
async def account_client(tmp_path, monkeypatch):
    db_url = f"sqlite+aiosqlite:///{(tmp_path / 'accounts.db').as_posix()}"
    monkeypatch.setattr("src.backend.config.settings.DATABASE_URL", db_url)
    monkeypatch.setattr("src.backend.config.settings.PAYMENT_ENABLED", False)

    engine = create_async_engine_from_url(db_url)
    await init_db(engine)
    session_factory = create_async_sessionmaker_from_engine(engine)

    from ..app import create_app

    app = create_app()
    app.state.db_engine = engine
    app.state.db_session_factory = session_factory
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as client:
        client.session_factory = session_factory  # type: ignore[attr-defined]
        yield client
    await engine.dispose()


async def _register(client: AsyncClient, phone: str = "13800138000") -> dict:
    response = await client.post(
        "/api/v1/auth/register",
        json={"phone": phone, "password": "SecurePass123", "nickname": "测试用户"},
    )
    assert response.status_code == 200, response.text
    return response.json()


async def _expire_trial(client: AsyncClient, user_id: int) -> None:
    """把试用额度清零，用于验证“试用结束后”的付费墙行为。"""
    from sqlalchemy import text

    async with client.session_factory() as db:  # type: ignore[attr-defined]
        await db.execute(
            text(
                "UPDATE user_quotas SET external_review_expires_at = NULL, "
                "shared_pipeline_credits = 0, trial_generation_credits = 0, "
                "trial_revision_credits = 0 WHERE user_id = :uid"
            ),
            {"uid": user_id},
        )
        await db.commit()


@pytest.mark.asyncio
async def test_phone_register_login_and_initial_20_free_chats(account_client):
    registered = await _register(account_client, "138 0013 8000")
    assert registered["user"]["phone"] == "+86138****00"
    assert registered["entitlements"]["free_chats_remaining"] == 20
    # 注册即给一次完整体验：7 天内全文诊断可用，另给 3 次「采纳修改」额度。
    # 生成/写作不在试用范围内（FREE_TRIAL_GENERATION_CREDITS 默认 0）。
    access = registered["entitlements"]["pipeline_access"]
    assert access == {
        "generation": False,
        "external_review": True,
        "modification": True,
    }
    assert registered["entitlements"]["external_review_active"] is True
    assert registered["entitlements"]["trial_revision_credits"] == settings.FREE_TRIAL_PIPELINE_CREDITS
    assert registered["entitlements"]["trial_generation_credits"] == 0
    assert registered["entitlements"]["shared_pipeline_credits"] == 0

    login = await account_client.post(
        "/api/v1/auth/login",
        json={"phone": "+86 138-0013-8000", "password": "SecurePass123"},
    )
    assert login.status_code == 200, login.text
    body = login.json()
    assert body["user"]["phone"] == "+86138****00"
    assert body["entitlements"]["free_chats_remaining"] == 20

    me = await account_client.get(
        "/api/v1/auth/me",
        headers={"Authorization": f"Bearer {body['access_token']}"},
    )
    assert me.status_code == 200
    assert me.json()["entitlements"]["free_chats_remaining"] == 20


@pytest.mark.asyncio
async def test_duplicate_normalized_phone_is_rejected(account_client):
    await _register(account_client, "13800138000")
    duplicate = await account_client.post(
        "/api/v1/auth/register",
        json={
            "phone": "+86 138 0013 8000",
            "password": "AnotherPass123",
        },
    )
    assert duplicate.status_code == 409


@pytest.mark.asyncio
async def test_free_chat_quota_is_atomic_and_stops_at_20(account_client):
    registered = await _register(account_client)
    user_id = registered["user"]["id"]

    async with account_client.session_factory() as db:  # type: ignore[attr-defined]
        for remaining in range(19, -1, -1):
            usage = await EntitlementService.consume_chat(db, user_id)
            assert usage["free_chats_remaining"] == remaining
        with pytest.raises(EntitlementError) as exc:
            await EntitlementService.consume_chat(db, user_id)
        assert exc.value.code == "CHAT_QUOTA_EXHAUSTED"


@pytest.mark.asyncio
async def test_trial_credit_covers_modification_but_not_generation(account_client):
    """试用额度只买「一次完整体验」：修改能用 3 次，生成立刻付费墙。"""
    registered = await _register(account_client, "13700137000")
    user_id = registered["user"]["id"]

    async with account_client.session_factory() as db:  # type: ignore[attr-defined]
        with pytest.raises(EntitlementError) as gen_error:
            await EntitlementService.consume_pipeline(db, user_id, "generation")
        assert gen_error.value.code == "PAYMENT_REQUIRED"

        for remaining in (2, 1, 0):
            usage = await EntitlementService.consume_pipeline(db, user_id, "modification")
            assert usage["consumed"] == "trial_revision_credit"
            snapshot = await EntitlementService.get_snapshot(db, user_id)
            assert snapshot["trial_revision_credits"] == remaining

        with pytest.raises(EntitlementError) as mod_error:
            await EntitlementService.consume_pipeline(db, user_id, "modification")
        assert mod_error.value.code == "PAYMENT_REQUIRED"


@pytest.mark.asyncio
async def test_new_user_trial_grants_one_full_experience_then_expires(account_client):
    registered = await _register(account_client, "13900139000")
    entitlements = registered["entitlements"]
    assert entitlements["external_review_active"] is True
    assert entitlements["trial_revision_credits"] == settings.FREE_TRIAL_PIPELINE_CREDITS
    assert entitlements["shared_pipeline_credits"] == 0
    assert entitlements["pipeline_access"]["generation"] is False
    assert entitlements["membership_active"] is False

    expires = datetime.fromisoformat(entitlements["external_review_expires_at"]).replace(
        tzinfo=None
    )
    remaining_days = (expires - datetime.now(timezone.utc).replace(tzinfo=None)).days
    assert settings.FREE_TRIAL_DAYS - 1 <= remaining_days <= settings.FREE_TRIAL_DAYS

    await _expire_trial(account_client, registered["user"]["id"])
    auth = {"Authorization": f"Bearer {registered['access_token']}"}
    me = await account_client.get("/api/v1/auth/me", headers=auth)
    assert me.status_code == 200
    after = me.json()["entitlements"]
    assert after["external_review_active"] is False
    assert after["pipeline_access"]["external_review"] is False


@pytest.mark.asyncio
async def test_all_three_quick_pipelines_reject_user_without_entitlement(account_client):
    registered = await _register(account_client)
    await _expire_trial(account_client, registered["user"]["id"])
    auth = {"Authorization": f"Bearer {registered['access_token']}"}

    generation = await account_client.post(
        "/api/v1/paper-pipeline/start",
        headers=auth,
        json={
            "session_id": "s-free",
            "agent_id": "researcher",
            "guidance_data": {"topic": "测试"},
        },
    )
    assert generation.status_code == 402
    assert generation.json()["error"]["code"] == "PAYMENT_REQUIRED"

    for capability in ("external_review", "modification"):
        review = await account_client.post(
            "/api/v1/paper-review/start",
            headers=auth,
            json={
                "paper_text": "这是一段足够长的测试论文正文，用来验证免费用户不能启动付费快速通道。",
                "pipeline_type": capability,
            },
        )
        assert review.status_code == 402
        assert review.json()["error"]["code"] == "PAYMENT_REQUIRED"


@pytest.mark.asyncio
async def test_four_products_grant_exact_entitlements(account_client):
    registered = await _register(account_client)
    user_id = registered["user"]["id"]
    await _expire_trial(account_client, user_id)

    async with account_client.session_factory() as db:  # type: ignore[attr-defined]
        await EntitlementService.grant_product(db, user_id, "paper_once", "test-1")
        snapshot = await EntitlementService.get_snapshot(db, user_id)
        assert snapshot["generation_credits"] == 1
        assert snapshot["modification_credits"] == 0
        await EntitlementService.consume_pipeline(db, user_id, "generation")
        with pytest.raises(EntitlementError):
            await EntitlementService.consume_pipeline(db, user_id, "generation")

        await EntitlementService.grant_product(db, user_id, "paper_bundle_5", "test-2")
        snapshot = await EntitlementService.get_snapshot(db, user_id)
        assert snapshot["shared_pipeline_credits"] == 5
        assert snapshot["external_review_active"] is True
        await EntitlementService.consume_pipeline(db, user_id, "modification")
        assert (await EntitlementService.get_snapshot(db, user_id))["shared_pipeline_credits"] == 4

        await EntitlementService.grant_product(db, user_id, "monthly_all", "test-3")
        snapshot = await EntitlementService.get_snapshot(db, user_id)
        assert snapshot["unlimited_pipeline"] is True
        assert snapshot["unlimited_chat"] is True
        assert snapshot["model_tier"] == "flash"

        await EntitlementService.grant_product(db, user_id, "monthly_pro", "test-4")
        snapshot = await EntitlementService.get_snapshot(db, user_id)
        assert snapshot["unlimited_pipeline"] is True
        assert snapshot["model_tier"] == "pro"


@pytest.mark.asyncio
async def test_payment_catalog_has_the_four_required_prices(account_client):
    response = await account_client.get("/api/v1/payment/packages")
    assert response.status_code == 200, response.text
    assert {package["id"]: package["amount_cents"] for package in response.json()["packages"]} == {
        "paper_once": 499,
        "paper_bundle_5": 1999,
        "monthly_all": 3990,
        "monthly_pro": 5990,
    }


@pytest.mark.asyncio
async def test_email_delivery_failure_never_leaks_a_login_code(account_client, monkeypatch):
    monkeypatch.setattr("src.backend.routers.auth.settings.ENVIRONMENT", "production")

    async def fail_delivery(code: str, target: str) -> None:
        raise RuntimeError(f"smtp-secret-error code={code} target={target}")

    monkeypatch.setattr(
        "src.backend.routers.auth.send_code_background",
        fail_delivery,
    )
    response = await account_client.post(
        "/api/v1/auth/send-code",
        json={"target": "security-test@example.com", "purpose": "login"},
    )

    assert response.status_code == 503
    response_text = response.text
    assert "smtp-secret-error" not in response_text
    assert "security-test@example.com" not in response_text
    assert re.search(r"\b\d{6}\b", response_text) is None

    async with account_client.session_factory() as db:  # type: ignore[attr-defined]
        count = await db.scalar(
            select(func.count(VerificationCode.id)).where(VerificationCode.target == "security-test@example.com")
        )
    assert count == 0


@pytest.mark.asyncio
async def test_loopback_development_code_login_is_immediate(account_client, monkeypatch):
    monkeypatch.setattr("src.backend.routers.auth.settings.ENVIRONMENT", "development")

    async def should_not_call_external_email(code: str, target: str) -> None:
        raise AssertionError("loopback development must not wait for external email")

    monkeypatch.setattr(
        "src.backend.routers.auth.send_code_background",
        should_not_call_external_email,
    )
    target = "local-login-check@example.invalid"
    response = await account_client.post(
        "/api/v1/auth/send-code",
        json={"target": target, "purpose": "login"},
    )

    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["email_sent"] is False
    assert payload["delivery_mode"] == "local"
    assert re.fullmatch(r"\d{6}", payload["code"])

    login = await account_client.post(
        "/api/v1/auth/login",
        json={"email": target, "code": payload["code"]},
    )
    assert login.status_code == 200, login.text
    assert login.json()["access_token"]

def _patch_email_settings(monkeypatch, **values):
    """同时命中 src.backend.* 与 backend.* 两套模块实例（仓库里两者都存在）。"""
    import importlib

    seen = 0
    for name in ("src.backend.services.email_service", "backend.services.email_service"):
        try:
            module = importlib.import_module(name)
        except Exception:  # pragma: no cover - 另一套命名空间不存在时跳过
            continue
        for key, value in values.items():
            monkeypatch.setattr(module.settings, key, value)
        seen += 1
    assert seen >= 1


def _patch_tcp_reachable(monkeypatch, ok: bool):
    import importlib

    for name in ("src.backend.services.email_service", "backend.services.email_service"):
        try:
            module = importlib.import_module(name)
        except Exception:  # pragma: no cover
            continue
        monkeypatch.setattr(module, "_tcp_reachable", lambda host, port, timeout=1.5: ok)


@pytest.mark.asyncio
async def test_email_capability_reports_missing_channel(account_client, monkeypatch):
    _patch_email_settings(monkeypatch, SMTP_USER="", SMTP_PASSWORD="", RESEND_API_KEY="")

    response = await account_client.get("/api/v1/auth/email-capability")

    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["available"] is False
    assert payload["smtp"] is False and payload["resend"] is False
    assert "未配置发信通道" in payload["hint"]


@pytest.mark.asyncio
async def test_send_code_refuses_when_no_channel_configured(account_client, monkeypatch):
    """没有发信通道时直接拒绝，不要先建码再等 5 秒超时。"""
    _patch_email_settings(monkeypatch, SMTP_USER="", SMTP_PASSWORD="", RESEND_API_KEY="")
    monkeypatch.setattr(
        "src.backend.routers.auth._is_local_development_request", lambda request: False
    )

    async def must_not_send(code: str, target: str) -> None:
        raise AssertionError("未配置发信通道时不应尝试投递")

    monkeypatch.setattr("src.backend.routers.auth.send_code_background", must_not_send)

    response = await account_client.post(
        "/api/v1/auth/send-code",
        json={"target": "no-channel@example.com", "purpose": "login"},
    )

    assert response.status_code == 503, response.text
    assert "未配置发信通道" in response.text
    async with account_client.session_factory() as db:  # type: ignore[attr-defined]
        count = await db.scalar(
            select(func.count(VerificationCode.id)).where(
                VerificationCode.target == "no-channel@example.com"
            )
        )
    assert count == 0


@pytest.mark.asyncio
async def test_send_code_still_reaches_delivery_when_channel_configured(account_client, monkeypatch):
    _patch_email_settings(
        monkeypatch, SMTP_USER="sender@example.com", SMTP_PASSWORD="app-password", RESEND_API_KEY=""
    )
    _patch_tcp_reachable(monkeypatch, True)
    monkeypatch.setattr(
        "src.backend.routers.auth._is_local_development_request", lambda request: False
    )

    async def fail_delivery(code: str, target: str) -> None:
        raise email_service.EmailSendError("smtp down")

    monkeypatch.setattr("src.backend.routers.auth.send_code_background", fail_delivery)

    capability = await account_client.get("/api/v1/auth/email-capability")
    assert capability.json()["available"] is True

    response = await account_client.post(
        "/api/v1/auth/send-code",
        json={"target": "has-channel@example.com", "purpose": "login"},
    )

    assert response.status_code == 503, response.text
    assert "未配置发信通道" not in response.text
    assert "暂时无法发送" in response.text

@pytest.mark.asyncio
async def test_email_capability_reports_unreachable_smtp(account_client, monkeypatch):
    """账号配了但端口连不上时，也要如实返回不可用（前端据此隐藏入口）。"""
    _patch_email_settings(
        monkeypatch, SMTP_USER="sender@example.com", SMTP_PASSWORD="app-password", RESEND_API_KEY=""
    )
    _patch_tcp_reachable(monkeypatch, False)

    response = await account_client.get("/api/v1/auth/email-capability")

    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["smtp"] is True
    assert payload["smtp_reachable"] is False
    assert payload["available"] is False
    assert "不可达" in payload["hint"]


@pytest.mark.asyncio
async def test_paid_only_mode_blocks_free_user_until_paid(account_client, monkeypatch):
    """PAID_ONLY_MODE 开启后：未付费账号连对话都进不去，付费后放行。

    门禁只认「真金白银」：会员有效期、外审权益，或付费额度；
    注册赠送的试用额度不算，否则门禁形同虚设。
    """
    monkeypatch.setattr(settings, "PAID_ONLY_MODE", True)
    registered = await _register(account_client, "13900139000")
    user_id = registered["user"]["id"]

    async with account_client.session_factory() as db:  # type: ignore[attr-defined]
        # 1) 免费账号：对话与管线都被拦下，错误码统一为 PAYMENT_REQUIRED
        with pytest.raises(EntitlementError) as chat_exc:
            await EntitlementService.consume_chat(db, user_id)
        assert chat_exc.value.code == "PAYMENT_REQUIRED"

        with pytest.raises(EntitlementError) as pipe_exc:
            await EntitlementService.consume_pipeline(db, user_id, "generation")
        assert pipe_exc.value.code == "PAYMENT_REQUIRED"

        # 2) 试用额度不算付费
        quota = await EntitlementService.ensure_quota(db, user_id)
        quota.trial_generation_credits = 3
        await db.commit()
        with pytest.raises(EntitlementError):
            await EntitlementService.require_paid_access(db, user_id, "智能对话")

        # 3) 购买后（持有付费额度）放行
        quota = await EntitlementService.ensure_quota(db, user_id)
        quota.generation_credits = 1
        await db.commit()
        await EntitlementService.require_paid_access(db, user_id, "智能对话")
        snapshot = await EntitlementService.consume_chat(db, user_id)
        assert snapshot["consumed"] == "free_chat"
