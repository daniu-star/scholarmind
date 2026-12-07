# 素材收集师 · 角色定义、页面设计与工程接线（R3-4）

- **task**：task-13（R3-4 新增「素材收集师」Agent）
- **作者**：r3-asset（lead 委派子代理）
- **日期**：2026-12-04
- **范围**：只读调研 + 设计稿。**未修改 `src/`、未修改 `plan.md`**；所有 `src` 行号为 2026-12-04 当前基线
  `C:\Users\13067\Desktop\全能研究Agent`（worktree `.agents/worktrees/dsh-a5d80993-ef55`）。
- **前置事实更正**（会影响执行者改错文件，先写在最前）：
  1. 任务书写的 `src/frontend/src/config/constants.js` **不存在**。Agent 角色定义的真实文件是
     `src/frontend/src/utils/constants.js`（`AgentPage.js:6` 的 `import { AGENT_META } from '../utils/constants.js'`）。
  2. `plan.md:139-160` 定义的 `--cinnabar / --dai / --jade / --gold` **尚未落进代码**：
     `grep --dai src/frontend/src/styles/variables.css` 零命中，现有色板仍是 `--accent-amber` 等（`AgentPage.js:197-203`）。
     所以本设计里的纸本色**依赖 S1-2 变量映射先完成**，不能提前用。
  3. 素材许可结论来自 `docs/reports/uiux-audit-2026-12-04/materials.md`（770 行）与
     `docs/reports/uiux-audit-2026-12-04/round2-materials.md`（314 行）；两处都确认 **Pexels 全站 403 反爬**（`materials.md:722`），
     **Unsplash 在本仓库零命中、未核实**（全目录 grep 无结果）。凡未经仓库实测的许可，一律按 §5 降为 `usable:false`。

---

## 1 角色定义

### 1.1 定位：第 9 条路由，不是第 9 个"研究角色"

现状是 8 个 Agent 共用同一个外壳：`src/frontend/src/app/router.js:47-54` 把 `researcher / reviewer / architect /
synthesizer / polisher / agent / custom-agent / external-reviewer` 八条路由全部指向 `pages/AgentPage.js`，
由 `AgentPage({ agentId })`（`AgentPage.js:205`）取 `agentMeta[agentId] || defaultMeta`（`:206`）换皮。
所以"新增一个 Agent"在现有结构里 = **加 1 条路由 + 加 1 条 `AGENT_META` 记录**，页面组件零改动即可跑起来。

但素材收集师**不参与四章流转**（立题 → 取证 → 写作 → 外审，`plan.md` 术语表 v2）。它是一个**旁路工具 Agent**：
服务"取证"与"写作"两个阶段，但不产出学术判断，也不进 `ReadinessPage` 的角色清单。

| 关系 | 说明 |
| --- | --- |
| `researcher` 研究员 | 产出"待证事实"与选题；素材收集师为它的**证据卡**找可商用配图（海报版面、纸纹、示意元素） |
| `architect` 架构师 | 产出结构图 / 章节骨架；素材收集师负责**用真实素材替换占位灰块**，不做图 |
| `reviewer` / `polisher` | 无交集。二者面向文字，素材收集师面向二进制资产 |
| `synthesizer` 综述员 | 间接：综述里的"研究脉络图"可由素材收集师给元素，但图仍由综述员出 |
| `external_reviewer` 外审专家 | 无交集，外审不引用素材 |
| `custom` 自定义 Agent | 自定义 Agent 可调用 `assetApi`，素材收集师是它的上游工具 |

**硬结论（设计决策 1）**：素材收集师**只注册进 `AGENT_META`，绝不进 `AGENTS`**。
理由可验证：`AGENTS`（`utils/constants.js:5-12`，6 条）的唯一消费方是 `ReadinessPage.js:4` +
`ReadinessPage.js:77` 的 `Object.values(AGENTS).forEach(...)` 角色卡渲染；把它塞进 `AGENTS`，
准备度页会多出第 7 张角色卡，破坏"6 角色 → 准备度 → 会话"的叙事，也会让 `AT-047` 的角色断言失配。

### 1.2 在 `utils/constants.js` 里怎么注册（给字段）

```js
// src/frontend/src/utils/constants.js —— 追加到 AGENT_META（:14-92），不进 AGENTS（:5-12）
asset_collector: {
  name: '素材收集师',
  color: 'dai',                    // 注意：AGENT_COLORS 目前只有 amber/blue/teal/purple/green
  role: '按课题与风格收集可商用素材',
  placeholder: '贴一段章节文字，或给 3 个风格词',
  suggestions: [
    { icon: 'iconSearch',       title: '找纸纹',   desc: '冷调 · 宽 ≥1200 · CC0' },
    { icon: 'iconContactSheet', title: '找海报',   desc: '竖版 · 留白多 · 可商用' },
    { icon: 'iconPalette',      title: '配元素',   desc: '朱砂赭金青灰 · 透明底' },
  ],
},
```

配套的 4 处必须同步改，否则这条记录是死的（每一处都有现成锚点）：

| # | 文件:行 | 改法 | 不改的后果 |
| --- | --- | --- | --- |
| 1 | `AgentPage.js:197-203` | `AGENT_COLORS` 增加 `dai: 'var(--dai)'`（S1 后）或 S1 前临时 `dai: 'var(--accent-teal)'` | `meta.color='dai'` → `AGENT_COLORS['dai']` 为 `undefined`（`:207` 有 `|| AGENT_COLORS.amber` 兜底，但会静默变色） |
| 2 | `app/router.js:39-62` / `:64-87` | `pageLoaders['asset-collector'] = () => import('../pages/AgentPage.js')`；`routes['asset-collector'] = { title: '素材收集', props: { agentId: 'asset_collector' } }` | 路由不存在，`navigateTo('asset-collector')` 静默失败 |
| 3 | `src/backend/services/agent_service.py` | `VALID_AGENTS` 追加 `'asset_collector'` + 一份系统提示词 | `routers/agent.py:71`（流式）与 `:135`（同步）直接 `raise AgentNotFoundError` —— 会话发不出第一句话 |
| 4 | `utils/icons.js` | 新增 `iconContactSheet` / `iconPalette`（照 `iconSearch`（`:30`）同一个 `svg()` 模板） | 现 72 个图标里没有任何"图片/样片/调色"语义，suggestions 的 icon 会渲染为空 |

