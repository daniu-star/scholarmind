"""诊断项 ↔ 项目来源 对账（M10）。

前半段是纯函数单测（不需要数据库），后半段是一条真库集成用例：种子项目 +
来源 + 任务 + 诊断项，直接调 ``task_service.list_findings``，确认链接真的挂上去了。
"""

from __future__ import annotations

import pytest

from src.backend.research import claim_links
from src.backend.research.contracts import Actor
from src.backend.research.models import (
    Document,
    DocumentVersion,
    FindingRow,
    Project,
    ResearchTask,
    SourceRecord,
)


SOURCES = [
    {
        "id": "src-1",
        "title": "Audience agency in the platform era",
        "authors": "Li Wei, Zhang Min",
        "year": 2020,
        "doi": "10.1177/0163443720916402",
        "metadata_status": "resolved",
        "material_level": "abstract",
    },
    {
        "id": "src-2",
        "title": "Platformization and youth sociability",
        "authors": "Chen Yu",
        "year": 2022,
        "doi": None,
        "metadata_status": "unresolved",
        "material_level": "metadata",
    },
]


class TestExtractCitations:
    def test_doi_is_extracted(self):
        found = claim_links.extract_citations("见 https://doi.org/10.1177/0163443720916402 。")
        assert found == [
            {"kind": "doi", "value": "10.1177/0163443720916402", "year": ""}
        ]

    def test_latin_author_year_is_extracted(self):
        found = claim_links.extract_citations("已有研究表明（Li, 2020）……")
        assert found == [{"kind": "author_year", "value": "Li", "year": "2020"}]

    def test_latin_author_year_with_et_al(self):
        found = claim_links.extract_citations("(Wang et al., 2021)")
        assert found[0]["value"] == "Wang"
        assert found[0]["year"] == "2021"

    def test_cjk_author_year_is_extracted(self):
        found = claim_links.extract_citations("（李伟，2020：45）指出……")
        assert found == [{"kind": "author_year", "value": "李伟", "year": "2020"}]

    def test_duplicates_across_fields_collapse(self):
        found = claim_links.extract_citations("(Li, 2020)", None, "(Li, 2020)")
        assert len(found) == 1

    def test_year_only_is_not_a_citation(self):
        # 只有年份、没有作者，不能当成引用锚点，否则会把整段历史叙述都算成引用。
        assert claim_links.extract_citations("2020 年的调查显示……") == []

    def test_plain_number_is_not_an_author(self):
        assert claim_links.extract_citations("样本量为 N = 1, 2020 人。") == []


