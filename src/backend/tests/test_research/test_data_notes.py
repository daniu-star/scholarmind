"""数据笺接口（架构 V2 / 取代 T22 图表）。

这组用例锁定四件事：

1. 只读：成功路径不落 Artifact、不产生二进制，响应里没有 base64/PNG；
2. 可复算：``data_digest`` 覆盖全量行，截断只影响 ``rows``，不影响值域与摘要；
3. 诚实：非数值整表拒绝（``NOTE_NON_NUMERIC`` 带 hint），不插值、不丢行；
4. 越权一律 404，跨项目引用 422，不泄露存在性。
"""
from __future__ import annotations

import pytest
from sqlalchemy import func, select

from ...research.models import Artifact
from ..test_research.conftest import (
    assert_error,
    create_project,
    upload_document,
    version_id_of,
)

NUMERIC_TABLE = """# 数据

| 年份 | 论文数 | 平均页数 |
| --- | --- | --- |
| 2020 | 120 | 12.5 |
| 2021 | 138 | 13.1 |
| 2022 | 152 | 13.8 |
| 2023 | 168 | 14.2 |
"""

CATEGORICAL_TABLE = """# 数据

| 变量 | 使用时长 |
| --- | --- |
| 短视频 | 30 |
| 直播 | 45 |
"""

PLAIN_TEXT = "# 无表格\n\n这段正文没有任何表格，也没有 CSV 块。\n"


async def _numeric_version(client) -> dict:
    project_id = await create_project(client, "数据笺验收")
    doc = await upload_document(client, project_id, filename="numbers.md", text=NUMERIC_TABLE)
    return {"project_id": project_id, "document_version_id": version_id_of(doc)}


async def _artifact_count(db) -> int:
    db.expire_all()
    return int((await db.execute(select(func.count()).select_from(Artifact))).scalar_one())


@pytest.mark.asyncio
async def test_default_columns_and_no_artifact(client_a, db):
    base = await _numeric_version(client_a)
    before = await _artifact_count(db)

    response = await client_a.post("/api/v1/research/data-notes", json=base)

    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["columns"] == ["年份", "论文数", "平均页数"]
    assert payload["row_count"] == 4
    assert payload["total_rows"] == 4
    assert payload["truncated"] is False
    assert payload["rows"][0] == [2020.0, 120.0, 12.5]
    # 首列作为横轴不参与值域统计，避免把年份当成“被绘制的数值”。
    assert payload["value_ranges"]["论文数"] == {"min": 120.0, "max": 168.0}
    assert payload["value_ranges"]["平均页数"] == {"min": 12.5, "max": 14.2}
    assert "年份" not in payload["value_ranges"]
    assert payload["data_digest"].startswith("sha256:")
    assert len(payload["data_digest"]) == len("sha256:") + 64
    assert payload["source"]["document_version_id"] == base["document_version_id"]
    assert payload["cleaning"] == {
        "missing_value_policy": "reject",
        "interpolated": False,
        "dropped_rows": 0,
    }
    # 只读：不落 Artifact（图表时代会落一个 kind=chart 的成果）。
    assert await _artifact_count(db) == before


@pytest.mark.asyncio
async def test_truncation_keeps_full_digest(client_a):
    base = await _numeric_version(client_a)

    full = (await client_a.post("/api/v1/research/data-notes", json=base)).json()
    truncated = (
        await client_a.post("/api/v1/research/data-notes", json={**base, "max_rows": 2})
    ).json()

    assert truncated["truncated"] is True
    assert truncated["row_count"] == 2
    assert truncated["total_rows"] == 4
    assert len(truncated["rows"]) == 2
    # 摘要与值域覆盖全量：截断不能被误当成“数据变少了”。
    assert truncated["data_digest"] == full["data_digest"]
    assert truncated["value_ranges"] == full["value_ranges"]


@pytest.mark.asyncio
async def test_explicit_column_mapping(client_a):
    base = await _numeric_version(client_a)

    response = await client_a.post(
        "/api/v1/research/data-notes",
        json={**base, "x_column": "年份", "y_columns": ["平均页数"]},
    )

    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["columns"] == ["年份", "平均页数"]
    assert payload["rows"][3] == [2023.0, 14.2]
    assert list(payload["value_ranges"]) == ["平均页数"]


