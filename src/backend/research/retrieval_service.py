"""私有全文检索（FR-05；T03）。

检索边界
========
- 一切入口先走 ``ownership.require_version``（统一 404），再在``owner_id``/
  ``version_id`` 受限的范围内取块，绝不跨用户、跨版本命中。
- 分块索引按版本惰性建立：``ensure_index`` 写 ``DocumentChunk``（含 owner/project/
  version/block 关联与码点偏移），重复调用幂等。
- 向量后端可用时用注入的 embedding provider 在**同一范围**内算余弦；不可用、
  抛错或返回畸形时降级为词法打分，并在每条结果上标注 ``retrieval_method``
  （``vector`` / ``lexical``）与 ``degraded``，绝不把词法结果伪装成向量结果。
- 全文诊断必须 ``iter_chunks`` 取回**全部**分块，禁止 top-k 代替全量。
- embedding provider 由调用方显式注入（模块级，不导入期加载模型、不耦合全局
  单例）；默认未注入 → 诚实降级。
"""
from __future__ import annotations

import math
import re
from typing import Callable, Iterable, Optional, Sequence

from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from .contracts import Actor, new_id, normalize_text, utcnow
from .document_parser import ParsedBlock, build_chunks
from .errors import not_found
from .models import Document, DocumentBlock, DocumentChunk
from .ownership import require_version

EmbeddingProvider = Callable[[Sequence[str]], Sequence[Sequence[float]]]

_PROVIDER: Optional[EmbeddingProvider] = None
# 是否已尝试按 settings 自动装配（只尝试一次，避免每次检索都重复加载失败）
_AUTO_PROVIDER_TRIED = False

_TERM_RE = re.compile(r"[0-9a-zA-Z_]+")
_CJK_RE = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]+")
_INDEX_BATCH = 500


# ---------------------------------------------------------------------------
# 可选的向量后端（默认不使用）
# ---------------------------------------------------------------------------
def configure_embedding_provider(provider: Optional[EmbeddingProvider]) -> None:
    """注入向量化实现；传 ``None`` 表示回到纯词法模式。"""

    global _PROVIDER, _AUTO_PROVIDER_TRIED
    if provider is not None and not callable(provider):
        raise TypeError("embedding provider 必须可调用")
    _PROVIDER = provider
    _AUTO_PROVIDER_TRIED = True


def reset_embedding_provider() -> None:
    """回到「未注入」状态；下次检索时会重新按 settings 装配。"""

    global _PROVIDER, _AUTO_PROVIDER_TRIED
    _PROVIDER = None
    _AUTO_PROVIDER_TRIED = False


def configure_from_settings() -> Optional[EmbeddingProvider]:
    """按 ``RESEARCH_EMBEDDING_MODEL`` 装配本地 embedding provider。

    * 未配置模型 → 返回 ``None``（保持词法检索，这是默认路径）。
    * 配置了模型 → 装配惰性 provider（首次调用才加载模型；加载失败会抛
      ``EmbeddingUnavailable``，由检索路径降级并记录原因）。
    * 任何异常都不外抛：应用启动不因检索后端缺失而失败。
    """

    global _PROVIDER, _AUTO_PROVIDER_TRIED
    _AUTO_PROVIDER_TRIED = True
    try:
        from .embeddings import build_provider_from_settings

        provider = build_provider_from_settings()
    except Exception:  # pragma: no cover - 装配失败退化为词法
        _PROVIDER = None
        return None
    _PROVIDER = provider
    return provider


def _ensure_provider() -> Optional[EmbeddingProvider]:
    """惰性自动装配：脚本/测试未显式注入时按 settings 尝试一次。"""

    global _AUTO_PROVIDER_TRIED
    if _PROVIDER is not None or _AUTO_PROVIDER_TRIED:
        return _PROVIDER
    return configure_from_settings()


def embedding_available() -> bool:
    return _PROVIDER is not None


def _is_blank(text: object) -> bool:
    return not str(text or "").strip()


# ---------------------------------------------------------------------------
# 索引
# ---------------------------------------------------------------------------
async def _version_and_document(
    db: AsyncSession, actor: Actor, version_id: str
):
    version = await require_version(db, actor, version_id)
    document = await db.get(Document, version.document_id)
    if document is None or document.owner_id != actor.user_id:
        raise not_found("文档版本")
    return version, document


async def _block_rows(db: AsyncSession, version_id: str) -> list[DocumentBlock]:
    result = await db.execute(
        select(DocumentBlock)
        .where(DocumentBlock.version_id == version_id)
        .order_by(DocumentBlock.ordinal.asc())
    )
    return list(result.scalars().all())


async def _chunk_count(db: AsyncSession, version_id: str) -> int:
    result = await db.execute(
        select(func.count(DocumentChunk.id)).where(
            DocumentChunk.version_id == version_id
        )
    )
    return int(result.scalar_one() or 0)


