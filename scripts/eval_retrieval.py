# -*- coding: utf-8 -*-
"""B3-4：检索排序机制的对照评测（BM25-lite vs 旧的按词长加权）。

**这是机制回归，不是真实用户评测。** 评测集由语料自身自动构造：
取 N 个块，用该块里「语料中文档频率最低的若干词」当查询——这正好模拟
用户输入专业词而非通用词的真实场景，也是 IDF 唯一能发挥作用的场景。
标签是「这个块本身」，所以 Recall@8 衡量的是「排序有没有把自己排回来」，
不代表线上满意度。想要真实数字，把 --queries 换成人工标注集即可。

用法：
    python scripts/eval_retrieval.py --corpus "docs/**/*.md" --queries 100
    python scripts/eval_retrieval.py --corpus "src/**/*.md" --out tmp/eval.json
"""
from __future__ import annotations

import argparse
import glob
import json
import math
import random
import re
import sys
from pathlib import Path
from typing import Any, Dict, List, Sequence

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

from src.backend.research.retrieval_service import (  # noqa: E402
    _document_frequency,
    _idf_map,
    _lexical_score,
    _query_terms,
)

CHUNK_CHARS = 600
TOP_K = 8


def iter_chunks(paths: Sequence[Path]) -> List[Dict[str, Any]]:
    chunks: List[Dict[str, Any]] = []
    for path in paths:
        try:
            text = path.read_text(encoding="utf-8", errors="ignore")
        except OSError:
            continue
        # 按空行切段，再合并到 ~600 字
        paragraphs = [p.strip() for p in re.split(r"\n\s*\n", text) if p.strip()]
        buf = ""
        for para in paragraphs:
            if len(buf) + len(para) + 1 > CHUNK_CHARS and buf:
                chunks.append({"id": "%s#%d" % (path.as_posix(), len(chunks)), "text": buf})
                buf = ""
            buf = (buf + "\n" + para).strip()
        if buf:
            chunks.append({"id": "%s#%d" % (path.as_posix(), len(chunks)), "text": buf})
    return chunks


def build_queries(chunks: List[Dict[str, Any]], size: int, seed: int = 7) -> List[Dict[str, Any]]:
    """从块里挑「稀有词」组查询：模拟专业检索，而不是搜「研究」。"""
    rng = random.Random(seed)
    picked = rng.sample(chunks, min(size, len(chunks)))
    texts = [c["text"] for c in chunks]
    cache: Dict[int, Dict[str, int]] = {}
    queries: List[Dict[str, Any]] = []
    for idx, chunk in enumerate(picked):
        candidates = [t for t in _query_terms(chunk["text"]) if len(t) >= 2]
        if not candidates:
            continue
        sampled = candidates[:40]
        df = cache.get(idx)
        if df is None:
            df = _document_frequency(texts, sampled)
            cache[idx] = df
        # 越稀有越靠前（df 小），再取 3 个；极稀有词单独成句会过于简单，
        # 所以固定混一个 df 中位的词，模拟真实查询里的「学术套话 + 专业词」。
        rare = sorted(sampled, key=lambda t: df.get(t, len(texts)))[:2]
        common = [t for t in sampled if df.get(t, 0) > len(texts) * 0.5][:1]
        query_terms = rare + common
        if not query_terms:
            continue
        queries.append(
            {
                "id": "q%03d" % len(queries),
                "query": " ".join(query_terms),
                "relevant": chunk["id"],
            }
        )
    return queries


def rank(
    corpus: List[Dict[str, Any]],
    query: str,
    *,
    bm25: bool,
    top_k: int = TOP_K,
) -> List[str]:
    terms = _query_terms(query)
    if not terms:
        return []
    texts = [c["text"] for c in corpus]
    if bm25:
        idf = _idf_map(_document_frequency(texts, terms), len(texts))
        avg_len = (sum(len(t) for t in texts) / len(texts)) if texts else 0.0
        scored = [
            (c["id"], _lexical_score(c["text"], terms, idf=idf, avg_len=avg_len))
            for c in corpus
        ]
    else:
        scored = [(c["id"], _lexical_score(c["text"], terms)) for c in corpus]
    scored = [item for item in scored if item[1] > 0]
    scored.sort(key=lambda item: -item[1])
    return [item[0] for item in scored[:top_k]]


def evaluate(corpus: List[Dict[str, Any]], queries: List[Dict[str, Any]]) -> Dict[str, Any]:
    result: Dict[str, Any] = {}
    for label, use_bm25 in (("baseline", False), ("bm25", True)):
        recall = 0
        mrr = 0.0
        misses: List[str] = []
        for item in queries:
            ranked = rank(corpus, item["query"], bm25=use_bm25)
            if item["relevant"] in ranked:
                recall += 1
                mrr += 1.0 / (ranked.index(item["relevant"]) + 1)
            else:
                misses.append(item["id"])
        total = max(len(queries), 1)
        result[label] = {
            "recall_at_%d" % TOP_K: round(recall / total, 4),
            "mrr_at_%d" % TOP_K: round(mrr / total, 4),
            "hits": recall,
            "misses": misses[:10],
        }
    base = result["baseline"]["recall_at_%d" % TOP_K]
    new = result["bm25"]["recall_at_%d" % TOP_K]
    result["delta"] = {
        "recall_abs": round(new - base, 4),
        "recall_rel": round((new - base) / base, 4) if base else None,
    }
    return result


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--corpus", default="docs/**/*.md", help="glob, relative to repo root")
    parser.add_argument("--queries", type=int, default=100)
    parser.add_argument("--out", default="")
    args = parser.parse_args()

    paths = [Path(p) for p in sorted(glob.glob(str(ROOT / args.corpus), recursive=True))]
    paths = [p for p in paths if p.is_file()]
    if not paths:
        print("no files matched: %s" % args.corpus)
        return 2

    corpus = iter_chunks(paths)
    queries = build_queries(corpus, args.queries)
    if not corpus or not queries:
        print("empty corpus or queries")
        return 2

    report = evaluate(corpus, queries)
    report["meta"] = {
        "corpus_glob": args.corpus,
        "files": len(paths),
        "chunks": len(corpus),
        "queries": len(queries),
        "top_k": TOP_K,
        "note": "自动构造的机制回归评测：标签是查询词来源块本身，非人工标注、非线上满意度。",
    }

    print(json.dumps(report, ensure_ascii=False, indent=2))
    if args.out:
        out = ROOT / args.out
        out.parent.mkdir(parents=True, exist_ok=True)
        out.write_text(json.dumps(report, ensure_ascii=False, indent=2), encoding="utf-8")
        print("written: %s" % out)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
