"""项目内「发现来源」：所有权、证据等级、参数边界。

P1-28 的落地用例。背景：原 `routers/knowledge.py` 的
`POST /api/v1/knowledge/academic/search` 能匿名（M6 前）或与项目无关
（M6 后）地扇出五个外部学术源，且返回结果没有 FR-06 的证据字段。
本文件锁住三件事：

1. **先校验所有权、再发外部请求**——顺序反了就等于给了一个按 project_id
   探测存在性的探针；
2. 每条结果都带 `metadata_status / material_level / support_status /
   verification_method`，且**永远不声称全文**；
3. 参数边界（空查询、超限、未知源）在打外部源之前就拒绝。
"""

from __future__ import annotations

import pytest

from ...research import source_discovery as sd
from ...research.errors import ResearchAPIError
from ...research.ownership import Actor

# ── 假的外部检索服务 ─────────────────────────────────────────


class _FakeAcademic:
    """记录调用参数，返回预设 payload。"""

    def __init__(self, payload=None, *, raises: Exception | None = None) -> None:
        self.payload = payload or {"success": True, "results": [], "sources": {}, "sources_tried": []}
        self.raises = raises
        self.calls: list[dict] = []

    async def search_multi_source(self, **kwargs):
        self.calls.append(kwargs)
        if self.raises is not None:
            raise self.raises
        return self.payload


class _FakeDB:
    """`discover_sources` 只在 `require_project` 里用 db；用例把该函数换掉。"""


def _raw(**overrides):
    base = {
        "title": "Audience agency in the platform era",
        "authors": ["Li Wei", "Chen Yu"],
        "year": 2020,
        "abstract": "This study examines how audiences negotiate platform algorithms.",
        "citation_count": 42,
        "url": "https://doi.org/10.1177/0163443720916402",
        "source": "crossref",
        "doi": "10.1177/0163443720916402",
        "pdf_url": None,
    }
    base.update(overrides)
    return base


# ── 归一化与证据等级 ────────────────────────────────────────


def test_normalize_marks_resolved_when_doi_present() -> None:
    item = sd.normalize_item(_raw())
    assert item["metadata_status"] == "resolved"
    assert item["material_level"] == "abstract"
    assert item["support_status"] == "unassessed"
    assert item["verification_method"] == "tool"
    assert item["year"] == 2020  # 字符串年份要转 int
    assert item["source_db"] == "crossref"


def test_normalize_without_abstract_is_metadata_only() -> None:
    """有 DOI 但没有摘要：可核对出处，但材料只到元数据。"""
    item = sd.normalize_item(_raw(abstract=None))
    assert item["metadata_status"] == "resolved"
    assert item["material_level"] == "metadata"


def test_normalize_without_doi_or_url_is_unresolved() -> None:
    item = sd.normalize_item(_raw(doi=None, url=""))
    assert item["metadata_status"] == "unresolved"


def test_normalize_never_claims_full_text() -> None:
    """即使外部源给了全文字段，发现阶段也不该声称全文——它没下载过。"""
    item = sd.normalize_item(_raw(full_text="全文正文……"))
    assert item["material_level"] in {"metadata", "abstract"}
    assert item["material_level"] != "full_text"


def test_normalize_handles_string_authors_and_bad_year() -> None:
    item = sd.normalize_item(_raw(authors="Li Wei, Chen Yu", year="二〇二〇"))
    assert item["authors"] == ["Li Wei", "Chen Yu"]
    assert item["year"] is None


def test_dedupe_collapses_same_title_across_sources() -> None:
    a = sd.normalize_item(_raw(source="crossref"))
    b = sd.normalize_item(_raw(source="semantic_scholar", title="  AUDIENCE AGENCY in the platform era "))
    c = sd.normalize_item(_raw(source="arxiv", title="另一篇"))
    unique = sd._dedupe([a, b, c])
    assert len(unique) == 2
    assert unique[0]["source_db"] == "crossref"  # 先出现的优先
    assert unique[1]["title"] == "另一篇"


# ── 顺序与参数边界 ──────────────────────────────────────────


@pytest.mark.asyncio
async def test_ownership_is_checked_before_any_external_call(monkeypatch) -> None:
    """项目不属于你时，连外部源都不该被打——否则就是一个存在性探针。"""
    called: list[str] = []

    async def _deny(db, actor, project_id):
        called.append("require_project")
        raise ResearchAPIError("NOT_FOUND", 404, "项目不存在。")

    fake = _FakeAcademic()
    monkeypatch.setattr(sd, "require_project", _deny)

    with pytest.raises(ResearchAPIError) as excinfo:
        await sd.discover_sources(_FakeDB(), Actor(7), "p-other", query="平台算法", academic_service=fake)

    assert excinfo.value.status_code == 404
    assert called == ["require_project"]
    assert fake.calls == []  # 关键：外部源一次都没打


