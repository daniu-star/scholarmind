# ScholarMind 架构 V2 · 无图像渲染与「诗配画」界面

> 状态：已实施（R3 决策）
> 触发：用户 m10467 要求删除图片渲染模块、保留多智能体协作与 Loop Engineering，并压缩内存、重做 UI/UX。
> 关联：PRD T22 / AT-055（图表）在本版**主动下线**，以「数据笺」替代；其余 R0–R2 能力不变。

---

## 1. 背景与约束

| 约束 | 数值 | 来源 |
| --- | --- | --- |
| 免费托管内存 | 512 MB（Render free / 0.1 CPU） | render.com/docs/free |
| 现状常驻内存 | **259.7 MB**（`create_app()`，Windows WorkingSet） | `tools/mem_probe.py` |
| 唯一重依赖入口 | `app.py → routers/agent.py → services/agent_service.py → services/chart_service.py → matplotlib` | traceback |
| 目标 | **< 150 MB** 常驻，冷启动 < 20 s | 本设计 |

实测拆解（同机、同解释器，逐段 import 后的增量）：

```
baseline            15.8 MB
+ numpy             27.6 MB   (+11.8)
+ pandas            71.5 MB   (+55.7)
+ matplotlib        61.4 MB   (独立增量 +45.5)
+ sklearn.cluster  158.1 MB   (+142.3，实际无引用)
create_app()       259.7 MB
create_app()（stub 掉 services.chart_service） 134.5 MB   ← 省 125 MB
```

结论：**图片渲染不是“一个功能”，而是把 125 MB 的 C 扩展常驻内存挂在进程上**。删掉它，免费档才有余量跑真实研究任务（LLM 调用 + 文档解析 + SQLite 写入）。

---

## 2. 架构 V2：服务端只出「数」，客户端才出「画」

### 2.1 链路对比

```
V1（已删除）
  文档 → 表格解析 → matplotlib Agg → PNG bytes → Artifact(base64) → 前端 <img>
                          ↑ 125 MB 常驻 + 300 dpi 渲染开销

V2（本版）
  文档 → 表格解析（纯 Python）→ 校验/值域/摘要（JSON）→ 前端「数据笺」
                                              ├─ 版式表格（可读、可复制）
                                              └─ 内联 SVG 墨线（0 依赖、0 请求）
```

**为什么不是“前端画图也算渲染”**：约束是服务端内存，不是“画”。前端 SVG 由浏览器绘制，不占服务器内存、不产生 PNG、不需要字体缓存，也不违反“只用真实数据”的契约——数值仍由服务端校验并附 provenance。

### 2.2 删除清单（服务端像素渲染）

| 文件 | 说明 |
| --- | --- |
| `src/backend/research/chart_render.py` | matplotlib Agg 渲染器（468 行） |
| `src/backend/research/chart_service.py` | PNG 成果服务（311 行） |
| `src/backend/services/chart_service.py` | 旧 14 类图表入口（import matplotlib） |
| `src/backend/services/chart_data.py` | pandas/numpy 数据准备 |
| `src/backend/services/chart_style.py` | 灰阶样式表 |
| `src/backend/services/chart_functions/` | `_basic.py`/`_advanced.py`（scipy KDE、pandas） |
| `src/backend/tasks/chart_tasks.py`、`src/backend/scheduler/chart_tasks.py` | Celery 出图任务 |
| `src/backend/models/schemas/chart.py` | 旧 `ChartRequest`（依赖 chart_service 做校验） |
| 路由 `POST /api/v1/research/charts`、能力 `chart_generation`、Agent 技能 `chart_generation` | 同步下线 |

### 2.3 保留清单（多智能体 + Loop Engineering，明确不动）

| 层 | 模块 | 作用 |
| --- | --- | --- |
| 多智能体 | `services/agent_service.py`、`services/agent/skill_router.py`、`services/agent/prompt_builder.py`、`routers/agent.py`、`routers/ws.py` | 对话式多技能协作（文献检索、润色、综述、架构等），仅移除 `chart_generation` 一个技能 |
| 研究编排 | `research/task_runner.py`、`research/runtime.py`、`research/pipelines/` | 任务分段执行、租约、重试、事件流 |
| Loop Engineering | `research/review_workflow.py`、`research/checkpoints.py`、`research/revision_service.py`、`research/budget.py`、`research/completeness.py` | 诊断→问题→目标→修改→复检的闭环，检查点续跑、预算闸门 |
| 可靠投递 | `research/outbox.py`、`research/dispatcher.py`、`research/task_repository.py` | 事务性 outbox、租约 fencing、僵尸任务清扫 |
| 数据 | `research/chart_data_source.py`（改名复用为表格源）、`research/embeddings.py` | 表格解析、向量检索（词法降级） |

> 判断标准：删“像素”，不删“编排”。所有 Loop 结构与 Agent 路由保留，只把图表技能从技能表中摘掉。

### 2.4 内存预算（V2 目标）

