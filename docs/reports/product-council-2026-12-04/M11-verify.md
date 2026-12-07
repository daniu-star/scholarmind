# M11 验收：导出侧带来源对账

日期：2026-12-05 · 范围：`export_service._diagnosis_section` + 3 条测试

## 一、问题

M10 让**界面**上的每条诊断都能指向项目来源，但导出走的是另一条路径：
`src/backend/research/export_service.py:266` 的 `_diagnosis_section` 只写
`- [severity/category] problem（检查方式：模型阅读推断）建议：…`，
既没有依据、也不提来源。用户把 PDF 发给导师时，界面上的"项目来源"全部消失，
只剩一句"模型阅读推断"。

## 二、改了什么

| 位置 | 改动 |
|---|---|
| `export_service.py` import | `from . import artifact_service, claim_links, evidence_service` |
| `_diagnosis_section` | 先 `db.get(Document, version.document_id)` 取 `project_id`，再 `evidence_service.list_sources(..., owner_actor)` 读项目来源；逐条 `claim_links.link_finding({"quote","problem","reason"}, sources)` |
| 命中 | `依据：<标题>（<作者>，<年>）［<材料粒度>］`，最多 3 条 |
| 缺口 | `依据：引用的文献不在项目来源里（<锚点>…）`，最多 3 条 |
| 段尾 | `来源对账：N 条诊断中 M 条对上了项目来源，K 条引用的文献不在项目来源里。资料口径：该摘要只索引元数据与摘要级材料，不表示已读全文。` |
| 元数据 | 新增 `report_source_linked_count`、`report_source_gap_count` |

新增两个格式化 helper（`_format_source_link` / `_format_citation_miss`）与
`_owner_actor()`（`Actor` 只带 `user_id`，导出侧只需要归属过滤）。

## 三、为什么不用 `version.project_id`

`DocumentVersion` 上没有 `project_id`（它在 `Document` 上，见
`src/backend/research/models.py:55-58`）。第一版写成 `version.project_id` 会直接
`AttributeError`；改成先按 `version.document_id` 取 `Document` 再读 `project_id`，
并在取不到项目时传空列表（降级为"全部缺口"而不是崩）。

## 四、测试

`src/backend/tests/test_research_r2/test_export_source_links.py`（3 passed）：

| 用例 | 断言 |
|---|---|
| 命中来源 | 正文含 `依据：Platformization and youth sociability`、`［摘要］`、段尾 `1 条诊断中 1 条对上了项目来源`，`report_source_linked_count == 1` |
| 引用了但未登记 | 正文含 `依据：引用的文献不在项目来源里（Zhao 2019）`、`1 条引用的文献不在项目来源里`，`report_source_gap_count == 1` |
| 格式化 | 作者与年份用中文逗号连接、DOI 缺口渲染成 `DOI …`、中文作者渲染成 `王强 2021` |

建种子时又踩了三个仓库特有的坑：`research_projects.owner_id` 指向 `users` 表，
测试模块必须 `import src.backend.models.orm` 否则 `create_all` 报
`NoReferencedTableError`；`research_tasks.billing_group_id` 是 NOT NULL；
`FindingRow.version_id` 外键要求先有文档与版本（与 M10 同）。

回归：`pytest test_routers test_research_r1 test_research_r2` → **337 passed, 1 skipped**（48 分 21 秒）。

## 五、偏差与遗留

- **`get_task` 快照没带 `source_links`**：`TaskSnapshot` 是冻结契约（`extra=forbid`），
  为它加字段要动 `contracts.py` 与前端类型；诊断项本身已在 `list_findings` 里带，
  快照暂不动，记为 M12 候选。
- 导出只取每条诊断的前 3 条来源，多于 3 条时 PDF 会截断（界面不截断）。
- `include_report=false` 时以上全部不生效，行为不变。