async def ensure_index(db: AsyncSession, actor: Actor, version_id: str) -> int:
    """确保该版本的块已切分为 ``DocumentChunk``；返回当前分块总数。"""

    version, document = await _version_and_document(db, actor, version_id)
    existing = await _chunk_count(db, version.id)
    if existing:
        return existing

    blocks = await _block_rows(db, version.id)
    if not blocks:
        return 0

    specs = build_chunks(
        [
            ParsedBlock(
                ordinal=block.ordinal,
                kind=block.kind,
                text=block.text,
                start=block.start,
                end=block.end,
                section_path=block.section_path,
                eligible=bool(block.eligible),
            )
            for block in blocks
        ]
    )
    if not specs:
        return 0

    block_ids = {block.ordinal: block.id for block in blocks}
    now = utcnow()
    created = 0
    for spec in specs:
        block_id = block_ids.get(spec.block_ordinal)
        if block_id is None:
            continue
        db.add(
            DocumentChunk(
                id=new_id("rchk"),
                version_id=version.id,
                block_id=block_id,
                project_id=document.project_id,
                owner_id=document.owner_id,
                ordinal=spec.ordinal,
                text=spec.text,
                start=spec.start,
                end=spec.end,
                created_at=now,
            )
        )
        created += 1
        if created % _INDEX_BATCH == 0:
            await db.flush()
    await db.flush()
    return created


async def iter_chunks(db: AsyncSession, actor: Actor, version_id: str) -> list[DocumentChunk]:
    """返回该版本**全部**分块（按 ordinal），供全文诊断遍历。"""

    version = await require_version(db, actor, version_id)
    await ensure_index(db, actor, version.id)
    result = await db.execute(
        select(DocumentChunk)
        .where(DocumentChunk.version_id == version.id)
        .order_by(DocumentChunk.ordinal.asc())
    )
    return list(result.scalars().all())


# ---------------------------------------------------------------------------
# 打分
# ---------------------------------------------------------------------------
def _query_terms(query: str) -> list[str]:
    normalized = normalize_text(query).casefold()
    terms: list[str] = []
    for match in _TERM_RE.finditer(normalized):
        token = match.group(0)
        if len(token) >= 2:
            terms.append(token)
    for segment in _CJK_RE.findall(normalized):
        if len(segment) == 1:
            terms.append(segment)
            continue
        terms.extend(segment[i : i + 2] for i in range(len(segment) - 1))
    # 去重但保序
    seen: set[str] = set()
    unique: list[str] = []
    for term in terms:
        if term not in seen:
            seen.add(term)
            unique.append(term)
    return unique


_BM25_K1 = 1.2
_BM25_B = 0.75


def _document_frequency(
    texts: Sequence[str], terms: Sequence[str]
) -> dict[str, int]:
    """按子串计数的文档频率。

    中文两字切分后不是空格分隔的词，用分词库数文档频率成本与失真都更大，
    这里直接数「有多少块包含该子串」——与 ``_lexical_score`` 的 ``count()``
    口径一致，不存在两套统计互相打架。
    """
    counts = {term: 0 for term in terms}
    for text in texts:
        haystack = text.casefold()
        for term in terms:
            if term in haystack:
                counts[term] += 1
    return counts


def _idf_map(df: dict[str, int], corpus_size: int) -> dict[str, float]:
    """BM25 的 IDF；``ln(1 + ...)`` 保证恒正。

    恒正是必要的：若允许负 IDF，一个只在长尾块出现的词会把该块分数拉成负数，
    排序里反而排到全零的块后面，等于惩罚正确答案。
    """
    size = max(corpus_size, 1)
    return {
        term: math.log(1.0 + (size - freq + 0.5) / (freq + 0.5))
        for term, freq in df.items()
    }


def _lexical_score(
    text: str,
    terms: Sequence[str],
    *,
    idf: Optional[dict[str, float]] = None,
    avg_len: float = 0.0,
    k1: float = _BM25_K1,
    b: float = _BM25_B,
) -> float:
    """BM25-lite 打分。

    ``idf`` 为 None 时保留「词频 × 词长」的旧口径，仅用于对照实验与单测；
    生产路径（``search``）一定传 idf。
    """
    haystack = text.casefold()
    if not terms:
        return 0.0

    if idf is None:
        legacy = 0.0
        for term in terms:
            hits = haystack.count(term)
            if hits:
                legacy += hits * (1.0 + math.log2(1.0 + len(term)))
        if legacy <= 0:
            return 0.0
        return legacy / math.sqrt(1.0 + len(text) / 400.0)

    norm_len = (len(text) / avg_len) if avg_len > 0 else 1.0
    score = 0.0
    for term in terms:
        hits = haystack.count(term)
        if not hits:
            continue
        weight = idf.get(term, 0.0)
        if weight <= 0:
            continue
        score += weight * hits * (k1 + 1.0) / (hits + k1 * (1.0 - b + b * norm_len))
    return score