| 段 | 预算 |
| --- | --- |
| Python + FastAPI + SQLAlchemy + uvicorn | ~95 MB |
| 研究域模型/服务导入 | ~25 MB |
| 文档解析（按需：pdfplumber/python-docx 懒加载） | +15 MB（仅解析时） |
| 运行时余量（LLM 请求、SQLite page cache、任务事件） | ~120 MB |
| **稳态合计** | **~135 MB / 512 MB** |

部署侧加固：
- `uvicorn` 单 worker（免费档 0.1 CPU，多 worker 只会互相抢内存）；
- `MALLOC_ARENA_MAX=2`、`PYTHONMALLOC=malloc` 降低 glibc arena 碎片；
- `requirements-deploy.txt` 移除 `matplotlib/pandas/scipy/seaborn/scikit-learn`，安装体积从 ~900 MB 降到 ~180 MB，冷启动更快。

### 2.5 新契约：数据笺 `POST /api/v1/research/data-notes`

请求：

```json
{ "project_id": "...", "document_version_id": "...", "table_index": 0,
  "x_column": "年份", "y_columns": ["样本量"], "max_rows": 200 }
```

响应（无图片、无 base64）：

```json
{ "table_index": 0,
  "columns": ["年份", "样本量"],
  "rows": [[2019, 120], [2020, 138]],
  "row_count": 2, "truncated": false,
  "value_ranges": { "样本量": { "min": 120, "max": 138 } },
  "data_digest": "sha256:...",
  "source": { "document_version_id": "...", "content_hash": "...", "text_hash": "..." },
  "cleaning": { "missing_value_policy": "reject", "filtered_rows": 0 } }
```

不变式（沿用 R2 的诚实性要求）：
- 数据只能来自**已授权文档版本**；越权一律 404，不泄露存在性；
- 非数值单元格整体 422 `CHART_NON_NUMERIC`，不插值、不丢行；
- 行数上限 200（超出截断并置 `truncated=true`），摘要覆盖**全量**行，避免“截断后看起来对”；
- 成果不再落 Artifact，不产生可下载文件。

---

## 3. UI/UX：「诗配画」

### 3.1 设计理念

> **诗为骨，画为气，笺为用。**

- **诗**：八个研究阶段各配一句古诗，作为该阶段的“题跋”，给长时间写作的人一个呼吸点；
- **画**：不再有服务端出图，改为**内联 SVG 水墨小景**（远山、孤舟、灯、竹、雁、卷、印），每条 ≤ 2 KB，随主题换色，不请求任何图片资源；
- **笺**：数据以“笺”的形式呈现——竖排诗题、朱砂小印、版式化表格、手绘感刻度线，替代原先的 PNG 图表。

这一转向同时解决了两个问题：内存（无位图）与气质（学术工具不再像 BI 看板）。

### 3.2 设计 token（新增 `styles/poetry.css`）

| token | 值 | 用途 |
| --- | --- | --- |
| `--poem-paper` | `#F6F2E7` | 宣纸底（浅色）/ `#14110C`（深色） |
| `--poem-ink` | `#1F1B16` | 墨（正文、线） |
| `--poem-ink-soft` | `rgba(31,27,22,.55)` | 淡墨（注释、刻度） |
| `--poem-cinnabar` | `#9E3B2E` | 朱砂（印章、当前步骤、重点） |
| `--poem-jade` | `#5C7A6B` | 石绿（成功、已完成） |
| `--poem-gold` | `#B08A4F` | 藤黄（待处理、警示） |
| 字体 | 标题 `"Noto Serif SC","Songti SC",serif`；诗题 `"Ma Shan Zheng"` 回退宋体；正文保持系统无衬线 | 诗/文分层 |

版式规则：
- 诗笺区高 96 px，左侧竖排诗句（`writing-mode: vertical-rl`），右侧 SVG 小景，右下角朱砂印（阶段序号）；
- 步骤条改为「签」：当前步骤底色为宣纸、边框朱砂，已完成用石绿点；
- 卡片去阴影、去圆角 12 px → 4 px，用 1 px 墨线分隔，留白加大。

### 3.3 八阶段诗画对照

| 步 | 阶段 | 诗句 | 出处 | 画意 |
| --- | --- | --- | --- | --- |
| 1 | 项目 | 问渠那得清如许，为有源头活水来 | 朱熹《观书有感》 | 山泉入渠 |
| 2 | 上传 | 旧书不厌百回读，熟读深思子自知 | 苏轼《送安惇秀才》 | 摊开的书卷 |
| 3 | 确认范围 | 不畏浮云遮望眼，只缘身在最高层 | 王安石《登飞来峰》 | 塔与浮云 |
| 4 | 全文诊断 | 欲穷千里目，更上一层楼 | 王之涣《登鹳雀楼》 | 层楼与远山 |
| 5 | 问题与依据 | 奇文共欣赏，疑义相与析 | 陶渊明《移居》 | 两盏灯对坐 |
| 6 | 选择目标 | 会当凌绝顶，一览众山小 | 杜甫《望岳》 | 主峰与群峰 |
| 7 | 采纳修改 | 如切如磋，如琢如磨 | 《诗经·卫风·淇奥》 | 琢玉之痕 |
| 8 | 导出 | 删繁就简三秋树，领异标新二月花 | 郑板桥 | 疏枝与花 |

