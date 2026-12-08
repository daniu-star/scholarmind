"""导出侧的来源对账：PDF/DOCX 里的依据必须和界面一致。"""

from __future__ import annotations

import pytest

# 建表需要 users 表先注册到 metadata（research_projects.owner_id 指向它）。
import src.backend.models.orm  # noqa: F401
from src.backend.research import export_service
from src.backend.research.models import (
    Document,
    DocumentVersion,
    FindingRow,
    Project,
    ResearchTask,
    SourceRecord,
)


def _finding_row(**overrides):
    data = dict(
        id="find_exp",
        task_id="rtask_exp",
        owner_id=1,
        version_id="ver_exp",
        scope="local",
        category="evidence",
        severity="major",
        problem="引言第三段的因果论断没有来源支撑。",
        reason="论断依赖平台化降低社交密度这一结论。",
        recommendation="补一条直接证据。",
        evidence_refs=[],
        locator={"scope": "local", "section": "引言", "paragraph": 3},
        quote="平台化显著降低了城市青年的社交密度（Li, 2020）。",
        checked_sections=[],
        required_user_action=None,
        verification_method="model",
    )
    data.update(overrides)
    return FindingRow(**data)


@pytest.mark.asyncio
async def test_diagnosis_section_appends_source_reference(db):
    db.add(Project(id="proj_exp", owner_id=1, title="导出项目"))
    await db.flush()
    db.add(
        Document(
            id="doc_exp",
            project_id="proj_exp",
            owner_id=1,
            filename="论文.md",
            mime="text/markdown",
            size_bytes=10,
            content_hash="hash-doc-exp",
            current_version_id=None,
        )
    )
    await db.flush()
    db.add(
        DocumentVersion(
            id="ver_exp",
            document_id="doc_exp",
            version_no=1,
            content_hash="vhash-exp",
            text="正文",
            codepoints=2,
            parse_status="complete",
            source="upload",
        )
    )
    await db.flush()
    doc = await db.get(Document, "doc_exp")
    doc.current_version_id = "ver_exp"
    db.add(
        SourceRecord(
            id="src-exp",
            owner_id=1,
            project_id="proj_exp",
            title="Platformization and youth sociability",
            authors="Li, W.",
            year=2020,
            doi="10.1177/0163443720916402",
            metadata_status="resolved",
            material_level="abstract",
        )
    )
    db.add(
        ResearchTask(
            id="rtask_exp",
            owner_id=1,
            project_id="proj_exp",
            kind="review",
            status="succeeded",
            objective="诊断",
            state_revision=1,
            attempt_no=1,
            billing_group_id="bg_exp",
        )
    )
    await db.flush()
    db.add(_finding_row())
    await db.flush()

    version = await db.get(DocumentVersion, "ver_exp")
    lines, meta = await export_service._diagnosis_section(db, 1, version)

    body = "\n".join(lines)
    assert "引言第三段的因果论断没有来源支撑。" in body
    assert "依据：Platformization and youth sociability" in body
    assert "［摘要］" in body
    # B3-3：分母固定为全部诊断，并交代其中多少条含文献引用。
    assert "来源对账：共 1 条诊断，其中 1 条含文献引用，1 条对上了项目来源" in body
    assert meta["report_source_quoted_count"] == 1
    assert meta["report_source_linked_count"] == 1
    assert meta["report_source_gap_count"] == 0


@pytest.mark.asyncio
async def test_diagnosis_section_marks_missing_source(db):
    db.add(Project(id="proj_gap", owner_id=1, title="缺口项目"))
    await db.flush()
    db.add(
        Document(
            id="doc_gap",
            project_id="proj_gap",
            owner_id=1,
            filename="论文.md",
            mime="text/markdown",
            size_bytes=10,
            content_hash="hash-doc-gap",
            current_version_id=None,
        )
    )
    await db.flush()
    db.add(
        DocumentVersion(
            id="ver_gap",
            document_id="doc_gap",
            version_no=1,
            content_hash="vhash-gap",
            text="正文",
            codepoints=2,
            parse_status="complete",
            source="upload",
        )
    )
    await db.flush()
    doc = await db.get(Document, "doc_gap")
    doc.current_version_id = "ver_gap"
    db.add(
        ResearchTask(
            id="rtask_gap",
            owner_id=1,
            project_id="proj_gap",
            kind="review",
            status="succeeded",
            objective="诊断",
            state_revision=1,
            attempt_no=1,
            billing_group_id="bg_exp",
        )
    )
    await db.flush()
    db.add(
        _finding_row(
            id="find_gap",
            task_id="rtask_gap",
            version_id="ver_gap",
            quote="（Zhao, 2019）提出的框架并不适用于本样本。",
        )
    )
    await db.flush()

    version = await db.get(DocumentVersion, "ver_gap")
    lines, meta = await export_service._diagnosis_section(db, 1, version)

    body = "\n".join(lines)
    assert "依据：引用的文献不在项目来源里（Zhao 2019）" in body
    assert "1 条引用的文献不在项目来源里" in body
    assert meta["report_source_gap_count"] == 1