路由命名沿用现网不一致的约定：**路由 id 用连字符（`asset-collector`）、`agentId` 用下划线（`asset_collector`）**，
与 `'external-reviewer'` → `agentId:'external_reviewer'`（`router.js:79`）完全同构，不要"顺手统一"成一种。

### 1.3 输入（4 类，全部可选，但至少给 1 类）

| 字段 | 类型 | 约束 | 来源 |
| --- | --- | --- | --- |
| `keywords` | `string[]` | ≤6 个，单个 ≤12 字；后端只取前 6 个名词短语 | 会话输入框 / 课题名 |
| `chapterText` | `string` | ≤2000 字（超出只送前 2000）；**只用于抽词，不回传、不入库、不落日志** | 写作工作台选中段落 / 研究域章节 |
| `styleWords` | `string[]` | ≤4 个，**闭集**（见下），不是自由文本 | 面板风格条 |
| `size` | `{ kind, minW, ratio }` | `kind ∈ {hero, inline, thumb}`；`hero: minW 1200 / 16:9`、`inline: minW 800 / 3:2`、`thumb: minW 400 / 1:1` | 面板尺寸切换 |

`styleWords` 闭集（8 个，理由：必须是可翻译成检索词的形容词，开放输入会立刻退化成"帮我找好看的图"）：
`纸本 / 冷调 / 暖调 / 高对比 / 低饱和 / 留白多 / 手作 / 极简`。
每个词在 `assetApi.searchAssets` 里映射为（query 后缀, 许可过滤偏好, 排序权重），映射表放前端常量，后端不猜语义。

### 1.4 输出：素材集条目 schema（9 字段，前后端同一形状）

```js
/** @typedef {Object} AssetEntry */
{
  url:          'https://upload.wikimedia.org/wikipedia/commons/9/90/Korean_paper-Hanji-02.jpg', // 原始来源（仅溯源用，永不直接渲染）
  sourceDomain: 'upload.wikimedia.org',   // 裸域名，卡面显示，≤24 字符截断；后端按此做许可与黑名单核验
  license:      'PD',                     // 闭集，见 §5：PD | CC0 | OFL-1.1 | CC-BY-4.0 | CC-BY-SA-4.0 | Mixkit-Free | Coverr | NASA-PD | OWN
  attribution:  'Korean paper, Hanji-02 · Wikimedia Commons · PD · 2026-12-04', // 强制非空（CC0 也存），缺则整条 reject
  w:            1600,                     // 像素宽（整数，读不到则为 0 → 卡片显示"尺寸未知"）
  h:            1200,
  bytes:        102773,                   // 原始体积（入库前）；>262144 直接 reject
  type:         'texture',                // poster | photo | texture | element | video | font
  usable:       true,                     // true 可上线 / false 只能内部占位 / 'unknown' 待核
  // 可选扩展（不进卡面，进抽屉）：id, sha256, addedAt, storedPath, licenseTextUrl
}
```

`usable` 是**三态而非布尔**，因为"未核实的许可"和"确定不可商用"是两种完全不同的处置（前者要人工复核，后者直接丢弃）。
`type` 决定卡面宽高比（`poster 2:3`、`photo/texture/video 3:2`、`element 1:1`），不用统一比例裁切——海报截图裁成 3:2 会丢失版面信息。

---

## 2 页面设计

### 2.1 落在哪：`AgentPage` 右栏第 4 个 tab，不改三栏结构

外壳事实（`AgentPage.js:208-215` + `styles/pages.css:270-275`）：

```
.agent-workspace { display:grid;
  grid-template-columns: minmax(216px,248px) minmax(0,1fr) minmax(280px,320px); }
```

- 左：`.agent-project-panel`（`aria-label="项目导航"`，`:210`），现有 4 项（对话 / 文献与文件 / 任务 / 论文版本，`:229-252`）
- 中：`.agent-conversation`（`:214`）
- 右：`.agent-insight-panel`（`aria-label="研究任务与资料"`，`:215`），现有 3 tab（任务 / 资料 / 协作，`:275-289`），对应 3 个
  `section.insight-tab-panel[data-panel]`（`:260-262`）

素材面板**就是右栏第 4 个 tab**：

| 改动 | 位置 | 内容 |
| --- | --- | --- |
| tab 数 3→4 | `AgentPage.js:275-289` | 追加 `{ id: 'assets', label: '素材' }` |
| panel 数 3→4 | `AgentPage.js:260-262` | 追加 `<section class="insight-tab-panel" data-panel="assets">` |
| 左栏 4→5 项 | `AgentPage.js:229-252` | 追加"素材"，onClick：`insightPanel.classList.add('mobile-panel-open')` + `activateInsightTab('assets')`（与"文献与文件"完全同构，`activateInsightTab` 在 `:264`、移动端类在 `pages.css:870-893`） |
| 右栏加宽 | `pages.css:270-275` | 仅当 assets tab 激活：`minmax(280px,320px)` → `minmax(320px,380px)`，用 `data-panel="assets"` 属性选择器切换，不加第二套栅格 |

第 4 个 tab 与第 3 个 tab 的关系：**tab 4 独占右栏，不与"任务"并列**——`plan.md §3.8` 规定"每类只一个形态"，
两个同为"卡+缩略图"的面板并排会互相抢视觉焦点。

