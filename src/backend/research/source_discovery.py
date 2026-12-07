"""项目内「发现来源」：把多源学术检索接进研究域（P1-28 的处置）。

背景
----
`routers/knowledge.py` 曾暴露 `POST /api/v1/knowledge/academic/search`，
直接扇出 CNKI / Semantic Scholar / arXiv / CrossRef / PubMed 五个外部源。
三个问题让它必须收掉：

1. **它绕过了研究域的边界模型。** 研究域的一切读写都先过 `ownership`
   （项目 → 文档 → 版本，跨用户一律 404），而它连 `project_id` 都不需要，
   等于在「只有一个工作区」的产品里开了第二个、无所有权的检索面。
2. **它的结果没有证据等级。** FR-06 要求每条来源标注
   `metadata_status / material_level / support_status / verification_method`，
   它只回 `title/authors/year/abstract/doi`，前端拿到也判断不了能不能引用。
3. **前端 0 调用。** 研究域的来源面板当时也没接，所以它既不是旧入口的兼容层，
   也不是新入口。

处理方式：删路由、留能力。`AcademicSearchService` 原样保留，
改由本模块在研究域内暴露（`POST /projects/{id}/sources/discover`），
带所有权校验、结果归一化与证据等级标注，且**只读不落库**——
用户看清结果后，再用既有的 `POST /projects/{id}/sources` 决定要不要存。
"""
from __future__ import annotations

import unicodedata
from typing import Any, Dict, List, Optional

from sqlalchemy.ext.asyncio import AsyncSession

from .errors import invalid, unavailable
from .ownership import Actor, require_project

#: 单次发现的最大条数（外部源扇出有成本，别让一次点击变成一千条）。
MAX_LIMIT = 20
DEFAULT_LIMIT = 10

#: 允许的外部源（与 `AcademicSearchService.ALL_SOURCES` 一致，重复一份是为了
#: 在参数校验阶段就拒绝未知源，而不是把它当作过滤条件默默返回空）。
ALLOWED_SOURCES = ("cnki", "semantic_scholar", "arxiv", "crossref", "pubmed")

#: 结果只代表"存在该文献"，不代表论断已被支持。
DISCOVERY_NOTE = "检索结果只表明该文献存在；引用具体结论前请回到原文核对。"


def _normalize(text: Optional[str]) -> str:
    """标题归一化：全角转半角、去空白、忽略大小写。用于去重。"""
    if not text:
        return ""
    normalized = unicodedata.normalize("NFKC", str(text))
    return " ".join(normalized.lower().split())


def _dedupe(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """按「归一化标题 + 年份」去重，保留先出现的（多源聚合时靠前的源优先）。"""
    seen: set[tuple[str, Any]] = set()
    unique: List[Dict[str, Any]] = []
    for item in items:
        key = (_normalize(item.get("title")), item.get("year"))
        if key in seen:
            continue
        seen.add(key)
        unique.append(item)
    return unique


def _material_level(raw: Dict[str, Any]) -> str:
    """拿到摘要就算 `abstract`，否则只算 `metadata`——绝不声称全文。"""
    return "abstract" if (raw.get("abstract") or "").strip() else "metadata"


def normalize_item(raw: Dict[str, Any]) -> Dict[str, Any]:
    """把外部源结果转成研究域的来源形状，并补上 FR-06 的四个字段。

    这里刻意保守：`metadata_status` 只有在拿到 DOI 或可访问 URL 时才算
    `resolved`，其余一律 `unresolved`；`support_status` 永远是 `unassessed`
    （发现阶段不可能知道它支持哪条论断）；`verification_method` 标 `tool`，
    表示由程序核对过出处元数据，而不是人读过全文。
    """
    doi = (raw.get("doi") or "").strip() or None
    url = (raw.get("url") or "").strip() or None
    authors = raw.get("authors") or []
    if isinstance(authors, str):
        authors = [part.strip() for part in authors.split(",") if part.strip()]
    year = raw.get("year")
    try:
        year = int(year) if year is not None and str(year).strip() else None
    except (TypeError, ValueError):
        year = None
    return {
        "title": (raw.get("title") or "").strip(),
        "authors": list(authors),
        "year": year,
        "source_db": (raw.get("source") or "").strip() or None,
        "doi": doi,
        "url": url,
        "pdf_url": raw.get("pdf_url") or None,
        "citation_count": raw.get("citation_count") or 0,
        "abstract": raw.get("abstract") or None,
        # ── FR-06 证据字段 ──
        "metadata_status": "resolved" if (doi or url) else "unresolved",
        "material_level": _material_level(raw),
        "support_status": "unassessed",
        "verification_method": "tool",
    }


async def discover_sources(
    db: AsyncSession,
    actor: Actor,
    project_id: str,
    *,
    query: str,
    academic_service: Any,
    limit: int = DEFAULT_LIMIT,
    source_filter: Optional[str] = None,
    year_filter: str = "",
) -> Dict[str, Any]:
    """在项目内发现新来源（不落库）。

    所有权校验放在最前面：调用者必须能访问该项目，否则与「项目不存在」
    返回同一个 404（不泄露存在性）。
    """
    await require_project(db, actor, project_id)

    cleaned = (query or "").strip()
    if not cleaned:
        raise invalid("SEARCH_QUERY_REQUIRED", "请输入检索词。")

    if limit < 1 or limit > MAX_LIMIT:
        raise invalid(
            "SEARCH_LIMIT_OUT_OF_RANGE",
            f"单次最多返回 {MAX_LIMIT} 条。",
            {"requested": limit, "max": MAX_LIMIT},
        )

    sources: Optional[List[str]] = None
    if source_filter:
        sources = [part.strip() for part in source_filter.split(",") if part.strip()]
        unknown = [name for name in sources if name not in ALLOWED_SOURCES]
        if unknown:
            raise invalid(
                "SEARCH_SOURCE_UNKNOWN",
                "包含不认识的数据源。",
                {"unknown": unknown, "allowed": list(ALLOWED_SOURCES)},
            )

    try:
        payload = await academic_service.search_multi_source(
            query=cleaned,
            count=max(limit * 2, limit),  # 多取一些，去重后还能凑够 limit
            source_filter=",".join(sources) if sources else None,
            year_filter=year_filter or "",
        )
    except Exception as exc:  # noqa: BLE001 - 外部源失败统一降级，不让用户看堆栈
        raise unavailable(
            "SOURCE_DISCOVERY_UNAVAILABLE",
            "学术源暂时不可用，请稍后再试。",
            {"reason": type(exc).__name__},
        ) from exc

    if not payload or payload.get("success") is False:
        raise invalid(
            "SEARCH_QUERY_INVALID",
            (payload or {}).get("error") or "检索词无效。",
        )

    raw_items = list(payload.get("results") or [])
    normalized = [normalize_item(item) for item in raw_items]
    normalized = [item for item in normalized if item["title"]]
    unique = _dedupe(normalized)[:limit]

    return {
        "items": unique,
        "limit": limit,
        "count": len(unique),
        "sources": payload.get("sources") or {},
        "sources_tried": payload.get("sources_tried") or [],
        "granularity": "metadata_or_abstract",
        "note": DISCOVERY_NOTE,
    }