def _cosine(a: Sequence[float], b: Sequence[float]) -> float:
    if len(a) != len(b) or not a:
        return 0.0
    dot = 0.0
    norm_a = 0.0
    norm_b = 0.0
    for x, y in zip(a, b):
        dot += x * y
        norm_a += x * x
        norm_b += y * y
    if norm_a <= 0 or norm_b <= 0:
        return 0.0
    return dot / math.sqrt(norm_a * norm_b)


def _result_payload(
    chunk: DocumentChunk,
    score: float,
    *,
    method: str,
    degraded: bool,
    reason: Optional[str],
) -> dict:
    return {
        "chunk_id": chunk.id,
        "version_id": chunk.version_id,
        "block_id": chunk.block_id,
        "ordinal": int(chunk.ordinal),
        "text": chunk.text,
        "start": int(chunk.start),
        "end": int(chunk.end),
        "score": round(float(score), 6),
        "retrieval_method": method,
        "degraded": degraded,
        "degraded_reason": reason,
    }


def _vector_results(
    query: str, chunks: Sequence[DocumentChunk]
) -> tuple[Optional[list[tuple[DocumentChunk, float]]], Optional[str]]:
    """返回 (结果, 降级原因)。结果 ``None`` 表示不可用，必须降级词法。"""

    provider = _ensure_provider()
    if provider is None:
        return None, "vector_backend_unavailable"
    try:
        vectors = provider([query] + [chunk.text for chunk in chunks])
    except Exception as exc:  # provider 任何异常都不得变成 500
        reason = getattr(exc, "reason", None)
        if isinstance(reason, str) and reason:
            # embeddings.EmbeddingUnavailable：模型缺失/加载失败等可解释原因
            return None, f"vector_backend_unavailable:{reason}"
        return None, f"vector_provider_failed:{type(exc).__name__}"
    try:
        vectors = [list(map(float, vector)) for vector in vectors]
    except (TypeError, ValueError):
        return None, "vector_provider_failed:malformed_response"
    if len(vectors) != len(chunks) + 1 or not vectors[0]:
        return None, "vector_provider_failed:malformed_response"
    query_vector = vectors[0]
    scored = [
        (chunk, _cosine(query_vector, vector))
        for chunk, vector in zip(chunks, vectors[1:])
    ]
    return scored, None


def _rank(
    scored: Iterable[tuple[DocumentChunk, float]],
    *,
    method: str,
    degraded: bool,
    reason: Optional[str],
    limit: int,
) -> list[dict]:
    ranked = sorted(
        scored,
        key=lambda item: (-item[1], int(item[0].ordinal)),
    )
    return [
        _result_payload(
            chunk,
            score,
            method=method,
            degraded=degraded,
            reason=reason,
        )
        for chunk, score in ranked
        if score > 0
    ][:limit]


async def search(
    db: AsyncSession,
    actor: Actor,
    version_id: str,
    query: str,
    *,
    limit: int = 8,
) -> list[dict]:
    """在单个版本（已授权）内检索；向量不可用时降级词法并诚实标注。"""

    if _is_blank(query):
        return []
    try:
        limit = max(1, min(int(limit), 50))
    except (TypeError, ValueError):
        limit = 8

    version = await require_version(db, actor, version_id)
    await ensure_index(db, actor, version.id)
    result = await db.execute(
        select(DocumentChunk)
        .where(DocumentChunk.version_id == version.id)
        .order_by(DocumentChunk.ordinal.asc())
    )
    chunks = list(result.scalars().all())
    if not chunks:
        return []

    vector_scored, reason = _vector_results(normalize_text(query), chunks)
    if vector_scored is not None:
        ranked = _rank(
            vector_scored, method="vector", degraded=False, reason=None, limit=limit
        )
        if ranked:
            return ranked
        # 向量分数全 0（如 provider 退化为常量向量）时仍诚实降级词法
        reason = "vector_returned_no_match"

    terms = _query_terms(query)
    if not terms:
        return []
    # B3-4：IDF 来自本次候选块，高频通用词（"研究""方法"）自动降权，
    # 长尾词（"平台化""可供性"）权重上来。
    texts = [chunk.text for chunk in chunks]
    idf = _idf_map(_document_frequency(texts, terms), len(texts))
    avg_len = (sum(len(item) for item in texts) / len(texts)) if texts else 0.0
    lexical_scored = [
        (chunk, _lexical_score(chunk.text, terms, idf=idf, avg_len=avg_len))
        for chunk in chunks
    ]
    return _rank(
        lexical_scored,
        method="lexical",
        degraded=True,
        reason=reason or "vector_backend_unavailable",
        limit=limit,
    )


__all__ = [
    "configure_embedding_provider",
    "configure_from_settings",
    "embedding_available",
    "ensure_index",
    "iter_chunks",
    "reset_embedding_provider",
    "search",
]
