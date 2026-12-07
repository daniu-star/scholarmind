"""P0-12 前半段：模型失败可解释。

三条不变量：
1. **不泄露**：503 的 message 里不出现异常类名、域名、供应商名、堆栈片段；
   原始异常文本只能出现在 ``details.reason_text`` 之外的地方（本模块不放）。
2. **可区分**：配额耗尽 / 超时 / 熔断冷却 / 凭证失效 / 网络不可达 / 未知
   六种处境给出不同的下一步，且 ``retryable`` 与之一致——凭证失效不该出现「重试」。
3. **可观测**：``/api/v1/health`` 与能力面板都能读到熔断器状态与剩余秒数。
"""
from __future__ import annotations

import time

import pytest

from src.backend.research import model_failures
from src.backend.research.errors import ResearchAPIError
from src.backend.research.runtime import LlmClientAdapter, ModelSnapshot, UnavailableClient
from src.backend.utils import circuit_breaker as cb_module
from src.backend.utils.circuit_breaker import CircuitBreaker


class _FakeLLM:
    """最低限度的 llm_client 替身：可指定抛什么。"""

    def __init__(self, exc: BaseException | None = None):
        self._exc = exc
        self.calls = 0

    async def chat(self, system, user, **kwargs):  # noqa: ANN001
        self.calls += 1
        if self._exc is not None:
            raise self._exc
        return "ok"


def _adapter(exc: BaseException | None = None) -> LlmClientAdapter:
    snap = ModelSnapshot(
        provider="deepseek",
        model="deepseek-flash",
        mode="default",
        captured_at=time.time() and __import__("datetime").datetime(2026, 1, 1),
    )
    return LlmClientAdapter(snap, _FakeLLM(exc))


async def _capture(exc: BaseException | None = None) -> ResearchAPIError:
    with pytest.raises(ResearchAPIError) as info:
        await _adapter(exc).complete("sys", "user")
    return info.value


# ── 分类 ────────────────────────────────────────────────────────────


@pytest.mark.parametrize(
    ("exc", "expected"),
    [
        (TimeoutError("read timeout"), "timeout"),
        (ConnectionError("connection refused"), "network"),
        (RuntimeError("insufficient balance"), "quota"),
        (RuntimeError("401 Unauthorized"), "auth"),
        (ValueError("奇怪的东西"), "unknown"),
    ],
)
def test_classify_by_exception(exc, expected):  # noqa: ANN001
    assert model_failures.classify(exc).kind == expected


def test_classify_none_is_empty_output():
    failure = model_failures.classify(None)
    assert failure.kind == "empty"
    assert failure.retryable is True


def test_auth_failure_is_not_retryable():
    failure = model_failures.classify(RuntimeError("AuthenticationError 401"))
    assert failure.kind == "auth"
    assert failure.retryable is False


def test_unknown_reason_does_not_guess_quota():
    """拿不准时必须落 unknown，不能把未知错误说成「配额耗尽」。"""
    assert model_failures.failure_for_reason("something odd").kind == "unknown"


def test_reason_with_missing_key_is_auth():
    assert model_failures.failure_for_reason("未配置 DEEPSEEK_API_KEY").kind == "auth"


# ── 文案与细节 ──────────────────────────────────────────────────────


def test_message_has_no_exception_text_or_provider():
    failure = model_failures.classify(TimeoutError("httpx.ReadTimeout api.deepseek.com"))
    message = failure.to_message()
    assert "httpx" not in message
    assert "deepseek.com" not in message
    assert "models" not in message.lower()
    assert "超时" in message


def test_details_only_expose_public_fields():
    failure = model_failures.classify(RuntimeError("429 rate limit"), retry_after_seconds=30)
    details = failure.to_details()
    assert set(details) == {"reason", "label", "advice", "retry_after_seconds"}
    assert details["reason"] == "quota"
    assert details["retry_after_seconds"] == 30


def test_retry_after_only_when_known():
    details = model_failures.classify(ValueError("x")).to_details()
    assert "retry_after_seconds" not in details


# ── adapter 行为 ────────────────────────────────────────────────────


@pytest.mark.asyncio
async def test_adapter_hides_exception_class_from_message():
    exc = await _capture(RuntimeError("insufficient balance"))
    assert exc.code == "MODEL_UNAVAILABLE"
    assert exc.status_code == 503
    assert "RuntimeError" not in exc.message
    assert "insufficient" not in exc.message
    assert exc.details["reason"] == "quota"
    assert exc.retryable is True


@pytest.mark.asyncio
async def test_adapter_marks_auth_not_retryable():
    exc = await _capture(RuntimeError("AuthenticationError 401 invalid key"))
    assert exc.details["reason"] == "auth"
    assert exc.retryable is False


@pytest.mark.asyncio
async def test_adapter_reports_circuit_cooldown():
    """熔断打开时，503 里要带剩余冷却秒数；文案要说明会自动恢复。"""
    breaker = cb_module.deepseek_circuit_breaker
    saved = breaker.snapshot()
    try:
        for _ in range(breaker.failure_threshold):
            breaker.record_failure()
        exc = await _capture(TimeoutError("read timeout"))
        # 熔断打开时，分类优先报 circuit 而不是 timeout：
        # 用户要知道的是「还要等多久」，不是「刚才为什么超时」。
        assert exc.details["reason"] == "circuit"
        assert exc.details["retry_after_seconds"] > 0
        assert "自动恢复" in exc.message
    finally:
        breaker.reset()


@pytest.mark.asyncio
async def test_unavailable_client_says_admin_needed():
    client = UnavailableClient("未配置 DEEPSEEK_API_KEY")
    with pytest.raises(ResearchAPIError) as info:
        await client.complete("s", "u")
    exc = info.value
    assert exc.details["reason"] == "auth"
    assert exc.retryable is False
    assert "管理员" in exc.message


# ── 熔断器快照 ──────────────────────────────────────────────────────


def test_breaker_snapshot_shape():
    breaker = CircuitBreaker(name="probe", failure_threshold=2, recovery_timeout=30)
    snap = breaker.snapshot()
    assert snap["state"] == "closed"
    assert snap["failure_threshold"] == 2
    assert snap["retry_after_seconds"] == 0
    breaker.record_failure()
    breaker.record_failure()
    open_snap = breaker.snapshot()
    assert open_snap["state"] == "open"
    assert 0 < open_snap["retry_after_seconds"] <= 30


def test_breaker_snapshot_of_unknown_service_is_none():
    assert model_failures.breaker_snapshot("no-such-service") is None
