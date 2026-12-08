"""诊断项与项目来源的对账：能对上就给链接，对不上就明说。

为什么单独一个模块：诊断（FindingRow）只说「这里有问题」，但用户真正要的是
「这条结论有没有我在项目里存过的文献支撑」。两者之间此前没有任何连线——
``evidence_refs`` 是模型给的不可读字符串，``Evidence`` 表虽存在却无生产写入。

本模块只做一件事，且绝不猜：
1. 从诊断项的 ``quote`` / ``problem`` / ``reason`` 里抽出**可机器核对**的引用锚点
   （DOI、拉丁作者-年份、中文作者-年份）；
2. 拿这些锚点去项目内已保存来源（``SourceRecord``）里做精确比对；
3. 命中就返回来源链接，没命中就把该锚点记成 ``unmatched``，由前端明确显示
   「引用了文献，但不在项目来源里」——而不是假装有依据。
"""

from __future__ import annotations

import re
import unicodedata
from typing import Any, Dict, Iterable, List, Optional

__all__ = [
    "DOI_RE",
    "LATIN_AUTHOR_YEAR_RE",
    "CJK_AUTHOR_YEAR_RE",
    "MAX_LINKS_PER_FINDING",
    "extract_citations",
    "normalize_title",
    "source_keys",
    "link_finding",
    "summarize",
]

MAX_LINKS_PER_FINDING = 8

DOI_RE = re.compile(r"10\.\d{4,9}/[-._;()/:<>A-Za-z0-9]+")
LATIN_AUTHOR_YEAR_RE = re.compile(
    r"(?<![A-Za-z])([A-Z][A-Za-z\-']{1,30})(?:\s+(?:et\s+al\.?|等))?\s*[，,]\s*(\d{4})(?!\d)"
)
CJK_AUTHOR_YEAR_RE = re.compile(r"[（(]([\u4e00-\u9fa5]{2,6})[，,]\s*(\d{4})(?:\s*[：:][^）)]{0,60})?[）)]")

_TITLE_DROP = str.maketrans("", "", "，。、；：？！“”‘’《》〈〉（）()[]【】{}—–-_·,.;:?!\"'`~!@#$%^&*+=|\\/<>")


def normalize_title(value: Any) -> str:
    """标题归一：全角转半角、去空白、去标点、小写。用于保守比对。"""
    if not value:
        return ""
    text = unicodedata.normalize("NFKC", str(value)).lower()
    text = re.sub(r"[\s\u3000]+", "", text)
    return text.translate(_TITLE_DROP)


def _clean_doi(value: str) -> str:
    return value.rstrip(".。,，；;)）】]").lower()


def extract_citations(*texts: Optional[str]) -> List[Dict[str, str]]:
    """抽出可核对的引用锚点；同一锚点只保留一次。"""
    found: List[Dict[str, str]] = []
    seen: set = set()
    for text in texts:
        if not text:
            continue
        for match in DOI_RE.finditer(text):
            doi = _clean_doi(match.group(0))
            if not doi or len(doi) < 6 or doi in seen:
                continue
            seen.add(doi)
            found.append({"kind": "doi", "value": doi, "year": ""})
        for match in LATIN_AUTHOR_YEAR_RE.finditer(text):
            author, year = match.group(1), match.group(2)
            key = f"{author.lower()}:{year}"
            if key in seen:
                continue
            seen.add(key)
            found.append({"kind": "author_year", "value": author, "year": year})
        for match in CJK_AUTHOR_YEAR_RE.finditer(text):
            author, year = match.group(1), match.group(2)
            key = f"{author}:{year}"
            if key in seen:
                continue
            seen.add(key)
            found.append({"kind": "author_year", "value": author, "year": year})
    return found


def _author_surnames(authors: Optional[str]) -> List[str]:
    """从「Li Wei, Chen Yu」这类字符串里取姓氏候选（拉丁取首段，中文取前两字）。"""
    if not authors:
        return []
    out: List[str] = []
    for chunk in re.split(r"[;,、，；/|]", str(authors)):
        chunk = chunk.strip()
        if not chunk:
            continue
        if re.match(r"^[\u4e00-\u9fa5]", chunk):
            out.append(chunk[:2])
            out.append(chunk[:3])
        else:
            token = re.split(r"\s+", chunk)[0]
            if token:
                out.append(token)
    return [item.lower() for item in out if item]


