"""RAG 元数据补全：标题必须精确匹配，不能子串误配。

回归背景（M4）：``_batch_enrich_results`` 原用双向子串匹配，
「BERT」会命中「BERT 改进方法」，把向量命中的摘要替换成另一篇论文的
元数据——用户看到的是别的文献的作者与年份。
"""

from __future__ import annotations

from ..services.rag_service import RAGService, normalize_title


class _FakeDB:
    """只实现 search_resources_by_titles，模拟 db_service 的批量查询。"""

    def __init__(self, rows: list[dict]) -> None:
        self.rows = rows

    def search_resources_by_titles(self, titles: list[str], limit: int = 50) -> list[dict]:
        # 真实实现用 LIKE '%title%'，会带回近似标题；这里故意返回更宽的结果集
        return list(self.rows)


def _vector_results() -> list[dict]:
    return [
        {"id": "vec-1", "metadata": {"title": "BERT", "source_db": "cnki"}, "document": "甲摘要"},
        {"id": "vec-2", "metadata": {"title": "GPT-3", "source_db": "arxiv"}, "document": "乙摘要"},
        {"id": "vec-3", "metadata": {"title": "一篇未入库的论文"}, "document": "丙摘要"},
    ]


def test_enrich_prefers_exact_title_over_substring() -> None:
    db = _FakeDB(
        [
            {"id": "rec-improved", "title": "BERT 改进方法", "year": "2021"},
            {"id": "rec-bert", "title": "BERT", "year": "2019"},
            {"id": "rec-gpt3", "title": "GPT-3", "year": "2020"},
        ]
    )
    service = RAGService(vector_service=None, db_service=db)

    enriched = service._batch_enrich_results(db, _vector_results())

    assert [item["id"] for item in enriched] == ["rec-bert", "rec-gpt3", "vec-3"]


def test_enrich_falls_back_to_vector_payload_when_title_absent() -> None:
    db = _FakeDB([{"id": "rec-bert", "title": "BERT", "year": "2019"}])
    service = RAGService(vector_service=None, db_service=db)

    enriched = service._batch_enrich_results(db, _vector_results())
    fallback = enriched[-1]

    assert fallback["id"] == "vec-3"
    assert fallback["title"] == "一篇未入库的论文"
    assert fallback["abstract"] == "丙摘要"


def test_normalize_title_ignores_width_space_and_punctuation() -> None:
    assert normalize_title("  Deep Learning：综述 ") == normalize_title("deep learning 综述")
    assert normalize_title("ＢＥＲＴ（2019）") == normalize_title("bert2019")
    assert normalize_title(None) == ""