def test_format_helpers_are_readable():
    link = {
        "title": "Platformization and youth sociability",
        "authors": "Li, W.; Zhao, M.",
        "year": 2020,
        "material_level": "abstract",
    }
    text = export_service._format_source_link(link)
    assert "Platformization and youth sociability" in text
    assert "Li, W.; Zhao, M.，2020" in text
    assert "［摘要］" in text
    assert export_service._format_citation_miss({"kind": "doi", "value": "10.1/abc"}).startswith("DOI ")
    miss = export_service._format_citation_miss({"kind": "author_year", "value": "王强", "year": "2021"})
    assert miss == "王强 2021"


@pytest.mark.asyncio
async def test_diagnosis_section_separates_quoted_from_plain(db):
    """没有文献引用的诊断项不能被从分母里悄悄拿掉。

    旧版口径是「只统计抽到引用锚点的诊断项，避免分母虚高」，两条诊断里若只有
    一条谈文献、且它恰好对上了来源，读数会是 100% —— 读者看不出另一条根本没谈
    文献。这里锁住：分母恒为全部分数，并显式说明其余条目的依据来源。
    """
    db.add(Project(id="proj_mix", owner_id=1, title="混合项目"))
    await db.flush()
    db.add(
        Document(
            id="doc_mix",
            project_id="proj_mix",
            owner_id=1,
            filename="论文.md",
            mime="text/markdown",
            size_bytes=10,
            content_hash="hash-doc-mix",
            current_version_id=None,
        )
    )
    await db.flush()
    db.add(
        DocumentVersion(
            id="ver_mix",
            document_id="doc_mix",
            version_no=1,
            content_hash="hash-ver-mix",
            text="引言（Li, 2020）。方法与结果缺失。",
            codepoints=20,
            parse_status="complete",
            source="upload",
        )
    )
    await db.flush()
    db.add(
        SourceRecord(
            id="src_mix",
            owner_id=1,
            project_id="proj_mix",
            title="Platformization and youth sociability",
            authors="Li Wei",
            year=2020,
            doi="10.1177/0163443720916402",
            provider="crossref",
            metadata_status="resolved",
            material_level="abstract",
        )
    )
    await db.flush()
    db.add(
        ResearchTask(
            id="rtask_mix",
            owner_id=1,
            project_id="proj_mix",
            kind="review",
            objective="诊断",
            state_revision=1,
            attempt_no=1,
            billing_group_id="bg_mix",
        )
    )
    await db.flush()
    # 第 1 条谈文献（能对上来源），第 2 条谈结构（完全不涉及文献）。
    db.add(_finding_row(id="find_mix_a", task_id="rtask_mix", version_id="ver_mix"))
    db.add(
        _finding_row(
            id="find_mix_b",
            task_id="rtask_mix",
            version_id="ver_mix",
            category="structure",
            problem="缺少方法一节。",
            reason="全文没有交代数据来源与分析步骤。",
            recommendation="补方法一节。",
            quote="",
        )
    )
    await db.flush()

    version = await db.get(DocumentVersion, "ver_mix")
    lines, meta = await export_service._diagnosis_section(db, 1, version)
    body = "\n".join(lines)

    assert meta["report_finding_count"] == 2
    assert meta["report_source_quoted_count"] == 1
    assert meta["report_source_linked_count"] == 1
    assert "共 2 条诊断" in body
    assert "其余 1 条依据是原文引用块" in body
