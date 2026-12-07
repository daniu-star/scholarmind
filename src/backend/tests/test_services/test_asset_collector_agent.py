"""
素材收集师 Agent 注册测试

背景：素材收集师此前是「前端有入口、后端没注册」的半成品——前端
`src/frontend/src/utils/constants.js` 的 AGENT_META 里有 asset_collector，
但 `src/backend/services/agent/prompt_builder.py` 的 VALID_AGENTS 没有，
`agent_service` 直接回「未知的Agent类型」。本文件锁住四处注册点，
防止后续重构把它们漏掉。
"""
import pytest


def test_asset_collector_in_valid_agents():
    """VALID_AGENTS 必须含 asset_collector，否则对话入口一进来就报未知 Agent。"""
    from ...services.agent.prompt_builder import VALID_AGENTS

    assert "asset_collector" in VALID_AGENTS


def test_asset_collector_has_llm_config():
    """per-agent 温度与 max_tokens 必须显式声明，不能落到默认兜底。"""
    from ...services.agent.prompt_builder import AGENT_LLM_CONFIG, _get_agent_llm_config

    assert "asset_collector" in AGENT_LLM_CONFIG
    cfg = _get_agent_llm_config("asset_collector")
    assert cfg["max_tokens"] >= 1024
    # 素材清单需要稳定输出，温度不应高于 0.6
    assert cfg["temperature"] <= 0.6


def test_asset_collector_stage_name_and_greeting():
    """阶段名与离线开场白都要有，否则降级模式下该 Agent 静默变成「通用助手」。"""
    from ...services.agent.prompt_builder import _AGENT_STAGE_NAMES, _canned_greeting

    assert "asset_collector" in _AGENT_STAGE_NAMES
    greeting = _canned_greeting("asset_collector", {"user_topic": "平台劳动"})
    assert "素材收集师" in greeting
    assert "平台劳动" in greeting
    # 选项必须用方括号包起来，前端靠这个解析成按钮
    assert "[" in greeting and "]" in greeting


def test_asset_collector_template_renders():
    """模板文件必须存在且能被 PromptBuilder 渲染（缺失会静默降级成一句话提示词）。"""
    from ...services.agent.prompt_builder import AGENT_PROMPTS, PromptBuilder

    template = AGENT_PROMPTS["asset_collector"]
    # 模板缺失时 _get_fallback_prompt 只有一行，长度远小于 500
    assert len(template) > 500
    assert "素材收集师" in template

    rendered = PromptBuilder().build(
        "asset_collector",
        context_info="学科: 传播学",
        style_features="- 理论密度: 高",
    )
    assert "传播学" in rendered
    assert "理论密度" in rendered


def test_asset_collector_listed_in_agent_endpoint():
    """GET /agent/agents 的返回体也要含素材收集师（前端 Agent 选择器读它）。"""
    import asyncio

    from ...services.agent_service import AgentService

    service = AgentService(api_key="test-key", base_url="https://api.deepseek.com")
    agents = service.list_agents()
    ids = {a["id"] for a in agents}
    assert "asset_collector" in ids
    item = next(a for a in agents if a["id"] == "asset_collector")
    assert item["name"] == "素材收集师"
    assert item["description"]