@pytest.mark.asyncio
async def test_categorical_x_axis_is_returned_as_labels(client_a):
    """分类首列不再 422：横轴按原文标签返回，绝不悄悄编码成 1..n 的假数值。"""
    project_id = await create_project(client_a, "分类轴")
    doc = await upload_document(client_a, project_id, filename="cat.md", text=CATEGORICAL_TABLE)

    response = await client_a.post(
        "/api/v1/research/data-notes",
        json={"project_id": project_id, "document_version_id": version_id_of(doc)},
    )

    assert response.status_code == 200, response.text
    note = response.json()
    assert note["row_layout"] == "series"
    assert note["x_numeric"] is False
    assert note["x_name"] == "变量"
    assert note["x_labels"] == ["短视频", "直播"]
    assert note["rows"] == [[30.0], [45.0]]
    assert note["value_ranges"] == {"使用时长": {"min": 30.0, "max": 45.0}}


@pytest.mark.asyncio
async def test_unknown_column_and_missing_table(client_a):
    base = await _numeric_version(client_a)

    unknown = await client_a.post(
        "/api/v1/research/data-notes",
        json={**base, "x_column": "年份", "y_columns": ["不存在"]},
    )
    assert_error(unknown, 422, "NOTE_UNKNOWN_COLUMN")

    project_id = await create_project(client_a, "无表")
    doc = await upload_document(client_a, project_id, filename="plain.md", text=PLAIN_TEXT)
    empty = await client_a.post(
        "/api/v1/research/data-notes",
        json={"project_id": project_id, "document_version_id": version_id_of(doc)},
    )
    assert_error(empty, 422, "NOTE_NO_TABLE")


@pytest.mark.asyncio
async def test_cross_owner_returns_404(client_a, client_b):
    base = await _numeric_version(client_a)

    response = await client_b.post("/api/v1/research/data-notes", json=base)

    assert_error(response, 404)


@pytest.mark.asyncio
async def test_version_from_another_project_is_rejected(client_a):
    base = await _numeric_version(client_a)
    other_project = await create_project(client_a, "另一个项目")

    response = await client_a.post(
        "/api/v1/research/data-notes",
        json={**base, "project_id": other_project},
    )

    assert_error(response, 422, "PROJECT_DOCUMENT_MISMATCH")


# Word 表格在 document_parser 里被转成「制表符分隔的行块」，既不是 Markdown
# 管道表也不是 CSV。真实论文（docx）只有这种表，所以这里锁死两条路径：
# 数值型 TSV 能出数据笺，文本型 TSV 至少能被识别成表并给出可解释的错误。
TSV_TABLE = "年份\t论文数\t平均页数\n2020\t120\t12.5\n2021\t138\t13.1\n2022\t152\t13.8\n"

TEXT_TABLE = "样本特征\t取值范围\t试点媒体 (199家)\n媒体层级\t中央级媒体\t7 (3.5%)\n媒体层级\t省级媒体\t64 (32.2%)\n"


@pytest.mark.asyncio
async def test_word_table_tsv_is_recognized(client_a):
    project_id = await create_project(client_a, "Word 表格")
    doc = await upload_document(client_a, project_id, filename="word-table.md", text=TSV_TABLE)

    response = await client_a.post(
        "/api/v1/research/data-notes",
        json={"project_id": project_id, "document_version_id": version_id_of(doc)},
    )

    assert response.status_code == 200, response.text
    payload = response.json()
    assert payload["columns"] == ["年份", "论文数", "平均页数"]
    assert payload["row_count"] == 3
    assert payload["rows"][0] == [2020.0, 120.0, 12.5]
    assert payload["data_digest"].startswith("sha256:")


@pytest.mark.asyncio
async def test_text_word_table_is_identified_but_not_numeric(client_a):
    project_id = await create_project(client_a, "文本表格")
    doc = await upload_document(client_a, project_id, filename="text-table.md", text=TEXT_TABLE)

    response = await client_a.post(
        "/api/v1/research/data-notes",
        json={"project_id": project_id, "document_version_id": version_id_of(doc)},
    )

    # 文本型单元格（"7 (3.5%)"）不能静默转换成数字，也不能被当成「没有表」
    # ——必须说清楚是哪一列不可用（NOTE_NON_NUMERIC 带 hint），而不是
    # NOTE_NO_TABLE 式的「此卷无表」。
    error = assert_error(response, 422, "NOTE_NON_NUMERIC")
    assert error["message"]
