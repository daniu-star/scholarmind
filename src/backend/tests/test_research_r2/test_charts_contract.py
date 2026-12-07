"""图表端点的契约基线（M5：把「声明已交付、实际不存在」钉成可执行断言）。

背景：``docs/reports/R2_INTERFACE_SPEC.md`` 与 ``R2_DELIVERY.md:56`` 都声明
图表能力已交付 ``503 CHART_CAPABILITY_DISABLED``，但代码里既没有渲染服务，
也没有 ``/charts`` 路由——端到端闸门第一次真跑就撞出 404（见 M5-verify 第六节）。

本用例锁住两件事：
1. 开关关闭（``ENABLE_VERIFIED_CHARTS=False``，即当前默认）时必须回 **503**
   而不是 404，调用方据此显示「能力关闭」而不是「功能坏了」；
2. 开关打开但渲染器仍缺失时必须回 **501 CHART_NOT_IMPLEMENTED**，
   不允许静默返回空图或伪造产物——一旦渲染器落地，这条会自动变红，
   提醒把断言改成真实出图校验。
"""

from __future__ import annotations

import pytest

from ..test_research.conftest import assert_error
from .conftest import patch_switch

CHART_BODY = {
    "document_id": "rver_missing",
    "chart_type": "scatter_density",
    "columns": {"x": "年份", "y": "比例"},
}


@pytest.mark.asyncio
async def test_charts_reports_capability_disabled(client_a, monkeypatch) -> None:
    patch_switch(monkeypatch, "ENABLE_VERIFIED_CHARTS", False)
    response = await client_a.post("/api/v1/research/charts", json=CHART_BODY)
    payload = assert_error(response, 503, "CHART_CAPABILITY_DISABLED")
    assert payload.get("details", {}).get("gate") == "AT-055"


@pytest.mark.asyncio
async def test_charts_fails_loudly_when_enabled_without_renderer(client_a, monkeypatch) -> None:
    patch_switch(monkeypatch, "ENABLE_VERIFIED_CHARTS", True)
    response = await client_a.post("/api/v1/research/charts", json=CHART_BODY)
    payload = assert_error(response, 501, "CHART_NOT_IMPLEMENTED")
    assert payload.get("details", {}).get("reason") == "renderer_missing"


@pytest.mark.asyncio
async def test_charts_requires_authentication(anon_client) -> None:
    response = await anon_client.post("/api/v1/research/charts", json=CHART_BODY)
    assert_error(response, 401, "AUTHENTICATION_FAILED")
