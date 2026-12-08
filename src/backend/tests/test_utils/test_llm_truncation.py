# -*- coding: utf-8 -*-
"""B3-2 的测试：截断必须在两个入口都被标出来，不能只写日志。

覆盖：
1. LLMResponse 默认不截断；finish_reason == "length" 时 truncated 为 True
2. 非流式 chat / chat_messages / chat_vision 三处都按 finish_reason 判定
3. finish_reason 读不到（老网关/非字符串）时不误判为截断
4. AgentService.chat 的返回值带 truncated
5. AgentService.stream_chat 的 done 事件带 truncated
"""
from __future__ import annotations

from unittest.mock import AsyncMock, MagicMock

import pytest

from src.backend.utils.llm_client import LLMClient, LLMResponse, _finish_reason


def _completion(content: str = "半截答案", finish_reason="length"):
    msg = MagicMock()
    msg.content = content
    choice = MagicMock()
    choice.message = msg
    choice.finish_reason = finish_reason
    resp = MagicMock()
    resp.choices = [choice]
    resp.usage = None
    return resp


@pytest.fixture
def llm(monkeypatch):
    monkeypatch.setattr("src.backend.config.settings.DEEPSEEK_API_KEY", "sk-test")
    monkeypatch.setattr("src.backend.config.settings.LLM_MAX_RETRIES", 1)
    monkeypatch.setattr("src.backend.config.settings.LLM_RETRY_INITIAL_DELAY", 0)
    client = LLMClient()
    client._client = MagicMock()
    return client


def _service():
    """真实例，但只用到 chat / stream_chat 的内部编排。"""
    from src.backend.services.agent_service import AgentService

    return AgentService(api_key="sk-test", model="deepseek-chat")


def _stub(service, monkeypatch, stream=None, unary=None):
    """把 LLM 调用替换掉，其余（历史、日志、技能）保持真实或打桩。"""
    import src.backend.services.agent_service as mod

    monkeypatch.setattr(service, "_use_db", False)
    monkeypatch.setattr(service, "_log_agent_execution", AsyncMock())
    monkeypatch.setattr(service, "_save_conversation", lambda *a, **k: None)
    monkeypatch.setattr(service._skills, "parse_options", lambda *a, **k: [])
    monkeypatch.setattr(service._skills, "detect_skills", lambda *a, **k: [])
    monkeypatch.setattr(service, "_detect_skill_hint", lambda *a, **k: None)
    if unary is not None:
        monkeypatch.setattr(mod.llm_client, "chat_messages", AsyncMock(return_value=unary))
    if stream is not None:
        monkeypatch.setattr(mod.llm_client, "chat_messages", stream)


# ── LLMResponse ───────────────────────────────────────────

def test_response_defaults_to_not_truncated():
    assert LLMResponse(content="完整").truncated is False


def test_response_accepts_truncated_flag():
    assert LLMResponse(content="半截", truncated=True).truncated is True


# ── _finish_reason 的容错 ─────────────────────────────────

def test_finish_reason_reads_string():
    assert _finish_reason(_completion(finish_reason="length")) == "length"
    assert _finish_reason(_completion(finish_reason="stop")) == "stop"


def test_finish_reason_missing_choices_returns_none():
    resp = MagicMock()
    resp.choices = []
    assert _finish_reason(resp) is None


def test_finish_reason_non_string_returns_none():
    """兼容网关偶发返回非字符串，不能让它被当成 length 或当成 stop。"""
    assert _finish_reason(_completion(finish_reason=None)) is None
    assert _finish_reason(_completion(finish_reason=123)) is None


# ── 三处非流式路径 ────────────────────────────────────────

@pytest.mark.asyncio
async def test_chat_marks_truncated(llm):
    llm._client.chat.completions.create = AsyncMock(return_value=_completion())
    resp = await llm.chat(system="s", user="u")
    assert resp.truncated is True
    assert resp.content == "半截答案"


@pytest.mark.asyncio
async def test_chat_not_truncated_on_stop(llm):
    llm._client.chat.completions.create = AsyncMock(
        return_value=_completion(content="完整答案", finish_reason="stop")
    )
    resp = await llm.chat(system="s", user="u")
    assert resp.truncated is False


@pytest.mark.asyncio
async def test_chat_messages_sync_marks_truncated(llm):
    """非流式对话（AgentService.chat 走这条）必须能识别截断。"""
    llm._client.chat.completions.create = AsyncMock(return_value=_completion())
    resp = await llm.chat_messages(messages=[{"role": "user", "content": "hi"}])
    assert resp.truncated is True


@pytest.mark.asyncio
async def test_chat_vision_marks_truncated(llm):
    llm._client.chat.completions.create = AsyncMock(return_value=_completion())
    resp = await llm.chat_vision(
        system="s", user_text="u", image_base64="AAAA"
    )
    assert resp.truncated is True


# ── 两个入口把它们传出去 ──────────────────────────────────

@pytest.mark.asyncio
async def test_agent_chat_result_carries_truncated(monkeypatch):
    service = _service()
    _stub(service, monkeypatch, unary=LLMResponse(content="半截回答", truncated=True))

    result = await service.chat(
        message="hi", agent_id="researcher", session_id="sess-123", user_id=1
    )

    assert result["truncated"] is True
    assert result["reply"] == "半截回答"


@pytest.mark.asyncio
async def test_agent_chat_not_truncated_by_default(monkeypatch):
    service = _service()
    _stub(service, monkeypatch, unary=LLMResponse(content="完整回答", truncated=False))

    result = await service.chat(
        message="hi", agent_id="researcher", session_id="sess-123", user_id=1
    )

    assert result["truncated"] is False


@pytest.mark.asyncio
async def test_stream_done_event_carries_truncated(monkeypatch):
    from src.backend.utils.llm_client import LLMTruncatedError

    service = _service()

    async def fake_stream(**_kwargs):
        yield "前半段"
        raise LLMTruncatedError("truncated")

    _stub(service, monkeypatch, stream=fake_stream)

    events = [
        ev
        async for ev in service.stream_chat(
            message="hi", agent_id="researcher", session_id="sess-123", user_id=1
        )
    ]

    tokens = [e for e in events if e.get("type") == "token"]
    done = [e for e in events if e.get("type") == "done"]
    assert tokens and tokens[0]["content"] == "前半段"
    assert done and done[0]["truncated"] is True


@pytest.mark.asyncio
async def test_stream_done_event_not_truncated_normally(monkeypatch):
    service = _service()

    async def fake_stream(**_kwargs):
        yield "完整"
        yield "回答"

    _stub(service, monkeypatch, stream=fake_stream)

    events = [
        ev
        async for ev in service.stream_chat(
            message="hi", agent_id="researcher", session_id="sess-123", user_id=1
        )
    ]

    done = [e for e in events if e.get("type") == "done"]
    assert done and done[0]["truncated"] is False

def test_chat_response_schema_keeps_truncated_flag():
    """服务层返回的 truncated 必须能穿过 ChatResponse。

    这条是线上抓到的：服务层已经加了 truncated，但 ChatResponse 没这个字段，
    Pydantic 默认 extra=ignore，构造时静默丢掉 —— 前端永远收不到标记，
    功能看起来「做了」实际没生效。schema 层必须有独立断言。
    """
    from src.backend.models.schemas.agent import ChatResponse

    parsed = ChatResponse(reply="前半段", options=[], truncated=True)
    assert parsed.truncated is True
    assert ChatResponse(reply="x", truncated=True).model_dump()["truncated"] is True
    assert ChatResponse(reply="x").truncated is False