### 3.4 图表消失后，界面如何适配

| 原图表能力 | V2 替代 | 交互 |
| --- | --- | --- |
| 14 种图表类型选择器 | **取消选择器**（不再让用户选一种画法） | 数据笺只有“看数”一个动作 |
| PNG 预览 | **版式表格 + 内联 SVG 墨线**（折线/柱线由前端 30 行代码绘制） | 悬停高亮列、点击复制单元格 |
| 下载图片 | **复制 Markdown 表格 / 导出 CSV** | 两个按钮，无二进制 |
| 值域/摘要校验 | 保留，显示为“笺注”（小字、淡墨） | 默认折叠，点“校验”展开 |
| 图表能力不可用提示 | 删除该提示；若无可用表格，显示「此卷无表，可继续诊断」空态 | 空态本身即诗句式提示 |

其它适配：
- 导航、首页出现图表入口的地方改为「数据笺」；技能列表移除 `chart_generation`；
- 能力面板不再出现“图表生成 未开放”，避免用户困惑；
- 导出报告中的图表段落改为 Markdown 表格引用（`export_service` 不再期待 chart artifact）。

### 3.5 可访问性与降级

- SVG 全部 `role="img"` + `<title>`，诗句提供 `aria-label`；
- `prefers-reduced-motion` 下取消诗句淡入；
- 深色主题下宣纸底自动切换为墨底、朱砂提亮，对比度 ≥ 4.5:1；
- 无 JavaScript 时不影响既有功能（数据笺是渐进增强）。

---

## 4. 验收与回滚

| 验收项 | 方法 | 期望 |
| --- | --- | --- |
| 内存 | `python tools/mem_probe.py` | `create_app()` < 150 MB |
| 依赖 | `pip show matplotlib`（部署镜像内） | 不存在 |
| 测试 | `pytest src/backend/tests` | 全绿（图表用例删除/替换为数据笺用例） |
| 接口 | `POST /research/data-notes` 越权/非数值/超行数 | 404 / 422 / 截断+`truncated` |
| UI | 浏览器走完 8 步 | 诗笺随步骤切换、数据笺可读、无图片请求 |
| 回滚 | `git revert` 本系列提交 | 图表能力（需重新装回重依赖） |

**风险**：AT-055 由“通过”转为“主动下线”，需在 `R2_VERIFICATION.md` 与交付说明中标注；若客户坚持要图片，建议在独立渲染服务（不同进程/不同实例）恢复，避免污染主进程内存。

---

## 5. 落地记录（前端）

后端落地后，前端按“诗笺 + 数据笺”完成改造，改动集中在四处：

| 文件 | 变更 |
| --- | --- |
| `src/frontend/src/components/research/PoetryScene.js` | 新建。八阶段诗句表 `STAGE_POEMS`（含出处），八幅内联 SVG 水墨小景（泉、卷、塔、楼、灯、峰、玉、枝），朱砂印与阶段落款；纯 DOM/SVG，无图片请求 |
| `src/frontend/src/components/research/DataNotePanel.js` | 新建，取代 `ChartPanel.js`。表单只填表序号/横轴/纵轴；结果为版式表格 + 墨线 SVG + 笺注（值域/摘要/来源/清洗策略）+ 复制 Markdown/CSV |
| `src/frontend/src/pages/ResearchWorkspace.js` | `s.chart` → `s.note`；`renderChartImpl/handleChart` → `renderNoteImpl/handleNote`；`gate(['chart_generation'])` → `gate(['data_notes'])`；stepper 下方新增诗笺位，随 `currentStep()` 切换；移除 blob/URL.revokeObjectURL 逻辑 |
| `src/frontend/src/services/researchApi.js` | `createChart()`/`fetchArtifactBlob()` → `createDataNote()`（POST `/research/data-notes`，无二进制） |

样式新增 `src/frontend/src/styles/poetry.css`（并在 `src/frontend/index.html` 引入）：暖纸诗笺嵌在暗色工作台里，只保留墨与朱砂两家颜色；窄屏下诗句改横排、隐去小景；`prefers-reduced-motion` 下取消悬停过渡。

数据墨线图的服务端约定（见 `research/data_note_service.py`）：

- 行数默认截断到 200（`truncated=true`），但 `data_digest` 与 `value_ranges` 覆盖**全量**行；
- 非数值单元格整体 422 `NOTE_NON_NUMERIC`，不插值、不丢行；
- 不落 Artifact、不写任务事件，纯只读视图。

验证结果：`npm run build:frontend` 通过（`dist/assets/index-Bu3iY-fB.css` 含 `poem-card`，`ResearchWorkspace-C8eZD52E.js` 命中 `data-notes`），`ruff check src/backend` 全绿，`pytest` 692 passed / 1 skipped，`tools/mem_probe.py` 的 `create_app()` 为 134.4 MB。
