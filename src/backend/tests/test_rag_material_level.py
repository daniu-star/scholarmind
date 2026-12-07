"""P0-04 回归：检索素材必须标注证据等级，且不得冒充全文。

背景：`academic_resources` 入库存 `title. abstract`，摘要在爬虫侧被截到 1000 字，
表里只有 `full_text_hash` 没有 `full_text`（`services/db_service.py:37-52`）。
所以任何一条检索结果最高只能到「摘要」档；把它当原文引用就是造假。
"""
from __future__ import annotations

from src.backend.services import material_level
from src.backend.services.rag_service import RAGService


class _FakeVector:
    def __init__(self, ready: bool, results: list[dict]):
        self.is_ready = ready
        self._results = results

    def search(self, query: str, top_k: int = 5, filters: dict | None = None):
        return self._results


class _FakeDB:
    def __init__(self, records: list[dict] | None = None):
        self.records = records or []
        self.searched: list[str] = []

    def search_resources_by_titles(self, titles, limit=50):
        self.searched.extend(titles)
        return list(self.records)

    def search_resources(self, query: str, limit: int = 20):
        self.searched.append(query)
        return list(self.records)


def _vec_hit(doc_id: str, title: str, text: str = "标题. 摘要正文") -> dict:
    return {"id": doc_id, "document": text, "metadata": {"title": title, "source_db": "cnki"}}


# ── 等级判定 ──────────────────────────────────────────────


def test_level_rules():
    assert material_level.level_of(has_full_text=True, has_abstract=True) == material_level.FULL_TEXT
    assert material_level.level_of(has_full_text=False, has_abstract=True) == material_level.ABSTRACT
    assert material_level.level_of(has_full_text=False, has_abstract=False) == material_level.METADATA


def test_only_full_text_can_support_claim():
    assert material_level.can_support_claim(material_level.FULL_TEXT) is True
    assert material_level.can_support_claim(material_level.ABSTRACT) is False
    assert material_level.can_support_claim(material_level.METADATA) is False


# ── 三条返回路径都必须带等级 ────────────────────────────────


def test_enriched_hit_gets_abstract_level():
    """命中数据库记录：有摘要 → 摘要档；哪怕 record 里混进 full_text 也不升级。"""
    db = _FakeDB([
        {"id": "rec-1", "title": "BERT: Pre-training", "abstract": "本文提出 BERT……",
         "full_text": "伪造的全文", "source_db": "cnki", "year": 2019},
    ])
    svc = RAGService(vector_service=_FakeVector(True, [_vec_hit("vec-1", "BERT: Pre-training")]),
                     db_service=db)
    out = svc.search("BERT")
    assert len(out["results"]) == 1
    assert out["results"][0]["material_level"] == material_level.ABSTRACT


def test_enriched_hit_without_abstract_gets_metadata_level():
    db = _FakeDB([{"id": "rec-2", "title": "无摘要论文", "abstract": "", "source_db": "cnki"}])
    svc = RAGService(vector_service=_FakeVector(True, [_vec_hit("vec-2", "无摘要论文")]),
                     db_service=db)
    out = svc.search("无摘要")
    assert out["results"][0]["material_level"] == material_level.METADATA


def test_vector_fallback_gets_abstract_level():
    """未命中数据库时回退向量 payload：向量文本是「标题. 摘要」，仍是摘要档。"""
    db = _FakeDB([])  # 查不到
    svc = RAGService(
        vector_service=_FakeVector(True, [_vec_hit("vec-3", "陌生标题", "陌生标题. 有摘要")]),
        db_service=db,
    )
    out = svc.search("陌生")
    res = out["results"][0]
    assert res["material_level"] == material_level.ABSTRACT
    assert res["abstract"] == "陌生标题. 有摘要"


def test_degraded_keyword_search_gets_level():
    """向量未就绪 → 关键词降级，结果同样必须带等级。"""
    db = _FakeDB([{"id": "rec-4", "title": "降级命中", "abstract": "有摘要", "source_db": "cnki"}])
    svc = RAGService(vector_service=_FakeVector(False, []), db_service=db)
    out = svc.search("降级")
    assert out["degraded"] is True
    assert out["results"][0]["material_level"] == material_level.ABSTRACT


# ── 注入提示词：口径说明与等级标签都在 ──────────────────────


def _context_of(db_records: list[dict]) -> dict:
    svc = RAGService(
        vector_service=_FakeVector(True, [_vec_hit("vec-9", db_records[0]["title"])]),
        db_service=_FakeDB(db_records),
    )
    return svc.build_context("测试查询", top_k=3)


def test_context_marks_level_and_appends_rule():
    ctx = _context_of([{
        "id": "rec-9", "title": "媒介使用与孤独感", "abstract": "摘要正文……",
        "authors": "张三", "year": 2022, "source": "新闻与传播研究",
        "citations": 12, "source_db": "cnki",
    }])["context"]

    assert "〈摘要〉" in ctx
    # 必须告诉模型「摘要不等于全文」
    assert "只表明存在该文献" in ctx
    assert "回到原文核对" in ctx


def test_context_never_claims_full_text():
    ctx = _context_of([{
        "id": "rec-10", "title": "某论文", "abstract": "摘要",
        "source_db": "cnki", "year": 2020, "citations": 1,
    }])["context"]
    assert "〈全文〉" not in ctx