### 2.2 网格 vs 单列：选网格，两级（缩略网格 → 单张校对页）

**决策（设计决策 2）：面板内是网格，检视态是单列。**

网格的四条量化理由：

1. **右栏宽度硬约束**：右栏 280–320px，扣 `padding: 20px 14px`（`pages.css:277-289` 同族）后内容宽 252–292px。
   单列一张卡就得占满 292px，9 张卡 × 292×0.75 ≈ 1971px ≈ **2 屏滚动**；2 列每格 118–136px，一屏可见 **6–8 张**。
2. **任务本质是比较选优**：用户动作是"3 选 1 采纳"，同质对象必须同屏可比（`plan.md §3.8` 卡片单形态 + §3.6 12 栏）。
3. **纸本隐喻**：印相样片册（contact sheet）本身就是网格，这是纸本语言的原生形态；单列大卡更像电商详情页，
   与 `plan.md §3.4`"禁 28px 圆角大卡"和 §3.6"纸是对象"都不合。
4. **动效合规**：网格逐张出现需 stagger，而 `plan.md §3.7` 明确"一次 260ms、不 stagger"；网格必须整组入场（6 张一起淡入），
   单列反而被迫逐条入场，违反动效契约。

单列**只用于检视**：点卡 → 浮层纸页（复用 `plan.md §3.3` 唯一允许 `backdrop-filter blur(2px)` 的遮罩 `rgba(61,45,24,.42)`），
页内是 640 版心单张大图 + 右 200px 边注元数据（`plan.md §3.6` 校样三区：132/640/48/200），
底部唯一主 CTA「采纳」+ 次「看来源」。这就是"网格浏览、单列校对"的两级结构。

网格规格（全部取自 `plan.md §3` 已冻结值）：

| 项 | 值 | 依据 |
| --- | --- | --- |
| 列数 | 1 列（窗口 ≤560px 单列）/ 2 列（右栏 380 常态）/ 4 列（素材全屏抽屉） | 292px 下 2 列 = 136px/格 |
| gap | 24px | `§3.6` 垂直节奏只用 24/48/96/160 |
| 卡片 | `paper-3` 底 + 6px 圆角 + 1px `--rule` + `--shadow-paper` | `§3.8` 卡片契约 |
| hover | 只换纸面 `#FFFCF6` + 描边 `--rule-strong` | `§3.7` 删 118 处 hover 位移 |
| 入场 | 整组 260ms `cubic-bezier(.22,.61,.36,1)` opacity + 4px y，**一次** | `§3.7` |
| 缩略图比例 | 由 `type` 决定，`object-fit: cover` | 见 §1.4 |
| 图片占位 | `paper-2` 底 + 1.2s 明度呼吸，接现成 `base.css:242-255` 的 `.skeleton*` | `§3.8` 载入契约（该套样式目前 0 使用，正好接管） |

### 2.3 素材卡 9 个字段的呈现位置

卡片分三区（缩略图 / 元数据行 / 动作行），9 字段全部落在这三区或"不进卡面"的第四类：

| # | 字段 | 位置 | 呈现 | 缺省/异常 |
| --- | --- | --- | --- | --- |
| 1 | `url` | 不进卡面文字 | 只作为 `img` 的 `src`？**否**——`url` 只进抽屉"看来源"外链；卡面 `img.src` 用后端 `storedPath`（见 §4） | 无 storedPath → 卡面失败态 |
| 2 | `sourceDomain` | 元数据行首 | 裸域名 14px `ink-1`，超 24 字符截断 + `title` 全称 | 空 → 显示"来源未知" |
| 3 | `license` | 元数据行 | 短码 14px `ink-1`：`PD` / `CC0` / `CC-BY` / `Mixkit`；**文本不嵌徽章**（`§3.4` 胶囊仅状态标签） | 未知 → 卡左上 2px `cinnabar` 竖线 + 元数据行"许可未核" |
| 4 | `attribution` | **不进卡面**（普遍 30–60 字节，塞进 136px 卡会折 3 行） | 采纳后写入文档图注 + 抽屉"出处"区 | 空 → **整条不进列表**（§5 硬红线） |
| 5 | `w`/`h` | 缩略图左下角 12px 拉丁 caption | `1280×720` | 0 → "尺寸未知" |
| 6 | `bytes` | 同上，紧接 `· 210KB` | `≤250KB` 时 `ink-2`；超限时 `ink-0` + 前缀"偏大" | 0 → 不显示 |
| 7 | `type` | 缩略图左上，1px 细框旁 14px 中文：图片 / 视频 / 纹理 / 元素 / 海报 / 字体 | 决定卡片比例 | unknown → "素材" |
| 8 | `usable` | 卡右上状态位 + 卡整体 | `true` 无标记（不打扰）；`'unknown'` → "待核"标签（`--rule` 底 + `ink-1`，**不用 jade/cinnabar 染色**，因为这是合规结论不是系统状态）；`false` → 整卡 60% 不透明 + 灰度 + 采纳按钮禁用 | — |
| 9 | 动作区 | 卡底行 | `采纳`（主 CTA：4px 实底，高 48）+ `看大图`（次：1px `--rule-strong` 描边）；卡底右端状态标签用 2px 竖线 + 14px 字（`§3.8`） | `usable:false` 时"采纳"竖线转 `cinnabar`，文案改"仅占位" |

尺寸数字用 12px 拉丁是**唯一合法的 12px 用法**（`plan.md §3.2`：12px 仅拉丁数字与单位），中文一律 ≥14px。

### 2.4 一键采纳 / 插入文档的落点（三处，全部复用现有锚点，不新增写路径）

