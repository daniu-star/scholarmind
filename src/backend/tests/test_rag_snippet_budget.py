"""P1-01：RAG 注入给模型的片段不能只有 200 字（读不出方法学与样本量）。"""

from src.backend.services import material_level
from src.backend.services.rag_service import RAGService

TITLE = "Platformization and youth sociability"
LONG_ABSTRACT = "本研究以" + "城市青年的媒介使用与孤独感" * 60


class _FakeVector:
    def __init__(self, results):
        self._results = results

    @property
    def is_ready(self):
        return True

    def search(self, query, top_k=5, filters=None):
        return list(self._results)[:top_k]


class _FakeDB:
    def search_resources_by_titles(self, titles, limit=None):
        return []


def _vector_results(abstract=LONG_ABSTRACT, title=TITLE):
    # Chroma 的真实形状：正文在 document，元数据在 metadata
    return [{
        "id": "v1",
        "document": abstract,
        "metadata": {"title": title, "source_db": "wos", "year": 2020, "keywords": "[]"},
    }]


def _service(abstract=LONG_ABSTRACT):
    return RAGService(vector_service=_FakeVector(_vector_results(abstract)), db_service=_FakeDB())


def _snippet(ctx):
    return [l for l in ctx.splitlines() if l.strip().startswith("摘要")][0]


def test_snippet_is_not_capped_at_200_chars():
    ctx = _service().build_context(query="媒介使用", top_k=1)["context"]
    line = _snippet(ctx)
    assert "节选" in line
    body = line.split("：", 1)[1].rstrip("…")
    assert 380 <= len(body) <= 420, f"unexpected snippet length: {len(body)}"


def test_snippet_respects_configured_budget(monkeypatch):
    from src.backend.config import settings

    monkeypatch.setattr(settings, "RAG_SNIPPET_CHARS", 180, raising=False)
    ctx = _service().build_context(query="媒介使用", top_k=1)["context"]
    body = _snippet(ctx).split("：", 1)[1].rstrip("…")
    assert 179 <= len(body) <= 220, len(body)


def test_short_abstract_has_no_ellipsis():
    ctx = _service(abstract="这是一段很短的中文摘要。").build_context(query="媒介使用", top_k=1)["context"]
    line = _snippet(ctx)
    assert "…" not in line
    assert "这是一段很短的中文摘要。" in line


def test_material_level_rule_still_appended():
    ctx = _service().build_context(query="媒介使用", top_k=1)["context"]
    assert material_level.evidence_rule() in ctx
    assert "摘要" in ctx