class TestLinkFinding:
    def test_doi_match_returns_link(self):
        finding = {"quote": "（见 doi:10.1177/0163443720916402）", "problem": "", "reason": ""}
        link = claim_links.link_finding(finding, SOURCES)
        assert link["citation_anchors"] == 1
        assert link["source_gap"] is False
        assert [item["source_id"] for item in link["source_links"]] == ["src-1"]
        assert link["source_links"][0]["match"] == "doi"
        assert link["source_links"][0]["material_level"] == "abstract"

    def test_author_year_match_requires_same_year(self):
        finding = {"quote": "（Li, 2021）认为……", "problem": "", "reason": ""}
        link = claim_links.link_finding(finding, SOURCES)
        # 年份不一致就不算：这是"不猜"的底线。
        assert link["source_links"] == []
        assert link["source_gap"] is True

    def test_author_year_match_hits_source(self):
        finding = {"quote": "（Li, 2020）的访谈材料……", "problem": "", "reason": ""}
        link = claim_links.link_finding(finding, SOURCES)
        assert [item["source_id"] for item in link["source_links"]] == ["src-1"]
        assert link["source_links"][0]["match"] == "author_year"

    def test_cjk_author_year_hits_source_without_doi(self):
        sources = [{"id": "src-cn", "title": "平台化的地方经验", "authors": "李伟", "year": 2020}]
        finding = {"quote": "（李伟，2020）", "problem": "", "reason": ""}
        link = claim_links.link_finding(finding, sources)
        assert [item["source_id"] for item in link["source_links"]] == ["src-cn"]

    def test_no_citation_means_no_gap(self):
        finding = {"quote": "第三章缺少小节收束。", "problem": "段落过长", "reason": ""}
        link = claim_links.link_finding(finding, SOURCES)
        assert link["citation_anchors"] == 0
        assert link["source_links"] == []
        # 没有引用锚点的诊断项不是"来源缺口"，它的依据是原文引用块。
        assert link["source_gap"] is False

    def test_unmatched_citation_is_reported(self):
        finding = {"quote": "（Zhao, 2019）指出……", "problem": "", "reason": ""}
        link = claim_links.link_finding(finding, SOURCES)
        assert link["source_gap"] is True
        assert link["unmatched_citations"] == [
            {"kind": "author_year", "value": "Zhao", "year": "2019"}
        ]

    def test_duplicate_hits_are_deduped_by_source(self):
        finding = {"quote": "(Li, 2020) 与 doi:10.1177/0163443720916402", "problem": "", "reason": ""}
        link = claim_links.link_finding(finding, SOURCES)
        assert [item["source_id"] for item in link["source_links"]] == ["src-1"]

    def test_links_are_capped(self):
        sources = [
            {"id": f"s{i}", "title": f"t{i}", "authors": "Li Wei", "year": 2020}
            for i in range(20)
        ]
        finding = {"quote": "(Li, 2020)", "problem": "", "reason": ""}
        link = claim_links.link_finding(finding, sources)
        assert len(link["source_links"]) <= claim_links.MAX_LINKS_PER_FINDING

    def test_summarize_counts_citations_but_keeps_full_denominator(self):
        """with_citations 只数真正抽到锚点的条目，但分母必须是全部诊断。

        B3-3 之前这里是精确相等断言，把「分母只算谈引用的那部分」锁成了契约；
        现在 findings 恒为全部分数，另给两个覆盖率，两者不能互相顶替。
        """
        findings = [
            {"citation_anchors": 1, "source_links": [{"source_id": "a"}], "source_gap": False},
            {"citation_anchors": 1, "source_links": [], "source_gap": True},
            {"citation_anchors": 0, "source_links": [], "source_gap": False},
        ]
        stats = claim_links.summarize(findings)
        assert stats["findings"] == 3  # 全部分母
        assert stats["with_citations"] == 2  # 只有 2 条真的在谈文献
        assert stats["with_source_link"] == 1
        assert stats["source_gap"] == 1
        assert stats["citation_coverage"] == pytest.approx(0.5)
        assert stats["overall_coverage"] == pytest.approx(1 / 3)



async def _seed_document(db, *, project_id: str, owner_id: int, doc_id: str, version_id: str) -> None:
    """诊断项对 version_id 有外键，必须先落文档与版本，否则插入 finding 会 FK 失败。"""
    db.add(
        Document(
            id=doc_id,
            project_id=project_id,
            owner_id=owner_id,
            filename=f"{doc_id}.md",
            mime="text/markdown",
            size_bytes=1,
            content_hash=f"hash-{doc_id}",
            current_version_id=None,
        )
    )
    # 文档指向当前版本、版本又指向文档，外键成环，只能分两步 flush。
    await db.flush()
    db.add(
        DocumentVersion(
            id=version_id,
            document_id=doc_id,
            version_no=1,
            content_hash=f"vhash-{version_id}",
            text="正文",
            codepoints=2,
            parse_status="complete",
            source="upload",
        )
    )
    await db.flush()
    doc = await db.get(Document, doc_id)
    doc.current_version_id = version_id
    await db.flush()