| 动作 | 落点 | 复用/新增 | 具体行为 |
| --- | --- | --- | --- |
| 采纳进素材集 | 会话状态 | 新增 `state.projectAssets`（`app/store.js` 自动持久化，:66 已带防抖） | `assetApi.adoptAsset(projectId, assetId)`；成功后左栏"素材"角标 `+1`（角标模式照抄 `AgentPage.js:230-252`）；撤销条复用 `showUndoBar`（`:706`） |
| 插入写作文档 | `WritingWorkspace.js:61` `.ws-toolbar` | 新增「素材」按钮到 `:94` 的 `actionsGroup` | `editor`（`:106` textarea）用 `editor.setRangeText(md, selStart, selEnd, 'end')` 在光标处插入；随后复用 `switchMode('preview')`（`:236`）刷新预览 |
| 插入研究域章节 | `researchApi.applyProposal`（`researchApi.js:358`，签名 `applyProposal(proposalId, payload = {})`） | **不新增** | 生成一条提案 `{ kind: 'insert_asset', anchorBlockId, assetId }`，走现有"提案—采纳"闸门，与章节增删同一条写路径 |

插入的 Markdown 片段（**不许热链外站**，见 §5 红线 6）：

```md
![冷调纸纹 · PD · upload.wikimedia.org](/static/assets/proj_42/asset_102.webp)

*Korean paper, Hanji-02 · Wikimedia Commons · PD · 2026-12-04*
```

图注行承载 `attribution`，`plan.md §3.5`"同一事实只出现 1 次"因此同时满足（卡面不重复印 attribution）。

### 2.5 空态（三段，各一行 ≤12 字 + 1 动作，`§3.8`）

| 阶段 | 文案 | 唯一动作 |
| --- | --- | --- |
| 未开始 | `还没有素材` | `找一组` |
| 搜完 0 条（真实返回空） | `这次没找到可用素材` | `放宽风格`（清空 styleWords） |
| 全部被过滤（候选 >0 但 usable 全 false） | `3 张待核，不能上线` | `看原因`（打开抽屉列拒因码） |

第二段与第三段必须分开：用户看到的"0 条"和"有图但被合规拦下"是完全不同的下一步（放宽风格 vs 人工复核）。

### 2.6 失败态（事实 + 动作，≤20 字，禁状态码/URL/工程词，`§3.8`）

| 失败 | 文案 |
| --- | --- |
| 抓取超时 | `抓取超时，重试一次` |
| 来源不允许商用 | `来源不可商用，已丢弃` |
| 体积超限 | `文件偏大，换一张` |
| 下载 403/405 | `来源拒绝访问，换一域` |
| 后端不可用 | `服务未连上，稍后重试`（**禁用现有 `AgentPage.js:884` 的 uvicorn 命令行文案**，那行本身在 §4.5 删除清单里） |

### 2.7 加载态（三处，**禁止假数据**）

1. **搜索中**：进度用"可数读数"而非转圈（`§3.8` 进度 = 可数读数 + 2px 刻点）：`已查 3/5 个源` + 5 个 2px 刻点。
   数字必须来自真实 SSE 事件 `source_done`（§3），**不许伪造百分比或预估剩余时间**。
2. **缩略图位**：`paper-2` 底 1.2s 明度呼吸（`base.css:242-255` 的 `.skeleton*`），每格固定 3:2，不跳高。
3. **下载/入库**：只在卡面状态位换一个 2 字词 `入库中`，无进度、无 spinner。
   入库失败则该卡原地变失败态，整组不阻塞。

**明确禁止**：进入面板时先塞 6 张示例图。理由有二：① 会让用户误以为"已有素材"（`§3.5` 同一事实只出现 1 次；
现有 `ResearchWorkspace.js:2182` 那句"不会伪造示例数据"正是为此写的）；② 会让 `AT-057` 无法断言
"每条卡片的 `data-asset-domain` 必须来自真实候选返回"。

---

## 3 流程与状态机

### 3.1 六步状态机

```
idle ──输入──▶ searching ──候选──▶ filtering ──通过──▶ gallery(可采纳)
                   │                  │
                   │ 0 条             │ 全被拒
                   ▼                  ▼
              empty(空态)        rejected(拒因抽屉)
gallery ──采纳──▶ downloading ──▶ storing ──▶ inserted ──▶ archived
                        │            │            │
                        └── 失败 ─────┴─▶ failed(卡片态失败，可单体重试)
```

### 3.2 每步的等待上限 / 取消 / 重试

| 步 | 触发 | 状态词（2 字） | 等待上限 | 取消语义 | 失败重试 |
| --- | --- | --- | --- | --- | --- |
| searching | 面板提交 | `检索中` | **25s 硬超时**（前端 `AbortController` + 后端 `asyncio.wait_for` 每源 8s，5 源并发） | 关 tab/切 tab 即 abort，已回候选保留 | 自动 1 次（退避 800ms）；第 2 次改人工「重试」 |
| filtering | 本地同步 | — | **<50ms**，无上限（纯内存：许可闭集 + 尺寸 + 体积 + 去重） | 不可取消 | 无失败可能；被拒项必须记 `reasonCode` 供"看原因" |
| downloading | 点「采纳」 | `入库中` | **6s/件**（不阻塞其余；并发 2） | 单件取消 = 该件失败，其余继续 | 403/405 重试 1 次且**换域**；超时 1 次；两次后放弃 |
| storing | 下载完成 | `校验中` | **2s** | 不可取消（幂等，可重复调用） | sha256 重复 → 返回既有 id（不报错、不重复计费） |
| inserted | 入库成功 | `已插入` | **300ms**（写 Markdown/提案） | 撤销条 8s（沿用 `showUndoBar` `:706` 现有行为） | 写失败回滚素材集 + 撤销条 |
| archived | 采纳后 24h 未被引用 | `已归档` | — | 幂等 | 由清理任务处理，前端只读 |

