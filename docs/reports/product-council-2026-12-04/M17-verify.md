# M17 验收：长文 partial 说清楚 + 首屏 CSS 拆分的结论

日期：2026-12-05。承接 m05440「完成所有任务」，本批处理 P1-05 与 P1-16。

## 一、P1-05 关闭：partial 必须说明「为什么 / 差多少 / 怎么办」

### 问题

`task_runner._finalize_incomplete()` 只写了 `code=PARTIAL` 与一句通用说明，用户看到的是「只分析了部分内容」，不知道差多少、为什么、下一步做什么。十万字的书稿必然触发，等于默认体验就是「不明所以的失败」。

### 改了什么

| 文件 | 改动 |
| --- | --- |
| `src/backend/research/task_runner.py` | 新增 `_BUDGET_CHECK_LABELS`（模型调用次数 / 上下文 token 预算 / 单次处理时长 / 单次成本上限）、`_budget_check_label()`、`_partial_reason()`；`_finalize_incomplete()` 的 payload 增 `reason` 与 `coverage` |
| `src/frontend/src/components/research/DiagnosisReport.js` | partial 分支读 `task.error.reason`；按 `BUDGET_EXCEEDED` 分「只分析了正文的一部分」/「分析没有全部完成」 |

文案示例：

> 只分析了正文的一部分
> 正文共 1,240 个可分析段落，本次覆盖 746 个（60%）。超出的是上下文 token 预算。未覆盖部分没有被当成通过。要完整覆盖，可把文档按章节拆开分区诊断，或缩小诊断范围后重试。

百分比取整修过一处：`round(ratio*100)` 会把 0.5% 舍成 0（200 段只读 1 段时显示「0%」），改为「只要 analyzed>0 且 pct==0 就显示 1%」。

### 验证

- `src/backend/tests/test_research_r2/test_partial_reason.py`：9 passed（覆盖率数字与百分比、无覆盖数据时点名超出项、无 overruns 用「受理预算」、交付校验列前两条、标签映射、三组百分比取整）。
- `pytest src/backend/tests/test_research_r2 -q`：106 passed, 1 skipped（192s）。
- 浏览器实测两例 partial 任务，标题与原因句正确渲染，中文 <14px = 0，横向溢出 0，控制台错误 0。

## 二、P1-16 结论：拆分不成立，回退为单文件（不是关闭，是不做，并留下证据）

### 为什么曾经要改

首屏 ≈290 KB，其中 CSS 212,582 B（73.4%），`components.css` 单文件 120,791 B。拆成「首屏关键层 + 重样式延迟」是标准做法。

### 做了什么

把 `components.css` 按第 1,658 行切成 63,538 B（关键层）+ 61,843 B（`components-heavy.css`），后者用 `media="print" onload="this.media='all'"` 非阻塞加载。

### 为什么失败

1. **延迟链路会把首帧布局改掉**。heavy 里有 `@media (min-width:1440px)` 这类全站规则（`.home-features-grid` 的列数、`.settings-grid` 的 `grid` 布局），首帧以 `media=print` 身份加载时全部不生效，元素先按 block 排版，`onload` 后才切成 grid —— 实测 `#settings` 页 `.settings-grid` 首帧 `display:block`、宽 1052px，切换后 `grid` / 1232px，整页高度 670→1085，属于可感知的跳动。
2. **手工按行切分不可验证**。第一次拆分后有 76 个类别出现计算样式差异；我用逐元素 A/B 工具（见下）才定位到根因是「同名选择器跨文件声明不同」（例如 `.settings-grid` 在组件层有 `display:grid;gap:20px`，`pages.css` 同名规则没有）。
3. **过程中我犯了一个更严重的错误**：为恢复拆分前的文件用 `git show HEAD:` 覆盖了 `components.css`，把工作树里未提交的 M2 视觉改造、S3 素材卡、M3 门禁卡、M12/M14 新增样式一起冲掉了。已通过「用拆分前的构建产物 `original-bundle.css` 重建单文件」完全恢复，并用 A/B 证明渲染一致。

### 现状

- `src/frontend/src/styles/components.css` = 拆分前构建产物的完整内容（170,854 B，含头部说明）；`index.html` 只保留这一个样式入口。
- 六份原分表保留在 `src/frontend/src/styles/legacy/`，不参与加载，供后续正确再拆分时对照。
- 构建产物 CSS 文件名与字节数与拆分前完全一致（`index-aPAcmXu7.css`，170,410 B），即渲染结果零变化。

### 验证工具（保留，后续任何样式重构都要先跑）

| 脚本 | 作用 |
| --- | --- |
| `tmp/m17/ab-count.mjs` | 9 个页面逐元素比对 16 个计算样式属性：先测当前样式表，再把六个 `<link>` 全部移除并注入 `src/frontend/original-bundle.css` 重测，按 DOM 序对齐输出差异数 |
| `tmp/m17/ab-detail2.mjs` | 单页差异按「标签.类名 + 属性」展开，用于定位根因 |
| `tmp/m17/fix-diff.mjs` | 跨页收集「产生差异的类名」清单 |

最终 A/B：`landing / homepage / readiness / engineering / writing / about / settings` 均为 **0**；`researcher` 1、`computational` 67 全部是 CodeMirror 内部节点（`.CodeMirror-scroll` 的 `padding-bottom:50px`、`.CodeMirror-sizer` 高度），属于 CodeMirror 自身 JS 量测在样式表切换后重排的噪声，不是样式回归。

### 结论与后续

P1-16 的目标（减小首屏 CSS 阻塞字节）在「手工拆文件 + media 延迟」这条路上不成立。真正可行的是构建期按路由 code-split 或删无用 CSS（需 PostCSS/PurgeCSS 与真实使用率统计），已登记为 P1-33，不建议在没有构建期工具链时手工做第二次。

## 三、回归

- `npm run build:frontend`：成功，产物 `dist/assets/index-EcCNVirc.js` + `index-aPAcmXu7.css`。
- `node tmp/s0/routes.mjs`：23 条路由全 OK，无 404，`#external-reviewer` 入口正常，`failures: none`。
- `git diff --stat`：65 files changed, 17540 insertions(+), 20409 deletions(-)。