@pytest.mark.asyncio
class TestFindingsWiring:
    async def test_list_findings_attaches_source_links(self, db):
        from src.backend.research import task_service

        project = Project(id="proj_link", owner_id=1, title="对账项目")
        db.add(project)
        await db.flush()
        await _seed_document(db, project_id="proj_link", owner_id=1, doc_id="doc_link", version_id="ver_link")
        db.add(
            SourceRecord(
                id="src-1",
                owner_id=1,
                project_id="proj_link",
                title="Audience agency in the platform era",
                authors="Li Wei",
                year=2020,
                doi="10.1177/0163443720916402",
                provider="crossref",
                metadata_status="resolved",
                material_level="abstract",
            )
        )
        task = ResearchTask(
            id="rtask_link",
            owner_id=1,
            project_id="proj_link",
            kind="review",
            objective="验证来源对账",
            input_json={"document_version_id": "ver_link"},
            billing_group_id="bg_link",
        )
        db.add(task)
        await db.flush()
        db.add(
            FindingRow(
                id="find_link",
                task_id="rtask_link",
                owner_id=1,
                version_id="ver_link",
                scope="document",
                category="evidence",
                severity="major",
                problem="论断缺少可核对的文献支撑。",
                reason="正文只给了作者-年份。",
                recommendation="补一条来源记录。",
                evidence_refs=[],
                locator={"scope": "document"},
                quote="（Li, 2020）的访谈显示……",
                checked_sections=["引言"],
                verification_method="model",
            )
        )
        await db.flush()

        findings = await task_service.list_findings(db, Actor(1), "rtask_link")

        assert len(findings) == 1
        finding = findings[0]
        assert finding.citation_anchors == 1
        assert finding.source_gap is False
        assert [item["source_id"] for item in finding.source_links] == ["src-1"]
        assert finding.source_links[0]["title"] == "Audience agency in the platform era"

    async def test_other_users_sources_are_not_used(self, db):
        from src.backend.research import task_service

        db.add(Project(id="proj_b", owner_id=2, title="别人的项目"))
        await db.flush()
        db.add(
            SourceRecord(
                id="src_other",
                owner_id=2,
                project_id="proj_b",
                title="Audience agency in the platform era",
                authors="Li Wei",
                year=2020,
                doi="10.1177/0163443720916402",
            )
        )
        db.add(Project(id="proj_a", owner_id=1, title="我的项目"))
        await db.flush()
        await _seed_document(db, project_id="proj_a", owner_id=1, doc_id="doc_a", version_id="ver_a")
        db.add(
            ResearchTask(
                id="rtask_a",
                owner_id=1,
                project_id="proj_a",
                kind="review",
                objective="x",
                input_json={"document_version_id": "ver_a"},
                billing_group_id="bg_a",
            )
        )
        await db.flush()
        db.add(
            FindingRow(
                id="find_a",
                task_id="rtask_a",
                owner_id=1,
                version_id="ver_a",
                scope="document",
                category="evidence",
                severity="minor",
                problem="引用未在项目内登记。",
                quote="（Li, 2020）",
                evidence_refs=[],
                locator={"scope": "document", "section": "引言"},
                checked_sections=["引言"],
                verification_method="model",
            )
        )
        await db.flush()

        findings = await task_service.list_findings(db, Actor(1), "rtask_a")

        # 别人项目里同名同 DOI 的来源不能算进来。
        assert findings[0].source_links == []
        assert findings[0].source_gap is True


def test_summarize_keeps_all_findings_in_denominator():
    """分母恒为全部诊断；谈文献的那部分单独给覆盖率。"""
    findings = [
        {"citation_anchors": 2, "source_links": [{"title": "a"}], "source_gap": False},
        {"citation_anchors": 1, "source_links": [], "source_gap": True},
        {"citation_anchors": 0, "source_links": [], "source_gap": False},
        {"citation_anchors": 0, "source_links": [], "source_gap": False},
    ]
    summary = claim_links.summarize(findings)

    assert summary["findings"] == 4
    assert summary["with_citations"] == 2
    assert summary["with_source_link"] == 1
    assert summary["source_gap"] == 1
    # 两种覆盖率都必须给，且不能互相顶替
    assert summary["citation_coverage"] == pytest.approx(0.5)
    assert summary["overall_coverage"] == pytest.approx(0.25)


def test_summarize_empty_list_does_not_divide_by_zero():
    summary = claim_links.summarize([])
    assert summary["findings"] == 0
    assert summary["citation_coverage"] == 0.0
    assert summary["overall_coverage"] == 0.0