### 3.3 幂等与预算

- 每次「采纳」带 `idempotencyKey`（前端 `newIdempotencyKey()`，`researchApi.js:76` 已有同实现；`assetApi` 内联一份，
  不跨文件依赖），重放安全。
- 整条链**重试预算 3 次**（搜索 1 + 下载 1 + 存储 1），超预算面板整组转失败态并提供唯一动作「重新收集」。
- 单次搜索候选上限 **12**，同域 QPS ≤1（§5），避免把合规红线做成"技术上拦不住"。

---

## 4 工程接口

### 4.1 新增 `src/frontend/src/services/assetApi.js`

风格严格照 `services/researchApi.js`（**命名导出**，`const RESEARCH = '/api/v1/research'` 在 `:9`）与
`services/api.js`（`export const api = { get, post, put, patch, delete, putBinary }`，`:270-277`；`ApiError`/`NetworkError` 在 `:31`/`:40`）。

```js
const ASSETS = '/api/v1/assets';

/** 搜索（SSE 流式，形状照 agentApi.streamChat: fetch + ReadableStream + signal） */
export function searchAssets(payload, handlers, signal)
// payload: { keywords?, chapterText?, styleWords?, size?, limit?, cursor? }
// handlers: { onSources(list), onCandidate(entry), onSkipped({domain,reasonCode}), onDone(summary), onError(err) }
// 返回 Promise<void>；abort 时抛 DOMException 'AbortError'（与 agentApi 同语义）

/** 种子包清单（只读，内部部署用；前端"找一组"首屏用） */
export function listSeedAssets({ type, limit } = {})

/** 采纳：下载 + 入库 + 挂到课题 */
export function adoptAsset(projectId, assetId, { insertTo, idempotencyKey } = {})
// insertTo: { kind: 'document'|'chapter', documentId?, anchorBlockId? }
// → { asset_id, project_asset_id, storedPath, bytes_after, attribution, license }

/** 撤销采纳 */
export function releaseAsset(projectId, projectAssetId)

/** 课题素材集（分页，形状照 listProjects:103） */
export function listProjectAssets(projectId, { cursor, limit = 12 } = {})

/** 单条详情（含 licenseTextUrl / sha256 / 拒因） */
export function getAsset(assetId)

/** 本地取图路径（纯字符串拼接，不发请求；前端唯一合法的图片 src 来源） */
export function resolveAssetFileUrl(assetId)
// → `/static/assets/{proj}/{asset_id}.webp`；返回 null 表示未入库（此时只能显示占位态）

/** 生成插入片段（纯函数，不发请求；两处落点共用） */
export function buildMarkdownSnippet(asset, { captionStyle = 'attribution' } = {})

/** 已归档清理（后台任务触发，前端只在"设置"里显示一次） */
export function purgeProjectAssets(projectId, { olderThanDays = 24 } = {})
```

边界：`buildMarkdownSnippet` 是**纯函数**（不请求），因此"插入写作工作台"不需要新端点；
"插入研究域章节"复用 `researchApi.applyProposal`，`assetApi` 只产出提案体。

**任务书要求的 5 个能力 → 函数映射**（"下载"刻意不暴露为前端函数，见下）：

| 能力 | 函数 | 说明 |
| --- | --- | --- |
| 搜索 | `searchAssets(payload, handlers, signal)` | SSE，唯一对外抓取的入口 |
| 详情 | `getAsset(assetId)` | 含 `licenseTextUrl` / `sha256` / 拒因 |
| 下载 | **`resolveAssetFileUrl(assetId)`** → `'/static/assets/{proj}/{id}.{ext}'` | 二进制下载由后端在 `adopt` 内完成（服务端抓取 + 重编码 + 写盘）。**前端永不直连外站**：跨域、CORS、许可追溯都会断，且违反 §5 红线 6 |
| 登记 | `adoptAsset(...)` / `listProjectAssets(projectId)` | 登记 = 落素材集（采纳即登记） |
| 删除 | `releaseAsset(projectId, projectAssetId)` / `purgeProjectAssets(projectId)` | 前者撤销采纳，后者清 24h 未引用项；均不删 `static` 文件（由清理任务做） |

### 4.2 后端 3 个端点契约

新建 `src/backend/routers/asset.py`：`router = APIRouter(prefix="/assets", tags=["assets"])`，
在 `src/backend/app.py:266-287` 同级 `app.include_router(asset.router, prefix="/api/v1")`。
文件本体**不走端点**，走 `app.mount('/static/assets', StaticFiles(...))`——省一个端点，也让"不许热链外站"在架构上成立。

| # | method / path | req 字段 | res 字段 | 语义 |
| --- | --- | --- | --- | --- |
| 1 | `POST /api/v1/assets/search` | `keywords: string[]`(≤6) · `chapterText?: string`(≤2000) · `styleWords: string[]`(≤4, 闭集) · `size: {kind,minW,ratio}` · `limit: int`(≤12) · `cursor?: string` | **SSE**：`event: sources` `{sources:[{domain,ok,elapsed_ms,count}]}` · `event: candidate` `{entry: AssetEntry}` · `event: skipped` `{domain, reasonCode}` · `event: done` `{candidates, skipped, sources, elapsed_ms}` | 同步搜 ≤25s；单源 8s 超时；不做下载 |
| 2 | `POST /api/v1/assets/{asset_id}/adopt` | `project_id: int` · `insert_to?: {kind, document_id?, anchor_block_id?}` · `idempotency_key: string` | `{asset_id, project_asset_id, stored_path, bytes, bytes_after, attribution, license, deduped: bool}` | 下载→sha256→落 `/static/assets/{proj}/{id}.{ext}`→写素材集→可选生成提案；超 250KB 或超 2MB 总量返 422 + `reasonCode` |
| 3 | `GET /api/v1/assets/{asset_id}` | path `asset_id` | `{entry: AssetEntry, stored_path, sha256, license_text_url, rejected_reason?, adopted_by:[project_id]}` | 详情/溯源；`license_text_url` 必填（§5 红线 2） |

