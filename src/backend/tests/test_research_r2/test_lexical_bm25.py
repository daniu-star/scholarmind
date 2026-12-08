# -*- coding: utf-8 -*-
"""B3-4：BM25-lite 的排序性质（不依赖数据库，纯函数）。

这些用例锁的是「为什么换算法」这件事本身：
- 高频通用词必须降权，否则搜专业词会被引言里的「研究」压过去；
- IDF 必须恒正，否则长尾词会把文档分数拉成负数；
- 长度归一让同等词频的短块胜出，但不应把长块一票否决。
"""
from __future__ import annotations

import math

import pytest

from src.backend.research.retrieval_service import (
    _document_frequency,
    _idf_map,
    _lexical_score,
    _query_terms,
)


def _stats(texts, terms):
    df = _document_frequency(texts, terms)
    return _idf_map(df, len(texts)), sum(len(t) for t in texts) / len(texts)


def test_rare_term_beats_common_term():
    """同一份文本，稀有词的贡献必须高于遍地都是的通用词。

    注意中文是两字切分：查询「研究方法 平台化」实际产生 研究/究方/方法/平台/台化
    五个词，所以这里断言的是 bigram 层面的 IDF，而不是三字词「平台化」。
    """
    corpus = [
        "研究方法与研究方法论，研究方法的重要性。",
        "研究方法，研究方法，研究方法。",
        "研究方法，平台化与可供性。",
        "研究方法，样本与变量。",
    ]
    terms = _query_terms("研究方法 平台化")
    idf, avg = _stats(corpus, terms)

    assert idf["平台"] > idf["研究"]

    hit_rare = _lexical_score("这一段谈平台化。", terms, idf=idf, avg_len=avg)
    hit_common = _lexical_score("这一段尽在重复研究方法。", terms, idf=idf, avg_len=avg)

    assert hit_rare > hit_common


def test_idf_is_always_positive():
    """IDF 若出现负数，长尾词会把正确块压到全零块之后。"""
    corpus = ["a", "a b", "a b c", "a b c d"]
    terms = ["a", "b", "c", "d"]
    idf = _idf_map(_document_frequency(corpus, terms), len(corpus))
    assert all(value > 0 for value in idf.values())
    # 出现次数越少，权重越高
    assert idf["d"] > idf["c"] > idf["b"] > idf["a"]


def test_shorter_chunk_wins_at_equal_term_frequency():
    """两个块都只出现一次目标词，短的那块更可能是「在讲这件事」。"""
    corpus = ["平台化", "平台化" + "无关内容" * 200]
    terms = ["平台化"]
    idf, avg = _stats(corpus, terms)
    short = _lexical_score(corpus[0], terms, idf=idf, avg_len=avg)
    long = _lexical_score(corpus[1], terms, idf=idf, avg_len=avg)
    assert short > long


def test_absent_term_scores_zero():
    corpus = ["平台化与可供性", "样本与变量"]
    terms = ["平台化"]
    idf, avg = _stats(corpus, terms)
    assert _lexical_score("完全无关的一段文字", terms, idf=idf, avg_len=avg) == 0.0


def test_empty_terms_scores_zero():
    assert _lexical_score("任意文本", [], idf={"x": 1.0}, avg_len=10.0) == 0.0


def test_legacy_path_matches_old_formula():
    """idf=None 时保留旧口径，供对照实验使用；换成 BM25 不能顺手改掉它。"""
    text = "平台化 平台化 研究"
    terms = ["平台化", "研究"]
    expected = (2 * (1.0 + math.log2(1.0 + len("平台化"))) + 1 * (1.0 + math.log2(1.0 + len("研究"))))
    expected /= math.sqrt(1.0 + len(text) / 400.0)
    assert _lexical_score(text, terms) == pytest.approx(expected)


def test_chinese_bigram_terms_are_generated():
    """中文查询必须切出两字词，否则 IDF 无从统计。"""
    terms = _query_terms("平台化可供性")
    assert "平台" in terms and "台化" in terms
    assert all(len(term) >= 2 for term in terms)


def test_document_frequency_counts_chunks_not_occurrences():
    """词在同一块里出现十次，文档频率仍记 1。"""
    corpus = ["研究方法" * 10, "研究方法", "样本"]
    df = _document_frequency(corpus, ["研究方法", "样本"])
    assert df["研究方法"] == 2
    assert df["样本"] == 1