@pytest.mark.asyncio
async def test_empty_query_is_rejected_before_service(monkeypatch) -> None:
    async def _allow(db, actor, project_id):
        return object()

    monkeypatch.setattr(sd, "require_project", _allow)
    fake = _FakeAcademic()
    with pytest.raises(ResearchAPIError) as excinfo:
        await sd.discover_sources(_FakeDB(), Actor(7), "p-1", query="   ", academic_service=fake)
    assert excinfo.value.status_code == 422
    assert excinfo.value.code == "SEARCH_QUERY_REQUIRED"
    assert fake.calls == []


@pytest.mark.asyncio
async def test_unknown_source_is_rejected_before_service(monkeypatch) -> None:
    async def _allow(db, actor, project_id):
        return object()

    monkeypatch.setattr(sd, "require_project", _allow)
    fake = _FakeAcademic()
    with pytest.raises(ResearchAPIError) as excinfo:
        await sd.discover_sources(
            _FakeDB(), Actor(7), "p-1", query="平台算法", academic_service=fake, source_filter="cnki,jstor"
        )
    assert excinfo.value.code == "SEARCH_SOURCE_UNKNOWN"
    assert "jstor" in str(excinfo.value.details)
    assert fake.calls == []


@pytest.mark.asyncio
async def test_limit_out_of_range_is_rejected(monkeypatch) -> None:
    async def _allow(db, actor, project_id):
        return object()

    monkeypatch.setattr(sd, "require_project", _allow)
    with pytest.raises(ResearchAPIError) as excinfo:
        await sd.discover_sources(
            _FakeDB(), Actor(7), "p-1", query="平台算法", academic_service=_FakeAcademic(), limit=99
        )
    assert excinfo.value.code == "SEARCH_LIMIT_OUT_OF_RANGE"


# ── 正常路径与降级 ─────────────────────────────────────────


@pytest.mark.asyncio
async def test_success_returns_evidence_fields_and_note(monkeypatch) -> None:
    async def _allow(db, actor, project_id):
        return object()

    monkeypatch.setattr(sd, "require_project", _allow)
    fake = _FakeAcademic(
        {
            "success": True,
            "results": [_raw(), _raw(title="Audience agency in the platform era", source="arxiv")],
            "sources": {"crossref": {"count": 1, "error": None}},
            "sources_tried": ["crossref", "arxiv"],
        }
    )

    result = await sd.discover_sources(_FakeDB(), Actor(7), "p-1", query="平台算法", academic_service=fake, limit=5)

    assert result["count"] == 1  # 两条同标题被去重
    assert result["granularity"] == "metadata_or_abstract"
    assert "回到原文核对" in result["note"]
    item = result["items"][0]
    assert set(item) >= {
        "metadata_status",
        "material_level",
        "support_status",
        "verification_method",
    }
    # 外部源参数：多取一些以便去重后仍够数
    assert fake.calls[0]["count"] >= 5
    assert fake.calls[0]["query"] == "平台算法"


@pytest.mark.asyncio
async def test_upstream_failure_becomes_503_without_leaking(monkeypatch) -> None:
    async def _allow(db, actor, project_id):
        return object()

    monkeypatch.setattr(sd, "require_project", _allow)
    fake = _FakeAcademic(raises=RuntimeError("upstream exploded at 10.0.0.7"))

    with pytest.raises(ResearchAPIError) as excinfo:
        await sd.discover_sources(_FakeDB(), Actor(7), "p-1", query="平台算法", academic_service=fake)

    err = excinfo.value
    assert err.status_code == 503
    assert err.code == "SOURCE_DISCOVERY_UNAVAILABLE"
    assert "10.0.0.7" not in err.message
    assert "exploded" not in err.message
    assert err.details == {"reason": "RuntimeError"}


# ── 路由层：已挂载且需要登录 ────────────────────────────────


@pytest.mark.asyncio
async def test_discover_route_requires_login(anon_client) -> None:
    response = await anon_client.post(
        "/api/v1/research/projects/whatever/sources/discover",
        json={"query": "平台算法"},
    )
    assert response.status_code == 401