统一错误体（照现有 `ApiError` 消费方式，`api.js:31`）：`{detail: {code, message_zh, retryable}}`，
`code ∈ {E_LICENSE, E_PAID, E_SIZE, E_QUOTA, E_DEDUP, E_TIMEOUT, E_NSFW, E_AGENT}`；
`message_zh` 直接就是 §2.6 那几句人话，前端不再二次翻译（避免"工程词"漏进 UI）。

---

## 5 版权合规红线（写成可 lint 的 8 条 + 拒因码）

1. **许可白名单闭集**：只接受 `PD | CC0 | OFL-1.1 | CC-BY-4.0 | CC-BY-SA-4.0 | Mixkit-Free | Coverr | NASA-PD | OWN`。
   闭集之外（含 Unsplash / Pexels / "免费下载"标注 / 页面无许可声明）一律 `usable:'unknown'` 或直接丢弃。
   **只允许 PD / CC0 / OFL / 明确可商用**；"没写许可"等于"不可商用"。

   `OFL-1.1` 单列一条规则（它只适用于**字体文件**，不适用于图片/视频）：本项目 6 款字体全部 OFL
   （`plan.md §3.9`），义务是①保留版权与许可声明（随字体文件同目录放 `OFL.txt`，不得只留 `@font-face`）②
   若改字形（子集化）**衍生作品须同协议发布**③**不得单独售卖字体文件**。
   因此字体走"素材集"时 `type:'font'`、`license:'OFL-1.1'`，且 `attribution` 必须指向原始仓库地址。
2. **attribution 强制非空**：即使 CC0 也存 `{author, sourceUrl, retrievedAt, licenseTextUrl}`。
   CC-BY 缺 author → `E_LICENSE` reject。`licenseTextUrl` 必须可回访（Mixkit 许可页正文抓不到时以既往
   Free License 记录 + 人工复核时间戳，见 §6）。
3. **禁抓付费图库**：域名黑名单硬校验（`adobe.com / shutterstock.com / gettyimages / istockphoto / vcg.com /
   视觉中国 / 千图 / veer / depositphotos`）——命中即 `E_PAID` 丢弃，不进候选列表（避免"技术上能抓"变成合规漏洞）。
4. **禁再分发**：素材只进产品 UI，**不得**导出为用户可独立下载的文件。导出 DOCX/PDF 只嵌 1 张引用图 + 图注；
   Mixkit 明令"不得再分发素材本身"→ **视频永不打包进导出物**、永不进"素材下载"包。
5. **预算硬限**：单文件 **≤250KB**（262,144 B，`E_SIZE`）→ 前端卡面显示"偏大"且禁采纳；
   单课题总量 **≤2MB**（软限：超限时 `E_QUOTA` 并给唯一动作「清空旧素材」）；
   视频 ≤210KB 且全站 ≤1 条（`plan.md §3.9` 素材总预算 ≤400KB）。
6. **不许热链外站**：入库后所有 UI 只从 `/static/assets/...` 取图；`url` 仅作溯源外链。
   理由：上游封禁/删除会导致历史文档图裂，且合规追溯链断裂（`sourceDomain` 失去意义）。
7. **限速与规模**：同域 QPS ≤1，单次候选 ≤12，不做整页爬取、不做"批量收集全站"。
8. **拒因码全量留痕**：`E_LICENSE / E_PAID / E_SIZE / E_QUOTA / E_DEDUP / E_TIMEOUT / E_NSFW`，
   用于空态第三段"看原因"（§2.5）与 `AT-057` 断言"不合规零展示"。

阈值一句话：**250KB / 2MB / 12 条 / QPS 1 / 1 条视频 / 3 次重试**。全部是硬常量，不许做成"设置项"。

---

## 6 种子源清单（明确标 可上线 / 只能内部占位 / 禁止）

体积数据来自 `round2-materials.md:128-155`、`materials.md:89-92`，均为仓库内实测文件。

