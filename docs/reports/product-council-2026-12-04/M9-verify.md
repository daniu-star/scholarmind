# M9 验收：把「发现来源 → 采纳」接到界面上（P1-30）

> 时间：2026-12-05 凌晨 · 范围：`src/backend/research/{evidence_service,routers/research}.py`、`src/frontend/src/{services/researchApi.js,pages/ResearchWorkspace.js}`
> 前置：M8 已交付 `POST /research/projects/{id}/sources/discover`（P1-28）与价格单一事实源（P1-27），但工作区界面没有来源区——用户拿不到 discover 的结果。

## 一、为什么这条值得单独做

discover 端点上线后，`grep -n "sources" src/frontend/src/pages/ResearchWorkspace.js` 仍是 **0**。也就是说：接口有了、契约有了、测试有了，但**用户能看到的界面上没有任何入口**。这正是 M3 遗留的形态（后端有能力、前端无入口），也是我在 M8 里自己登记 P1-30 的原因——不补这一段，P1-28 的价值等于零。

## 二、改了什么

| # | 文件 | 改动 | 为什么 |
|---|---|---|---|
| 1 | `src/backend/research/evidence_service.py` | 新增 `list_sources(db, actor, project_id)`，`require_project` 后按 `owner_id` + `project_id` 取，`retrieved_at.desc()` 排序，上限 200 | 只靠 `createSource` 无法回显；列表按归属过滤，越权查不到 |
| 2 | `src/backend/routers/research.py` | 新增 `GET /projects/{project_id}/sources`，返回 `{items, count}` | 与 `POST /sources`、`POST /sources/discover` 同族，前端只加一个函数 |
| 3 | `src/frontend/src/services/researchApi.js` | 新增 `discoverSources` / `listSources` / `createSource` | 三个端点各一个函数，参数形状与后端 `extra="forbid"` 对齐 |
| 4 | `src/frontend/src/pages/ResearchWorkspace.js` | 新增「来源与证据」卡片（`#rw-sec-sources`）：检索行 + 检索结果列表 + 已保存列表；`loadSources` / `runDiscover` / `adoptDiscoveredSource` / `renderSources` 四个函数 | 有进有出：检索结果可逐条「存为来源」，已保存列表实时回显 |
| 5 | 同上 | 步骤条 8 → **9** 步，在「上传」与「确认范围」之间插入「来源」；`currentStep()`、`renderNextStep()`、`STEP_TARGETS` 同步 | 现状是上传后直接进「确认范围」，来源无处安放；插在诊断之前，符合「先有依据再诊断」 |
| 6 | 同上 | `POEM_BY_STEP = [0,1,2,2,3,4,5,6,7]` 显式映射诗笺与步骤 | `STAGE_POEMS` 只有 8 首，直接加一步会让每句诗错位一格 |
| 7 | 同上（`injectStyles` 的模板字符串内） | 14 条 `.rw-src-*` 样式，全部用既有 token；标题 `overflow-wrap:anywhere` | 工作是纸本主题，新面板不能另起一套视觉 |

## 三、界面行为（Playwright 实测，1440×900，接口全 mock）

| 检查项 | 结果 |
|---|---|
| 步骤条 | **9** 步，含「来源」，序号 1–9 连续 |
| 卡片存在 | `#rw-sec-sources` = 1 |
| 初始态 | 「输入主题后检索。结果只带元数据与摘要等级，是否采纳由你决定；不采纳不会写入项目。」 |
| 已保存列表 | 头部「项目来源 · 1 条」，1 条标题 + 作者·年份 + 材料粒度 pill |
| 检索 1 条 | 结果列表 1 条，标题 `Platformization and youth sociability`，pill「摘要」「已解析」 |
| 采纳 | 点「存为来源」→ 已保存列表 **1 → 2 条**，toast「已存为项目来源。」 |
| 中文 <14px | **0 处**（面板内逐文本节点扫描） |
| 横向溢出 | `false` |
| 控制台错误 | **0 条** |

> mock 只提供元数据 + 摘要，界面因此显示「摘要」「已解析」，不会出现「全文」——与「有摘要不等于读过全文」的口径一致。

## 四、两个真实 bug（本轮修掉）

1. **按钮点了没反应**：`shared.js` 的 `button(label, { tone, onClick, className })` 只接受对象第二参；我最初写成 `button('检索', () => runDiscover(), 'rw-btn')`，`onClick` 落进 undefined，按钮渲染出来但没绑事件。已改为对象写法。
2. **面板渲染成空壳**：`ResearchWorkspace()` 末尾用 `els = { … }` **整体重赋**（`ResearchWorkspace.js:2653`），把我创建卡片时写的 `els.sourceResults` 覆盖掉了，`renderSources()` 于是在第一行 `if (!els.sourceResults) return;` 静默退出——DOM 有容器、里面永远空。修法：容器加 id，`els` 字面量里补 `sourceResults: page.querySelector('#rw-src-results')`。

第 2 个 bug 值得记一笔：它不报错、不明显，只表现成「面板没内容」，如果只看截图会误判成样式问题。

## 五、与 roadmap 的偏差

1. **没有做「来源详情」抽屉**：列表只有标题/作者/年份/两枚 pill，点标题不打开全文——因为工作区本来就只存元数据，打开也没有正文。
2. **没有加「批量采纳」**：一次一条，避免用户把 20 条检索结果一键灌进项目来源。
3. **`limit` 固定 10**：没做分页/加载更多，先看真实使用频率再决定（后端上限 20）。

## 六、遗留

- P1-29（39 处非空 catch 的归宿）仍未审计。
- 来源与诊断尚未打通：诊断时的引用核对仍走 `evidence_service.resolve_citations`，不读项目来源列表；「来源 → 论断」的强约束要到 M3 剩余项（诊断侧引用）才闭环。
- 移动端未复核这张新卡片（≤430px 下两列会变单列，但没实测）。