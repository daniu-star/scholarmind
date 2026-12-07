"""P0-03：来源解析适配器的生产装配回归。

背景：``source_adapters`` 只提供协议与注册表，HTTP 客户端由外部注入；生产启动
代码此前从未注册任何适配器，于是 ``resolve_citations`` 恒返回 unresolved，
前端却声称「逐条核对到原文」。本组测试锁定三件事：

1. 启动装配真的把 ``doi`` 适配器注册进去（且幂等）；
2. 关闭开关时一个都不注册（离线部署可退回 degraded 旧行为）；
3. 装了适配器之后，DOI 能解析出元数据，而非 DOI 的自由文本仍然 unresolved
   且 ``degraded=False``（有适配器 ≠ 什么都猜）。
"""
from __future__ import annotations

import pytest

from src.backend.research import source_adapters, source_lookup
from src.backend.research import evidence_service


pytestmark = pytest.mark.asyncio


_CROSSREF_OK = {
    "status": "ok",
    "message": {
        "DOI": "10.1177/0163443720916402",
        "title": ["Audience agency in the platform era"],
        "author": [{"given": "Ana", "family": "Duarte"}],
        "issued": {"date-parts": [[2020, 5, 1]]},
        "URL": "https://doi.org/10.1177/0163443720916402",
        "container-title": ["Media, Culture & Society"],
        "abstract": "This paper studies audience agency.",
    },
}


class _FakeHttp:
    """替身客户端：命中 DOI 返回 Crossref 结构，其余抛错（模拟查不到）。"""

    def __init__(self, payload=_CROSSREF_OK, *, raise_for=None):
        self.payload = payload
        self.raise_for = raise_for
        self.calls: list[str] = []

    async def get_json(self, url: str):
        self.calls.append(url)
        if self.raise_for and self.raise_for in url:
            raise RuntimeError("upstream 502")
        return self.payload


@pytest.fixture(autouse=True)
def _clean_registry():
    source_adapters.reset_adapters()
    yield
    source_adapters.reset_adapters()


async def test_install_registers_doi_adapter(monkeypatch):
    monkeypatch.setattr(
        source_lookup.settings, "SOURCE_LOOKUP_ENABLED", True, raising=False
    )
    names = source_lookup.install_default_adapters(client=_FakeHttp())
    assert names == ("doi",)
    assert source_adapters.adapter_names() == ("doi",)


async def test_install_is_idempotent(monkeypatch):
    monkeypatch.setattr(
        source_lookup.settings, "SOURCE_LOOKUP_ENABLED", True, raising=False
    )
    source_lookup.install_default_adapters(client=_FakeHttp())
    source_lookup.install_default_adapters(client=_FakeHttp())
    # 同名适配器原位替换，不会出现两个 doi
    assert source_adapters.adapter_names() == ("doi",)


async def test_install_can_be_disabled(monkeypatch):
    monkeypatch.setattr(
        source_lookup.settings, "SOURCE_LOOKUP_ENABLED", False, raising=False
    )
    names = source_lookup.install_default_adapters(client=_FakeHttp())
    assert names == ()
    assert source_adapters.adapters_available() is False


async def test_doi_resolves_end_to_end(monkeypatch):
    monkeypatch.setattr(
        source_lookup.settings, "SOURCE_LOOKUP_ENABLED", True, raising=False
    )
    fake = _FakeHttp()
    source_lookup.install_default_adapters(client=fake)

    report = await evidence_service.resolve_citations(
        [{"doi": "10.1177/0163443720916402"}]
    )

    assert report["degraded"] is False
    assert report["attempted"] == ["doi"]
    assert report["unresolved"] == []
    item = report["citations"][0]
    assert item["resolved"] is True
    assert item["source"]["title"] == "Audience agency in the platform era"
    # 统一结构里 year 是 int（与 create_source 的取值一致），不是字符串
    assert item["source"]["year"] == 2020
    # 只有摘要，因此等级必须是 abstract，不能冒充全文
    assert item["source"]["material_level"] == "abstract"
    assert fake.calls and fake.calls[0].startswith("https://api.crossref.org/works/")


async def test_free_text_stays_unresolved_with_adapter_present(monkeypatch):
    monkeypatch.setattr(
        source_lookup.settings, "SOURCE_LOOKUP_ENABLED", True, raising=False
    )
    fake = _FakeHttp()
    source_lookup.install_default_adapters(client=fake)

    report = await evidence_service.resolve_citations(
        ["李明. 数字劳工研究述评[J]. 新闻与传播研究, 2021, 28(3): 5-20."]
    )

    assert report["degraded"] is False  # 有适配器，没降级
    assert report["unresolved"]  # 但这条确实没解析
    item = report["citations"][0]
    assert item["resolved"] is False
    assert item["metadata_status"] == "unresolved"
    assert item["raw"].startswith("李明")
    # 不猜：没有 DOI 就不发请求
    assert fake.calls == []


async def test_upstream_failure_degrades_without_500(monkeypatch):
    monkeypatch.setattr(
        source_lookup.settings, "SOURCE_LOOKUP_ENABLED", True, raising=False
    )
    source_lookup.install_default_adapters(
        client=_FakeHttp(raise_for="api.crossref.org")
    )

    report = await evidence_service.resolve_citations(
        [{"doi": "10.1177/0163443720916402"}]
    )

    item = report["citations"][0]
    assert item["resolved"] is False
    assert item["error"] and "RuntimeError" in item["error"]
