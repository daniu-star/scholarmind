"""数据笺（V2，取代 T22 的服务端图表渲染）。

架构约束（见 ``docs/reports/ARCH_V2_POETRY.md``）：服务端只出「数」，不出「画」。

- **数**：从已授权文档版本里抽取表格，校验每一格是有限数值，返回列、行、值域、
  摘要与来源；前端据此画版式表格与内联 SVG。
- **画**：由浏览器完成。服务端不再 import matplotlib/pandas，进程常驻内存从
  ~260 MB 降到 ~135 MB（免费档 512 MB 下才有余量跑真实研究任务）。

不变式（沿用 R2 对“诚实数据”的要求）：

1. 数据只能来自**已授权**的文档版本；跨项目引用返回 422，越权一律 404；
2. 非数值单元格整体 422 ``NOTE_NON_NUMERIC``，不插值、不丢行、不猜类型；
3. 返回行数上限 ``max_rows``（默认 200），截断时 ``truncated=true``，而
   ``data_digest`` 与 ``value_ranges`` 始终覆盖**全量**行，避免“截断后看起来对”；
4. 不落 Artifact、不产生二进制、不写入任务事件——数据笺是只读视图。
"""

from __future__ import annotations

import hashlib
import json
from typing import Dict, List, Optional, Sequence

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .contracts import Actor
from .errors import ResearchAPIError, invalid
from .models import Document
from .ownership import require_project, require_version
from .table_source import (
    SeriesTable,
    TableData,
    load_labeled_table,
    load_table,
    select_columns,
)

__all__ = ["MAX_NOTE_ROWS", "create_data_note", "note_digest", "note_value_ranges"]

#: 返回给前端的行数上限；比全表校验上限（5000）小得多，避免一次响应撑爆移动端。
MAX_NOTE_ROWS = 200
#: 硬上限：即使调用方传了更大的 ``max_rows`` 也不越过它。
_HARD_ROW_CAP = 1000


def note_value_ranges(table: TableData, *, skip_first: bool = True) -> Dict[str, Dict[str, float]]:
    """逐列计算 ``{"min": .., "max": ..}``。

    ``skip_first`` 为真时跳过第 0 列（通常是 x 轴/类别轴），只统计被绘制的数值列；
    空表返回 ``{}``。任一行非有限数值都会在校验阶段被拒，因此这里可以安全求和。
    """
    if not table.rows:
        return {}
    start = 1 if skip_first else 0
    ranges: Dict[str, Dict[str, float]] = {}
    for index in range(start, len(table.columns)):
        column = table.columns[index]
        values = [row[index] for row in table.rows]
        ranges[column] = {"min": min(values), "max": max(values)}
    return ranges


def note_digest(table: TableData) -> str:
    """对**全量**数据做稳定摘要（sha256），用于前端缓存与审计比对。"""
    payload = json.dumps(
        {"columns": list(table.columns), "rows": [list(row) for row in table.rows]},
        ensure_ascii=False,
        separators=(",", ":"),
        sort_keys=True,
    )
    return "sha256:" + hashlib.sha256(payload.encode("utf-8")).hexdigest()


async def _assert_version_in_project(db: AsyncSession, *, version, project_id: str) -> None:
    """确认文档版本属于该项目；跨项目引用按 422 处理（与 R2 图表语义一致）。"""
    result = await db.execute(select(Document).where(Document.id == version.document_id))
    document = result.scalar_one_or_none()
    if document is None or document.project_id != project_id:
        raise invalid(
            "PROJECT_DOCUMENT_MISMATCH",
            "文档版本不属于指定的项目。",
            {"project_id": project_id},
        )


def _normalize_columns(
    table: TableData,
    *,
    x_column: Optional[str],
    y_columns: Optional[Sequence[str]],
) -> TableData:
    """未指定列时默认「首列为横轴、其余为纵轴」；指定时按显式映射裁剪。"""
    if not x_column and not y_columns:
        if len(table.columns) < 2:
            raise invalid(
                "NOTE_TABLE_INVALID",
                f"表格只有 {len(table.columns)} 列，至少需要 1 个横轴列与 1 个数值列。",
                {"table_index": table.table_index, "columns": list(table.columns)},
            )
        return select_columns(
            table,
            x_column=table.columns[0],
            y_columns=list(table.columns[1:]),
        )
    resolved_x = (x_column or "").strip() or table.columns[0]
    resolved_y = [str(name).strip() for name in (y_columns or ()) if str(name).strip()]
    if not resolved_y:
        resolved_y = [name for name in table.columns if name != resolved_x]
    return select_columns(table, x_column=resolved_x, y_columns=resolved_y)