def source_keys(source: Dict[str, Any]) -> Dict[str, Any]:
    """把一条来源压成可比对的三把钥匙：DOI、标题、作者姓氏集合。"""
    return {
        "doi": _clean_doi(str(source.get("doi") or "")) or None,
        "title": normalize_title(source.get("title")),
        "surnames": set(_author_surnames(source.get("authors"))),
        "year": str(source.get("year") or ""),
    }


def _match_one(citation: Dict[str, str], sources: Iterable[Dict[str, Any]]) -> Optional[Dict[str, Any]]:
    for source in sources:
        keys = source_keys(source)
        if citation["kind"] == "doi":
            if keys["doi"] and keys["doi"] == citation["value"]:
                return {"source": source, "match": "doi"}
            continue
        # 作者-年份：姓或名首段命中 + 年份一致才算，年份不同一律不算。
        author = citation["value"].lower()
        if not author:
            continue
        if keys["year"] and citation["year"] and keys["year"] != citation["year"]:
            continue
        surname_hit = any(author == item or (len(item) >= 2 and item in author) for item in keys["surnames"])
        if surname_hit:
            return {"source": source, "match": "author_year"}
    return None


def link_finding(finding: Dict[str, Any], sources: List[Dict[str, Any]]) -> Dict[str, Any]:
    """给一条诊断项算出来源对账结果（纯函数，便于单测）。"""
    citations = extract_citations(
        finding.get("quote"), finding.get("problem"), finding.get("reason")
    )
    links: List[Dict[str, Any]] = []
    unmatched: List[Dict[str, str]] = []
    used: set = set()
    for citation in citations:
        hit = _match_one(citation, sources)
        if not hit:
            unmatched.append(citation)
            continue
        source = hit["source"]
        sid = str(source.get("id") or "")
        if not sid or sid in used:
            continue
        used.add(sid)
        links.append(
            {
                "source_id": sid,
                "title": str(source.get("title") or "（无标题）"),
                "authors": str(source.get("authors") or ""),
                "year": source.get("year"),
                "doi": source.get("doi") or None,
                "material_level": str(source.get("material_level") or "metadata"),
                "metadata_status": str(source.get("metadata_status") or "unresolved"),
                "match": hit["match"],
            }
        )
        if len(links) >= MAX_LINKS_PER_FINDING:
            break
    return {
        "source_links": links,
        "citation_anchors": len(citations),
        "unmatched_citations": unmatched[:MAX_LINKS_PER_FINDING],
        # 只有「确实抽到了引用、但一条都没对上」才叫缺口；完全没引用的诊断项不算缺口，
        # 因为它的依据是原文引用块（locator/quote），不是文献。
        "source_gap": bool(citations) and not links,
    }


def summarize(findings: List[Dict[str, Any]]) -> Dict[str, Any]:
    """报告级覆盖：三种分母分开给，不允许任何一方被省略而显得更高。

    旧版只统计「抽到引用锚点」的诊断项，理由是「避免分母虚高」——但那让
    10 条诊断里 2 条谈引用、2 条对上时显示成 100%，读者看不出另外 8 条
    根本没谈文献。现在 findings 永远是全部分母，另给两个分项：

    - ``findings``：全部诊断条数，唯一分母
    - ``with_citations``：其中抽到引用锚点的条数（有多少条在谈文献）
    - ``with_source_link``：对上项目来源的条数
    - ``source_gap``：引用了文献但一条都没对上的条数
    - ``citation_coverage``：在「谈文献的那部分」里的对上比例，0~1
    - ``overall_coverage``：在全部诊断里的对上比例，0~1
    """
    with_anchor = 0
    with_link = 0
    gap = 0
    for finding in findings:
        if finding.get("citation_anchors"):
            with_anchor += 1
            if finding.get("source_links"):
                with_link += 1
            elif finding.get("source_gap"):
                gap += 1
    total = len(findings)
    return {
        "findings": total,
        "with_citations": with_anchor,
        "with_source_link": with_link,
        "source_gap": gap,
        "citation_coverage": (with_link / with_anchor) if with_anchor else 0.0,
        "overall_coverage": (with_link / total) if total else 0.0,
    }