| 源 | 资产 | 许可 | 实测体积 | 处置 | 标注 |
| --- | --- | --- | --- | --- | --- |
| Mixkit `#47285` 光尘 | `assets.mixkit.co/videos/47285/47285-720.mp4`（1280×720, 25fps, 10.36s） | Mixkit Stock Video Free License（免商用、免署名、**不得再分发素材本身**） | 720p **3,570,542 B**（3.41MB）/ 360p 0.68MB | ffmpeg `-crf 33 -vf scale=960:-2,fps=20` → **210KB**，仅 landing hero，全站仅此 1 条 | **可上线**（有条件：仅 hero / 仅深色 / reduced-motion 与移动端不加载 / 永不进导出物）。许可页首次 200 后续 000 限流，上线前人工复核一次 |
| Mixkit `#26657` 胶片颗粒 | `26657-720.mp4` | 同上 | 720p **3.99MB** / 360p 0.87MB | **不采**：与 96×96 1-bit 噪点（1,036 B）功能重复且超预算 19 倍 | **禁止上线**；只能内部占位（临时拼视觉稿），且不进种子包 |
| Wikimedia `File:Korean paper-Hanji-02.jpg` | `upload.wikimedia.org/wikipedia/commons/9/90/Korean_paper-Hanji-02.jpg`（1600×1200） | **Public domain** | **102,773 B** | 位移平铺后 1024 带 alpha WEBP = **82,976 B** | **可上线**（真纤维首选；`plan.md:181` 已按 82,976B 记账） |
| Wikimedia `Scanned_image_with_paper_texture.jpg`（纸纹扫描件） | `.../commons/d/d7/...jpg`（1360×532） | **PD** | **109 KB** | 只做局部纸片/引用块底（宽高比 2.55，严禁满铺） | **可上线** |
| Wikimedia `File:Korean paper-Hanji-05.jpg` | 同上族 | **PD** | **162,264 B** | 备用纤维（seam 41.5/42.4 需位移校正） | **可上线**（备用） |
| Wikimedia 印章 SVG（清/乾隆/回纹） | `Seal of Qing dynasty.svg` 500×500、`Chenhan Seal of the Qianlong Emperor.svg` | **PD** | 29,438 B / 23,381 B | 只作**形制参考**，最终印章由自绘 SVG（≈1.8KB）落地 | **只能内部占位**（形状参考），SVG 原文件**不进包** |
| Wikimedia `Peking University seal.svg` | 35,658 B | PD，但**校徽属商标** | — | 一票否决 | **禁止** |
| ambientCG `Paper006` | — | **CC0** | 1,214.9 KB 原图 → webp@512 **4.0 KB**（seam 4.1/3.8） | 平铺底首选，省 3 个数量级 | **可上线** |
| ambientCG `Paper003` | — | **CC0** | 113.7 KB → webp@1024 **4.3 KB** | 冷白工业纸，须 CSS 染色 | **可上线**（需染色） |
| Coverr | `coverr.co` 实拍视频页 200 / license 200 | Coverr License（免费商用、免署名） | 页面 JS 渲染，**拿不到稳定直链** | 只能人工下载后自托管；**禁硬编码 CDN id** | **可上线但需人工自托管**（不提供直链，故不进自动搜索源） |
| Pexels | `pexels.com` 搜索页与许可页 **403**（Cloudflare） | Pexels License（免费商用、免署名），条文未在仓库实测 | — | **不作为主源、零硬编码直链** | **只能内部占位**（人工另存并手记来源） |
| Unsplash | 仓库全目录 grep **零命中**，许可未核实 | Unsplash License 允许免费商用，但禁止"出售未修改副本 / 用于竞争性图库 / 暗示背书" | — | 不进种子包、不进自动搜索源 | **只能内部占位**（待人工/法务确认，默认按 `usable:'unknown'`） |
| NASA | `images-api.nasa.gov/search` 200 | 一般公共领域，**不得暗示 NASA 背书** | 视频 ~small 24MB | 只用静帧并压缩 | **可上线**（须标非背书）；视频**禁止** |

**许可差异一句话版**：
`PD / CC0` = 可商用、可改、无署名义务（仍存 attribution，便于回溯）；
`CC-BY / BY-SA` = 可商用、可改、**必须署名**，SA 还要求衍生同协议（本项目不衍生，故只用于原样引用）；
`Mixkit / Coverr / Pexels` = 免商用免署名，但**素材本身不得再分发**（→ 不打包、不进导出、不做下载包）；
`Unsplash` = 可商用，但**不得出售未改副本 / 不得做竞争性图库 / 不得暗示背书**，且本仓库未核 → 仅占位。

种子包目录与字节账（对齐 `plan.md §3.9` 素材总预算 **≤400KB**）：

```
src/frontend/public/static/assets/seed/
  hanji-02-texture.webp   82,976 B   ← 唯一真纤维（可上线）
  paper006.webp            4,096 B   ← 平铺底（可上线）
  grain-1bit.png           1,036 B   ← 噪点（可上线）
  dust-47285-960.mp4     210,000 B   ← 全站唯一视频（可上线）
  合计                   298,108 B ≈ 291KB  ≤ 400KB ✓
```

种子包 = 8 条可上线项里的 4 类代表 + 0 条占位项。**占位项永不入包**，只在面板里以 `usable:false` 的灰卡出现。

字体另计（不进 400KB 素材预算，走 `plan.md §3.9` 的字体预算：全量 2.0–2.8MB / 首屏 8–20 片 200–450KB）：
6 款全 OFL 属"**可上线**"，`type:'font'`、`license:'OFL-1.1'`，同目录必须放 `OFL.txt`；
但**禁止**把字体作为"素材"让用户下载，也禁止单独售卖（§5 红线 1 的 OFL 条 + 红线 4 禁再分发）。

---

## 7 与 `plan.md` 的接线

### 7.1 进 §4 页面账本（新编号必须是 **§4.11**）

`plan.md::357-366` 已经是"4.10 全局组件账本"，所以新增页/新组件只能编 §4.11。建议正文：

> **4.11 素材面板与素材收集师（AgentPage 右栏 + WritingWorkspace 工具条）**
> 保留：`AgentPage.js:208-215` 三栏结构、`:258` insight-tabs、`:275-289` 三 tab、`:291` 任务卡、
> `:541` 拖拽上传、`:706` 撤销条；`WritingWorkspace.js:61/94` 工具条、`:106` 编辑器、`:128` 预览。
> 改造：insight tab 3→4（`AgentPage.js:275-289`）、左栏 4→5 项（`:229-252`）、
> `.agent-workspace` 右列 `minmax(280px,320px)` → `minmax(320px,380px)`（仅 assets tab 激活，`pages.css:270-275`）。
> 新增：路由 `asset-collector`（22→23 条，`router.js:39-62/64-87`）、`AGENT_META.asset_collector`
> （`utils/constants.js:14-92`，**不进 `AGENTS`**）、`AGENT_COLORS.dai`（`AgentPage.js:197-203`）、
> `iconContactSheet/iconPalette`（`utils/icons.js`）、`services/assetApi.js`、
> 素材卡三件套（`components/assets/AssetCard.js`、`AssetGrid.js`、`AssetInspector.js`）、
> 后端 `routers/asset.py` + `agent_service.VALID_AGENTS` 追加。
> 删除：Mixkit `#26657` 视频源、Pexels/Unsplash 任何硬编码直链候选、`AgentPage.js:884` 的 uvicorn 文案（本条同时进 §4.5 删除清单）。
> 验收：**AT-057**「素材卡片来源可核、不合规零展示、单件 ≤250KB」——须在
> `docs/prd/ScholarMind_Acceptance_Matrix_v1.0.md` 追加一行（现最高 AT-056（`:100`））。

