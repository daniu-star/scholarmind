# M10 验收：诊断项与项目来源对账

日期：2026-12-05 · 范围：后端 `claim_links` + 契约扩展 + `list_findings` 接线 + 前端两处渲染

## 一、为什么做这件事

诊断报告里最容易被当成"幻觉"的部分，是每条问题后面的依据。改动前它只有两种形态：

| 位置 | 改动前 | 问题 |
|---|---|---|
| `src/frontend/src/components/research/FindingCard.js:112-121` | `evidence_refs` 渲成一排 `shortId` 灰胶囊 | 用户读不懂 `ev-3fa2` 是什么 |
| `src/backend/research/models.py:276-305` | `evidence_refs` 是模型输出的字符串数组 | 没有指向项目里任何真实来源 |
| `Evidence` 表 + `evidence_service.create_evidence` | 有表、有写库函数 | **无生产路由调用**，只被测试用 |

所以"引用"这件事在界面上从来没有闭环：用户看到的是一串编号，后端也说不清它们对应哪篇文献。

## 二、改了什么

| 层 | 文件 | 改动 |
|---|---|---|
| 算法 | `src/backend/research/claim_links.py`（新增） | 从 `quote/problem/reason` 抽 DOI 与作者-年份锚点，与项目来源做匹配 |
| 契约 | `src/backend/research/contracts.py` | `Finding` 增 `source_links / citation_anchors / unmatched_citations / source_gap` |
| 服务 | `src/backend/research/task_service.py` | `list_findings` 读出项目来源并逐条对账 |
| 前端 | `src/frontend/src/components/research/FindingCard.js` | 新增"项目来源"区块与"不在项目来源里"提示 |
| 前端 | `src/frontend/src/components/research/DiagnosisReport.js` | 头部显示"N 条带引用，其中 M 条对上来源" |
| 样式 | `src/frontend/src/pages/ResearchWorkspace.js` | `injectStyles()` 追加 10 条 `.rw-src-*` 规则 |

匹配规则（刻意保守）：

- DOI 精确相等才算命中；
- 作者-年份必须**年份一致**，作者姓氏匹配（拉丁取首 token，中文取前 2–3 字）；
- 只有年份、没有作者的文本（`2020 年的调查`）不算引用；
- 纯数字（`N = 1, 2020 人`）不会被误认成作者；
- 一条都对不上才叫 `source_gap`；**没有引用锚点的诊断项不算缺口**，因为它的依据是原文引用块（`locator` + `quote`）。

## 三、界面行为

| 场景 | 显示 |
|---|---|
| 诊断项引用了已存来源 | "项目来源（1）" + 标题 / 作者·年份·DOI + 材料粒度胶囊 + `DOI 对上` |
| 引用了但项目里没有 | 虚线框"引用的文献不在项目来源里" + 最多 4 个锚点（`Zhao 2019、王强 2021`） |
| 报告头部 | "带文献引用的诊断 2 条，其中 1 条对上了项目来源，1 条引用的文献不在项目来源里。" |

实测（`tmp/m10/links-check.mjs`，用组件直接渲染两屏视口）：

| 指标 | 1440×900 | 390×844 |
|---|---|---|
| 覆盖率文案 | 正确 | 正确 |
| 来源条目 | 1 条，作者/年份/DOI 正确 | 同 |
| 胶囊 | `摘要` + `DOI 对上` | 同 |
| 缺口提示 | `Zhao 2019、王强 2021` | 同 |
| 中文 <14px | 0 | 0 |
| 横向溢出 | 无 | 无 |
| 控制台错误 | 0 | 0 |

截图：`tmp/m10/shots/links-panel.png`、`tmp/m10/shots/links-panel-390.png`。

## 四、测试

| 测试 | 结果 |
|---|---|
| `src/backend/tests/test_research_r2/test_claim_links.py` | 18 passed（纯函数 16 + 集成 2） |
| `pytest src/backend/tests/test_routers src/backend/tests/test_research_r2 src/backend/tests/test_research_r1` | **334 passed, 1 skipped**（153s） |
| `npm run build:frontend` | 成功，`/assets/index-DD098j7H.js` |

集成用例覆盖了两件必须成立的事：别的用户的来源不会被算进对账（`owner=2` 同 DOI 不算）；项目来源为 0 时 `source_gap` 为真。

## 五、与 roadmap 的偏差

1. **没有自动"补来源"**。缺口只提示、不代劳——替用户存来源会把"我没读过"变成"系统说我有"。
2. **没有把 `evidence_refs` 删掉**。老数据仍有这串编号，暂时并存；等渲染侧全量切到 `source_links` 后再删。
3. **没做来源详情抽屉**。点击来源只到标题级，跳转详情留给 M11。

## 六、遗留

- `source_links` 只在 `list_findings` 里算，`get_task`/导出不带宽；导出 PDF 时仍只有 `evidence_refs`。
- 作者-年份匹配对"同一作者同年多篇"无法区分，会在 `unmatched_citations` 里留一条而非误配。
- `material_level` 目前来自项目来源记录，不代表 Agent 真的读过全文（回到 P0-04 的边界）。