def _numeric_payload(
    *,
    project_id: str,
    version,
    selected: TableData,
    limit: int,
) -> Dict[str, object]:
    rows: List[List[float]] = [[float(value) for value in row] for row in selected.rows[:limit]]
    return {
        "table_index": selected.table_index,
        "columns": list(selected.columns),
        "row_layout": "columns",
        "x_numeric": True,
        "x_name": selected.columns[0] if selected.columns else "",
        "x_labels": [],
        "rows": rows,
        "row_count": len(rows),
        "total_rows": len(selected.rows),
        "truncated": len(selected.rows) > len(rows),
        "value_ranges": note_value_ranges(selected),
        "data_digest": note_digest(selected),
        "source": {
            "project_id": project_id,
            "document_version_id": version.id,
            "content_hash": version.content_hash,
            "text_hash": selected.source_text_hash,
        },
        "cleaning": {
            "missing_value_policy": "reject",
            "interpolated": False,
            "dropped_rows": 0,
        },
        "note": "服务端只提供数据与校验；图形由浏览器以 SVG 绘制，不产生位图。",
    }


def _series_payload(
    *,
    project_id: str,
    version,
    series: SeriesTable,
    limit: int,
) -> Dict[str, object]:
    """分类 x 轴（真实论文里最常见）：横轴原样返回标签，绝不转成 1..n 的假数值。"""
    rows: List[List[float]] = [
        [float(value) for value in row] for row in series.rows[:limit]
    ]
    labels: List[str] = list(series.x_labels[:limit])
    ranges: Dict[str, Dict[str, float]] = {}
    for index, name in enumerate(series.y_columns):
        values = [row[index] for row in series.rows]
        if values:
            ranges[name] = {"min": min(values), "max": max(values)}
    digest_payload = json.dumps(
        {
            "x": list(series.x_labels),
            "columns": list(series.y_columns),
            "rows": [list(row) for row in series.rows],
        },
        ensure_ascii=False,
        separators=(",", ":"),
        sort_keys=True,
    )
    return {
        "table_index": series.table_index,
        "columns": [series.x_name, *series.y_columns],
        "row_layout": "series",
        "x_numeric": False,
        "x_name": series.x_name,
        "x_labels": labels,
        "rows": rows,
        "row_count": len(rows),
        "total_rows": len(series.rows),
        "truncated": len(series.rows) > len(rows),
        "value_ranges": ranges,
        "data_digest": "sha256:" + hashlib.sha256(digest_payload.encode("utf-8")).hexdigest(),
        "source": {
            "project_id": project_id,
            "document_version_id": version.id,
            "content_hash": version.content_hash,
            "text_hash": series.source_text_hash,
        },
        "cleaning": {
            "missing_value_policy": "reject",
            "interpolated": False,
            "dropped_rows": 0,
        },
        "note": "分类轴按原文标签等距排布，未被编码成数值；图形由浏览器以 SVG 绘制。",
    }


async def create_data_note(
    db: AsyncSession,
    actor: Actor,
    *,
    project_id: str,
    document_version_id: str,
    table_index: int = 0,
    x_column: Optional[str] = None,
    y_columns: Optional[Sequence[str]] = None,
    max_rows: int = MAX_NOTE_ROWS,
) -> Dict[str, object]:
    """生成数据笺：全数值表走数值轴，分类首列走标签轴（绝不伪造数值）。

    返回结构见 ``ARCH_V2_POETRY.md`` §2.5。``row_layout`` 区分两种形态：

    - ``"columns"``：``rows`` 含横轴列（全数值表）；
    - ``"series"``：``rows`` 只含纵轴数值，横轴标签在 ``x_labels``（分类表），
      前端按 ``columns`` 表头与 ``x_labels`` 拼回版式表格。
    """
    await require_project(db, actor, project_id)
    version = await require_version(db, actor, document_version_id)
    await _assert_version_in_project(db, version=version, project_id=project_id)

    limit = int(max_rows or MAX_NOTE_ROWS)
    limit = max(1, min(limit, _HARD_ROW_CAP))

    try:
        table = await load_table(
            db, actor, document_version_id=document_version_id, table_index=table_index
        )
        selected = _normalize_columns(table, x_column=x_column, y_columns=y_columns)
    except ResearchAPIError as exc:
        # 只有横轴是分类文本这一种情况可以走「标签轴 + 自动跳过文本列」；
        # y 列里的非数值仍然必须报错，否则就是替用户猜数据。
        if exc.code != "NOTE_NON_NUMERIC":
            raise
        first_column = str((exc.details or {}).get("column") or "")
        requested_x = (x_column or "").strip()
        try:
            series, skipped = await load_labeled_table(
                db,
                actor,
                document_version_id=document_version_id,
                table_index=table_index,
                x_column=x_column,
                y_columns=y_columns,
            )
        except ResearchAPIError:
            raise exc from None
        if first_column and first_column != series.x_name:
            raise exc from None
        if requested_x and requested_x != series.x_name:
            raise exc from None
        payload = _series_payload(
            project_id=project_id, version=version, series=series, limit=limit
        )
        payload["cleaning"]["skipped_columns"] = skipped
        return payload

    return _numeric_payload(
        project_id=project_id, version=version, selected=selected, limit=limit
    )