### 7.2 进 §5 入口地图

最小侵入：在 `plan.md::370-392` 的 mermaid 里**加 1 个节点 + 2 条边**，并把 `RD-->A` 的 label 改明确（现在"8 角色"没写死）：

```
RD -->|8 角色| A[Agent 会话 · 8 角色]
A  -->|素材| AS[素材面板 · 第 4 tab]
AS -->|交给素材收集师| A9[素材收集 · 第 9 路由]
```

不做的事：**首页不加第四个入口**。`plan.md §4.1` 明确保留"两张宽工具卡（`HomePage.js:91-123`）"，
再加第三张会变成"三张等距卡"（§3.5 禁等距卡片网格 / §3.6 12 栏等分）。且 `§3.5` 规定"同屏主 CTA 仅 1 个"，
素材收集是**过程中**工具，不是首屏承诺。
若产品坚持首页可见，唯一省事的做法是**不动卡片**，在"论文工作台"宽卡（`HomePage.js:91-123`）加一行文字链
`素材收集 →`（`--dai`、14px、无底色），成本 0.2 人日。

### 7.3 进 §6 路线（工作量与人日）

依赖链：`S1 纸本基底（不可拆）` → `S1-2 变量映射`（否则 `--dai/--cinnabar` 不存在）→ `S3-5 材质素材落地`
（种子包 4 件落地）→ **新 S3-6 / S4-6**。

| 新编号 | 落点 | 内容 | 人日 |
| --- | --- | --- | --- |
| **S3-6** | S3（文案与素材，1.5d）之后追加，S4 之前 | 素材收集师 v1：`assetApi.js` + `routers/asset.py` 3 端点 + 面板 4 tab + 素材卡/网格/检视三件套 + 种子包清单接线 | **3.0** |
| **S4-6** | S4（状态与结构，2d）内追加 | 两处插入落点（写作工作台 `setRangeText` + 研究域 `applyProposal`）+ 撤销条 + 幂等键 + 权限门复用 | **0.5** |
| 合规 | 与 S3-6 并行（法务/人工） | 种子源许可复核（Mixkit 许可页 000 限流、Unsplash/Pexels 定级） | **0.3** |
| 设计 | 与 S3-6 并行 | 素材卡 9 字段版式 + 检视页 + 空/错/载三态稿 | **0.2** |
| **合计** | — | 总量 **8 人日 → 12 人日** | **4.0** |

**降级档（B 档，1.0 人日）**：只做"种子画廊"——不加后端、不加搜索，面板仅展示 §6 的 4 类种子 + 灰卡占位，
采纳 = 写 `state.projectAssets` + `buildMarkdownSnippet` 插入写作文档。适合先让"素材"在 UI 上存在再补搜索。
两档差距 3.0 人日，**分界点就是 `POST /assets/search`**（唯一需要外网抓取与合规门禁的部分）。

---

## 结论（≤20 行）

1. **只有 3 个设计决策值得记住**：
   ① **素材收集师只进 `AGENT_META`、绝不进 `AGENTS`**（`AGENTS` 的唯一消费方是 `ReadinessPage.js:77` 的角色卡渲染，
   进去会破坏"6 角色 → 准备度 → 会话"叙事），同时它不参与四章流转，是旁路工具 Agent。
   ② **面板 = 右栏第 4 个 tab（网格 2 列、右栏加宽到 320–380）+ 点开转单列 640 版心检视**：
   292px 的右栏单列要 2 屏、网格一屏 6–8 张，且网格整组入场才符合 `§3.7`"不 stagger"。
   ③ **合规做成硬常量而非设置项**：250KB / 2MB / 12 条 / QPS 1 / 1 条视频；许可白名单闭集，
   `usable` 三态（true / false / 'unknown'），缺 `attribution` 一律 reject，入库后只从 `/static/assets` 出图。
2. **落点是现成锚点，不是新页面**：`AgentPage.js:275-289` 加第 4 tab、`:229-252` 左栏加第 5 项、
   `WritingWorkspace.js:61/94` 加按钮 + `:106` `setRangeText`、研究域走 `researchApi.applyProposal`（`:358`）。
3. **接口只 3 个端点**：`POST /api/v1/assets/search`（SSE，25s 上限）、`POST /{id}/adopt`、`GET /{id}`；
   文件走 `StaticFiles` 而不是端点，让"不许热链外站"在架构上成立。
4. **种子源定级**：Hanji-02 82,976B / Paper006 4.0KB / 噪点 1,036B / Mixkit #47285 压到 210KB = **291KB ≤ 400KB 预算**，
   全部"可上线"；`#26657` 颗粒、Commons 印章 SVG、Pexels、Unsplash **只能内部占位**，北大校徽**禁止**。
5. **工作量 4.0 人日**（S3-6 3.0 + S4-6 0.5 + 合规 0.3 + 设计 0.2），总量 8 → 12 人日；
   可砍到 1.0 人日的"种子画廊"降级档，分界点就是搜索端点。
6. **前置风险**：`--dai/--cinnabar/--jade` 目前 `variables.css` 零命中（只是 `plan.md` 规范），
   面板必须等 S1-2 完成；Mixkit 许可页限流 000，上线前需人工复核一次；Unsplash 在本仓库未核实，默认 `usable:'unknown'`。
