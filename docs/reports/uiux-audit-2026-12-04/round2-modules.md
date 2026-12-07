# 第二轮 · 功能模块全清单 × 四屏原型缺失对照（源码级对账）

> 归属：前端代码诊断师（code-doctor）｜任务 task-7｜2026-12-04
> 范围：`src/frontend/` 全部 43 个 JS 文件（12,214 行）+ 6 个 CSS（6,181 行 / 213,263 字节）+ `index.html` 34 行。**未改动 `src/` 任何文件**。
> 数据来源：`tmp/ui-audit/proto/p1.png`~`p4.png`（逐屏 describe_image 实测）+ Ardot 文件 `https://ardot.tencent.com/file/754319317425246` 节点树（`batch_read` 读取 name/type/尺寸）。

---

## 0. 一句话对账结论

**功能没有丢，丢的是「入口」与「形态表达」。**

- 源码实际存在 **22 条路由 / 12 个页面 / 16 个组件文件 / 6 个服务模块 / 31 个研究域 API 函数**；四屏原型只表达了 **4 个界面（首页 / 研究域工作台 / 写作校样 / 设计系统）**，且每一屏都是真实页面的**子集降级**。
- 原型 **完全未出现** 的界面级模块：AgentPage（8 条 Agent 路由共用，1,115 行）、AuthPage、PricingPage、SettingsPage、AboutPage、ResearchTypePage、ReadinessPage、ComputationalPage、HomePage、TopNav、Onboarding、论文工作台三对话框（842 行）、ConfirmDialog/toast、以及研究域 9 个子组件（2,222 行）。
- 原型的四屏里，**「被简化」多于「已保留」**：已保留 9 项、被简化 11 项、完全丢失 14 项、需重新设计 7 项（见 §3）。
- 纸本化（雅黄麻纸做唯一基底）不是换 1 个 `[data-theme]` 块，而是 **6 个 CSS 文件全动、约 370 行、评级 M**，三大硬风险见 §5。

**给 lead 的对账口径**（可直接引用）：`grep -rn "^export " src/frontend/src --include=*.js` 共 43 文件；`find src/frontend/src -name '*.js' | wc -l` = 43；`wc -l` 合计 12,214；CSS `wc -l` = 6,181、`wc -c` = 213,263。

---

## 1. 口径与命令

| 指标 | 命令 | 结果 |
|---|---|---|
| JS 文件数 / 行数 | `find src/frontend/src -name '*.js' \| wc -l`；`wc -l` | 43 / 12,214 |
| 路由条数 | `grep -n "'" src/frontend/src/app/router.js`（routes 表 :64-86） | **22** |
| 页面文件 | `ls src/frontend/src/pages/` | **12** |
| 组件文件 | `ls components/*.js components/research/*.js` | **6 + 10（含 shared.js）** |
| 研究域 API 函数 | `grep -n "^export function\|^export async function" services/researchApi.js` | **31** |
| CSS 声明总数 | `grep -o ';' styles/*.css \| wc -l` | **5,851** |
| CSS token 引用密度 | `grep -o 'var(--' styles/*.css \| wc -l` | **1,956** |
| 圆角声明 | `grep -o 'border-radius' styles/*.css \| wc -l` | **234** |
| 阴影声明 | `grep -o 'box-shadow' styles/*.css \| wc -l` | **92** |
| 渐变 | `grep -oi 'gradient' styles/*.css \| wc -l` | **135**（variables.css 84 为 token 定义，实际使用 51） |
| 硬编码色值 hex | `grep -oE '#[0-9a-fA-F]{3,8}'` | **378**（variables 344=token 定义；components 26；poetry 8） |
| rgba | `grep -o 'rgba('` | **279**（variables 241；poetry 19；components 12；base 6；pages 1） |
| 玻璃拟态 | `grep -o 'backdrop-filter'` | **13**（components 6 / layout 4 / pages 3） |
| 胶囊 | `grep -o '999px'` | **8**（pages 7 / poetry 1；另有 `--radius-full` token） |
| 白提亮 `rgba(255` | `grep -o 'rgba(255'` | 19（variables 11 / poetry 5 / components 3） |
| 黑压暗 `rgba(0,` | `grep -o 'rgba(0,'` | 75（variables 71 / components 2 / poetry 2） |

**关键修正（相对上一轮/任务书）**：学科路由是 **4 条**不是 7（`router.js:42-45`）；Agent 路由是 **8 条**不是 5（`router.js:47-54`）；顶层组件是 **6 个**不是 7；`components/research` 是 **10 个文件**不是 9（另含 `shared.js` 245 行）。

---

## 2. 既有功能/模块全清单（源码级，逐条带行号）

### 表 A｜路由层（`src/frontend/src/app/router.js`，22 条）

| # | 路由 | loader 行 | 承载页面 | 备注 |
|---|---|---|---|---|
| 1 | `landing` | router.js:40 | LandingPage.js:23（243 行） | 营销页，TopNav 被隐藏（TopNav.js:78-85） |
| 2 | `homepage` | router.js:41 | HomePage.js:8（129 行） | 工作台入口：4 学科卡 + 计算社科入口 + 6 功能卡 + 双工具条 |
| 3-6 | `engineering` / `science` / `humanities` / `interdisciplinary` | router.js:42-45 | ResearchTypePage.js:41（104 行） | 4 学科共用一页 |
| 7 | `readiness` | router.js:46 | ReadinessPage.js:22（89 行） | 准备度选择 |
| 8-15 | `researcher` / `reviewer` / `architect` / `synthesizer` / `polisher` / `agent` / `custom-agent` / `external-reviewer` | router.js:47-54 | AgentPage.js:205（1,115 行） | **8 Agent 共用一页** |
| 16 | `settings` | router.js:55 | SettingsPage.js:19（205 行） | 唯一带 `_cleanup` 的页面之一（:200） |
| 17 | `auth` | router.js:56 | AuthPage.js:17（309 行） | — |
| 18 | `pricing` | router.js:57 | PricingPage.js:7（112 行） | 套餐硬编码 :11-16 |
| 19 | `writing` | router.js:58 | WritingWorkspace.js:35（778 行） | 写作工作台 |
| 20 | `computational` | router.js:59 | ComputationalPage.js:64（442 行） | CodeMirror 计算社科 |
| 21 | `about` | router.js:60 | AboutPage.js:4（109 行） | — |
| 22 | `research` | router.js:61 | ResearchWorkspace.js:2068（2,424 行） | 研究域工作区（最大页面） |

### 表 B｜页面内部模块（12 页，逐个锚点）

| 页面 | 行数 | 内部可交互模块（行号） |
|---|---|---|
| AgentPage.js | 1,115 | 议题弹窗 `showTopicModal` :21（body 级 overlay :86-88）；默认 agent 元数据 :184；AGENT_COLORS :197；**项目面板** `agent-project-panel` :211 / 项目标题 :221 / eyebrow「当前项目」:223 / 4 个切换入口（对话/文献与文件/任务/论文版本）:231-234；**侧栏 tablist** `insight-tabs` role=tablist :258 + `aria-selected` :268/:285 + `activateInsightTab` :264；**任务卡** `task-card` :291 + 4 步进度 :295 + `updateTaskProgress` :322；**时间线** `agent-timeline` :362；欢迎区 `chat-welcome-area` :419 / 角色行 :422 / **prompt-cards** :425 / **chat-template-chips**「常用研究模板」:450（写文献综述 :452）/ 提示 :475 / **chat-input-context** :491 / **chat-drop-zone 拖拽上传** :541（文案「拖拽文件到此处上传」）/ `hideWelcome` :600 / `addMessage` :630 / `addError` :658 / **chat-undo-bar** `showUndoBar` :706（6s 撤销）/ `startNewChat` :917 / `exportChat` :944（导出为 Markdown）/ 延迟弹窗 setTimeout :1056-1059 / 议题行「更换」:1086-1087 |
| ResearchWorkspace.js | 2,424 | DIMENSIONS 5 维 :60 / PRESERVE 5 类 :61 / STATE_PREFIX :63 / MAX_RECONNECTS 40 :64 / 内联样式注入 `injectStyles` :136（**1,000+ 行 CSS 写在 JS 里**）/ 本地态存取 :351-365 / 能力门禁 :391-415 / 解析器门禁 :420 / `isUnauthorizedError` :430 / 流控制 :446-497 / 场景重置 :697 / 任务载荷 :909 / `kickTask` :937（15s 最小间隔 :936）/ hunk 勾选 :1095-1103 / 变更日志不可用 :1196 / `currentStep` :1333 / **`renderStepper` 步骤条** :1347（`rw-step` 样式 :242-246）/ **`renderPoem` 诗句** :1367 / 顶栏 :1375（导出同步 :1734）/ 项目列表 :1397 / 能力面板 :1454 / 文档上传 :1463 / 诊断报告 :1498 / 范围确认 :1510 / 发现条 :1577-1611 / 发现卡片 :1629 / 修订提案 :1686 / 总同步 `sync` :1816 / 数据笔记 :1851-1977 / 页面工厂 :2068 / stepper 容器 :2170 / 任务流 :2274 |
| WritingWorkspace.js | 778 | 期刊选项 4 :11 / 默认正文模板 :19 / 编辑↔预览 `switchMode` :231 / 预览渲染 `renderPreview` :251（dompurify 动态 import :253-263）/ 导出 MD :289 / 导出 Word :312 / **期刊格式对话框** `showJournalDialog` :323（标题/作者/取消 :352-373）/ 20s 定时云存 :122 / `saveContent` :454 / Agent 消息 :511 / Agent 错误 :535 / **引用选中文本** `quoteSelection` :542 / 自动伸缩 :557 / **tab 切换** `switchTab` :626 / 实时检测调度 :648 / `runLiveCheck` :654 / 检测结果渲染 :661 |
| ComputationalPage.js | 442 | CM_THEME_MAP 4 套 :9 / `getCmTheme` :16（fallback dracula）/ 示例代码 :21 / CAPABILITIES :44 / SUGGESTIONS :52 / 消息渲染 :274 / 发送 :293 / **运行代码** `runCode` :347 |
| LandingPage.js | 243 | 主题 chips :9-18 / 自建 nav :26-36 / hero :38-70 / 主 CTA :73 / 次 CTA :74 / 装饰 mockup :92-136 |
| SettingsPage.js | 205 | `themeMeta` :47-55 / API Base 400ms debounce :152 / 清除历史（二次确认 :96）/ `_cleanup` :200 |
| AuthPage.js | 309 | 模式切换 `applyMode` / 邮箱能力探测 / 登录成功后写 4 key 并 `navigateTo('homepage')` |
| ResearchTypePage.js | 104 | 4 学科 × 4 研究类型 :15-42 / 步骤条 :46-60 |
| ReadinessPage.js | 89 | 4 档准备度 :7-12 / 5 条 agent 说明 :14-20 |
| PricingPage.js | 112 | 套餐硬编码 :11-16 / **支付二维码弹窗** :60-74 / **支付轮询** :97-109 |
| HomePage.js | 129 | 4 学科卡 :37-40 / 6 功能卡 / 双工具条 :96-112（论文工作台→`showPaperWorkbenchDialog`） |
| AboutPage.js | 109 | 静态说明页 |

### 表 C｜组件层（16 个文件）

| 组件 | 行数 | 公开接口 | 被谁用 |
|---|---|---|---|
| TopNav.js | 330 | `TopNav()` :74 | App.js:24-25（全局唯一导航） |
| Onboarding.js | 221 | `dismissOnboardingForAuth` :127 / `initOnboarding` :143 / `resetOnboarding` :214 | App.js:5,39-47 / SettingsPage.js:120 |
| ConfirmDialog.js | 126 | `showConfirmDialog` :43 / `showToast` :113 | ResearchWorkspace.js:820,1120,1163,1263,1431 / SettingsPage.js:96 / 全站 toast |
| PaperWorkbenchDialog.js | 515 | `showPaperWorkbenchDialog` :33 | HomePage 工具条 / 2 个 tab :56,:59 + `switchTab` :207 + 上传 :278 + 字数统计 :363 |
| PaperGenerationDialog.js | 171 | `showPaperGenerationDialog` :21 | **全仓 0 处调用（1 命中=定义本身）→ 死代码** |
| PaperReviewDialog.js | 156 | `showPaperReviewDialog` :20 | **全仓 0 处调用 → 死代码** |

### 表 D｜研究域组件（`components/research/`，10 文件 / 2,222 行）

| 组件 | 行数 | 主接口行 | 功能 |
|---|---|---|---|
| DataNotePanel.js | 416 | :277 | 数据笔记：行数/数据摘要/文档版本/清洗策略（:246「非数值即拒绝」）/已跳过列/横轴/绘制方式 |
| RevisionDiff.js | 325 | `parseProposalMarkdown` :14 / `RevisionDiff` :75 | 修订提案 diff：修改清单/验证说明/原文/建议/修改原因/补丁数 |
| TaskStream.js | 306 | :64 | SSE 任务流：未连接/连接中/已连接/重连中/流已结束/连接异常/已断开（:14-20）+ onReconnect/onCancel/onRetry/onResume/onDisconnect |
| shared.js | 245 | :4-239（24 个导出） | 设计原语：pill/iconBox/format*/capabilityMeta/gateCapabilities/severityMeta/taskStatusMeta/verdictMeta/keyValue/notice/button/sectionHead/card/labeledField |
| DocumentUpload.js | 239 | `MAX_FILE_BYTES` :13 / `DocumentUpload` :36 | 上传+解析状态 5 态（:24-32）|
| WorkspaceStates.js | 205 | LoadingState :60 / **UnauthorizedState** :68 / ErrorState :99 / **CapabilityPanel** :133 / capabilityLabel :56 | 唯一做「未登录/无权限/能力未就绪」三态区分的组件 |
| DiagnosisReport.js | 187 | :26 | 诊断结论 + 覆盖率（:39「覆盖率之外不构成通过」）+ 部分完成/失败/重试 :55-67 |
| FindingCard.js | 153 | :27 | 发现卡：工具校验/模型判断/需人工确认/无校验（:12-15） |
| PoetryScene.js | 150 | `STAGE_POEMS` :11 / `PoetryScene` :118 / `PoemSkeleton` :148 | 4 阶段诗句（问渠那得/旧书不厌/不畏浮云…）|
| ProjectList.js | 140 | :6 | 项目列表：新建/刷新/空态（:41-43） |

### 表 E｜服务层（6 文件）

| 服务 | 行数 | 内容 |
|---|---|---|
| researchApi.js | 563 | **31 个导出函数**：能力 :99 / 项目 5 :103-119 / 上传 :242 / 文档 5 :257-273 / 检索 :277 / 任务 9 :285-330 / 发现 :339 / 提案 3 :347-358 / 产物 4 :369-379 / 数据笔记 :384 / 下载 :432 / 事件流 :473 |
| api.js | 281 | `api` 客户端 :270；ApiError/NetworkError/healthCheck/onGlobalError 导出 :281；401 自动刷新 :52-98 |
| agentApi.js | 90 | `agentApi` :64（对话/议题） |
| paperPipelineApi.js | 41 | `paperPipelineApi` :5 + `paperReviewApi` :24 |
| authApi.js | 24 | `authApi` :3 |
| computationalApi.js | 8 | `computationalApi` :3 |
| paymentApi.js | 18 | `paymentApi` :3；`getPackages` :4 **死代码** |

### 表 F｜工具与设计层

| 文件 | 行数 | 内容 |
|---|---|---|
| icons.js | 309 | 60+ 手写 SVG 图标（:12-263）+ 8 个映射表（AGENT/DISCIPLINE/RESEARCH_TYPE/UI_EXTRA/SUGGESTION/UI :144-209）+ `renderIcon` :223 + FAVICON_SVG :229 |
| constants.js | 129 | APP_VERSION :2 / AGENTS 6 :5 / AGENT_META :14 / DISCIPLINES 4 :94 / **HUMANITIES_TYPES :101 死** / **READINESS_OPTIONS :110 死** / **CHART_TYPES :116 死** |
| writingChecker.js | 363 | 4 类检测：`checkWriting` :11 / `countWords` :28 / `analyzeStructure` :53 / `checkGrammar` :89 / `checkAcademicNorms` :160 / `generateSuggestions` :239 |
| dom.js | 32 | createElement :1 / delegate :20 / $ :27 / $$ :31 |
| storage.js | 12 | get/set/remove/clear |
| variables.css | 693 | 189 token 定义 / 7 套主题（:4,:45,:227,:301,:376,:451,:532,:613） |
| components.css | 3,726 | 120,485 B；3,330 条声明；1,445 次 var 引用 |
| pages.css | 987 | 41,040 B；1,232 声明；7 个 999px 胶囊 |
| base.css | 323 | 7 个 `@font-face` :2-50；focus-visible :290 |
| layout.css | 205 | 4 个 backdrop-filter + ambient orb 光尘层 |
| poetry.css | 247 | 纸本语义先行者（8 hex / 19 rgba / 5 gradient） |
| index.html | 34 | 6 本地 CSS :13-18 + CodeMirror 5 CSS/4 JS 走 jsdelivr :20-29 + module script :33 |

---

## 3. 原型四屏 × 源码 缺失对照表

状态定义：**已保留**＝原型有且源码有等价物；**被简化**＝源码更复杂、原型只画了子集；**完全丢失**＝源码有、原型无任何表达；**需重新设计**＝原型形态与源码实现冲突，不能 1:1 照搬。

### 3.1 首页（原型 `2:1`，nav `2:2` / hero `2:14` / 章节轨 `2:58` / 底栏 `2:215`）

| 既有模块（源码） | 原型节点 | 状态 |
|---|---|---|
| 品牌标识（`TopNav` brand + LandingPage nav :26-36） | `2:3`/`2:4`/`2:5` | 已保留 |
| 导航「登录 / 新建研究」 | `2:10`/`2:11`/`2:12` | 已保留（TopNav.js:270-324 / HomePage 学科卡 :37-40） |
| Hero 主标题 + 双 CTA | `2:16`（hero-copy） | 被简化（源码还多 6 功能卡 + 工具条 HomePage.js:96-112） |
| **「研究 / 文献库 / 审稿」三条导航** | `2:6`-`2:9` | **完全丢失**：源码 22 条路由里无「文献库」「审稿」独立入口，功能散在 ResearchWorkspace 与 AgentPage(external-reviewer) |
| **项目章节进度表（01-04 + 进行中/待开始）** | `2:33`（chapter-track） | **完全丢失**：首页无任何项目进度；进度只在 research 页 `rw-stepper` ResearchWorkspace.js:2170 |
| 横向章节流程条 | `2:58`-`2:69` | 被简化（等价物在 research 页 :1347） |
| **底部三统计（48/4/100%）** | `2:215`-`2:222` | **完全丢失**；且 LandingPage 的 mockup 里放的是**装饰性假数字**（:92-136「96 综合评分」） |
| **主题切换 7 套** | 无 | **完全丢失**（TopNav.js:173-181） |
| **用户区 + 订阅额度** | 无 | **完全丢失**（TopNav.js:270-324，「— 次」兜底） |
| **面包屑** | 无 | **完全丢失**（TopNav.js:19-52） |
| **全局搜索 / 帮助** | 无 | **需重新设计**：源码是假按钮（仅 toast，TopNav.js:167-169、:243-245） |
| **Onboarding 6 步引导** | 无 | **完全丢失**（Onboarding.js:143，且会遮挡 landing 首屏 App.js:39） |

### 3.2 研究域工作台（原型 `2:72`，rail `2:73` / canvas `2:105` / aside `2:135`）

| 既有模块（源码） | 原型节点 | 状态 |
|---|---|---|
| 4 步流程 stepper | `2:79`-`2:89` | 已保留（ResearchWorkspace.js:2170 + :1347） |
| 顶栏「章节 + 保存状态 + 导出 + 下一步」 | `2:93`-`2:102` | 已保留（:1375 + :1734） |
| 证据列表（12 条 + 存疑红标） | `2:113`-`2:134` | 已保留但形态不同：源码是「发现」`FindingCard` -FindingCard.js:27 + `renderFindings` :1629，含 4 类校验等级 |
| 左栏项目上下文 | `2:74`-`2:78` | 被简化（真实有 ProjectList：新建/刷新/空态 ProjectList.js:6,:41-43） |
| 左栏底部进度「第二章 3/4」 | `2:210`-`2:214` | 被简化（真实由 currentStep :1333 计算） |
| **「这一章要回答什么」研究问题卡（已锁定）** | `2:105`-`2:112` | **完全丢失**：research 页无研究问题卡；研究问题只在 AgentPage 议题流程（:21，:1086）与任务载荷 :909 |
| 右栏「来源」聚合（CNKI/SSCI/存疑） | `2:135`-`2:146` | **需重新设计**：源码只有检索接口 `searchSources` -researchApi.js:277，**无来源聚合统计卡** |
| **待办勾选「核验第 3 条复现」** | `2:148`-`2:151` | **完全丢失**：无 todo 模块；`TaskStream` 是任务流不是待办 |
| **模型「上下文 92%」** | `2:152`-`2:155` | **完全丢失**：无 token 预算指示；只有能力就绪 `CapabilityPanel` -WorkspaceStates.js:133 |
| **文档上传（拖拽 + 5 态解析）** | 无 | **完全丢失**：DocumentUpload.js:36、MAX 20MB :13 |
| **诊断报告（覆盖率/部分完成）** | 无 | **完全丢失**：DiagnosisReport.js:26 |
| **修订提案 diff（原文/建议/原因）** | 无 | **完全丢失**：RevisionDiff.js:75 + parseProposalMarkdown :14 |
| **SSE 任务流（重连 40 次）** | 无 | **完全丢失**：TaskStream.js:64、MAX_RECONNECTS -ResearchWorkspace.js:64 |
| **数据笔记（行数/清洗策略/横轴）** | 无 | **完全丢失**：DataNotePanel.js:277 |
| **4 阶段诗句场景** | 无 | **完全丢失**：PoetryScene.js:118 |
| **空/错/未登录/能力未就绪四态** | 无 | **完全丢失**：WorkspaceStates.js:60/:68/:99/:133 |
| **范围确认（诊断范围）** | 无 | **完全丢失**：renderScope -ResearchWorkspace.js:1510 |
| **取消/重试/恢复任务** | 无 | **完全丢失**：cancelTask/resumeTask/retryTask -researchApi.js:314/:318/:330 |

### 3.3 写作校样（原型 `2:165`，topbar `2:166` / body `2:175` / margin `2:189`）

| 既有模块（源码） | 原型节点 | 状态 |
|---|---|---|
| 章节标题 + 自动保存时间 | `2:168`/`2:169` | 已保留（20s 云存 :122、saveContent :454） |
| 导出按钮 | `2:172` | 已保留（exportWord :312 / exportMD :289 / 期刊格式对话框 :323） |
| 「校样视图」 | `2:171` | 被简化（真实是编辑↔预览双模 :231） |
| 正文列（640px 单栏） | `2:176`/`:180`/`:182`/`:188` | 已保留（预览态 renderPreview :251） |
| **边注（①②③）** | `2:189`-`2:194` | **完全丢失** |
| **Pull-quote 引文块** | `2:184`-`2:186` | **完全丢失** |
| **修订记录 v7/v6** | `2:201`-`2:208` | **完全丢失**（RevisionDiff 是提案 diff，不是版本历史） |
| **实时写作检测（4 类）** | 无 | **完全丢失**：runLiveCheck :654 + writingChecker.js 363 行 |
| **Agent 对话侧栏 + 引用选中文本** | 无 | **完全丢失**：addAgentMessage :511、quoteSelection :542 |
| **期刊格式对话框（标题/作者）** | 无 | **完全丢失**：:323/:352/:362 |
| **写作页 tab（编辑/预览/检测）** | 无 | **完全丢失**：switchTab :626 |

### 3.4 设计系统（原型 `2:227`）

| 既有模块（源码） | 原型节点 | 状态 |
|---|---|---|
| 双基底「暗房 / 纸本」 | `2:235`-`2:236` / `2:246`-`2:247` | **需重新设计**：源码是 7 套主题（variables.css :227 light / :301 pure / :376 warm / :451 zen ≈ 纸本 / :532 eye-care / :613 volcano-academic） |
| 圆角规格「4 / 6」 | `2:243` | **需重新设计**：源码 234 处 border-radius、6 档 token `--radius-xs/sm/md/lg/xl/full`，且 **999px 胶囊 8 处**（pages.css 7 + poetry.css 1）**直接违反原型「无 999px」** |
| 字阶 66/44/30/20/16/14/12 | `2:259`-`2:266` | 被简化：源码只有 38 个 `--text-*` 引用点，无 66px 级 display token |
| 节奏 120/260/620/1600ms | `2:269` | **需重新设计**：源码 **无 `--duration` / `--ease` token**（`grep -o -- '--duration|--ease' variables.css` = 0），动画全用字面 ms |
| 素材策略（光尘 210KB / 纸纹 109KB） | `2:275`-`2:277` | 已保留且更省：源码位图/视频资产 **0**，光尘由 layout.css（4 backdrop-filter）+ 径向渐变实现，0 请求 |
| 组件 btn-primary/ghost + 三色 tag | `2:284`-`2:293` | **需重新设计**：`tag-jade`（已保存/成功）在 zen、eye-care、volcano 主题下与 brand/amber **同色**（variables.css:463-471 / :544-552 / :625-633）→ 三色语义塌陷 |
| 克制条款「圆角≤6 · 无胶囊 · 无渐变按钮 · 无外阴影」 | `2:295` | **需重新设计**：源码 51 处渐变使用、92 处 box-shadow、8 处胶囊，全部与条款冲突 |
| **z-index 阶梯** | 无 | **完全丢失**：44 处 z-index 声明（components 17 / pages 20 / base 3 / layout 3 / poetry 1）散用 19 个不同值（9999×4、10000、9998…），`--z-modal/--z-overlay/--z-sidebar/--z-toast/--z-skip-link` 定义却少被引用 |
| **断点体系** | 无 | **完全丢失**：11 个断点值、28 个 @media，`--bp-*` token 定义但媒体查询硬编码 |
| **焦点态 / 键盘可达 / reduced-motion** | 无 | **完全丢失**：focus-visible 仅 8 处、reduced-motion 仅 3 处 |

### 3.5 汇总计数

| 状态 | 数量 | 代表 |
|---|---|---|
| 已保留 | 9 | 品牌、登录/新建、stepper、顶栏、证据、正文列、导出、自动保存、素材策略 |
| 被简化 | 11 | hero、章节轨、项目上下文、进度、校样视图、字阶… |
| 完全丢失 | 14 | 文献库/审稿入口、章节进度表、底部统计、主题切换、用户区、面包屑、边注、pull-quote、修订记录、研究问题卡、待办、模型预算、四态、诗句 |
| 需重新设计 | 7 | 搜索/帮助、来源聚合、双基底、圆角、节奏、三色 tag、克制条款 |

---

## 4. 去留判断（可执行结论）

### 4.1 必须保留（用户任务连续性依赖，删了会断链）

| 模块 | 证据 | 理由 |
|---|---|---|
| ResearchWorkspace 全链路 | ResearchWorkspace.js:2068-2424 + researchApi 31 函数 | 唯一有真实后端状态机（创建任务→SSE→发现→提案→应用→导出）的模块 |
| WorkspaceStates 四态 | WorkspaceStates.js:60/:68/:99/:133 | 全站唯一做权限/能力区分的组件，删了「未登录整页只剩登录提示」会复发 |
| writingChecker 4 类检测 | writingChecker.js:11/:28/:53/:89/:160/:239 | 363 行纯逻辑，无 UI 依赖，是写作页的价值主体 |
| AgentPage 真实交互资产 | 拖拽 :541 / 撤销 :706 / typing :770 / 来源 :827 / 导出 :944 | 9 条 P1 里有 4 条围绕这些交互，重画容易丢 |
| ConfirmDialog + toast | ConfirmDialog.js:43/:113 | 全站唯一不可逆操作闸门（5 处调用在 ResearchWorkspace） |
| 论文工作台（Workbench 版） | PaperWorkbenchDialog.js:33，2 tab :56/:59 | 3 个对话框里唯一被接线且功能最全 |
| paperPipelineApi / researchApi | paperPipelineApi.js:5/:24、researchApi.js | 前端 22 路由里 3 个页面的唯一数据面 |

### 4.2 应合并（职责重叠，合并可省 600+ 行）

| 合并对象 | 证据 | 建议 |
|---|---|---|
| 3 个论文对话框 → 1 | PaperWorkbenchDialog.js:33（活）、PaperGenerationDialog.js:21（**0 调用**）、PaperReviewDialog.js:20（**0 调用**） | 保留 Workbench 的 2 tab，删 327 行；研究方向/期刊格式常量在 3 个文件重复定义（Workbench :9/:18、Gen :6/:15、Review :5/:14） |
| LandingPage + HomePage → 明确分工 | LandingPage.js:38-70 hero vs HomePage.js:12-23 hero 文案同主题；landing 隐藏 nav（TopNav.js:78-85） | 保留 Landing 为纯营销（无登录态），HomePage 去掉 hero 重复段 |
| AgentPage 项目面板 ↔ ProjectList | AgentPage.js:211-256（当前项目 + 4 切换）vs ProjectList.js:6（研究项目列表） | 两套「当前项目」UI，应统一到 ProjectList + 一个 shared 头部 |
| 三处 verdict/severity 表达 | DiagnosisReport.js:34 / FindingCard.js:12-15 / shared.js:102 | 统一到 shared.js `severityMeta`/`verdictMeta` |
| 两处导出入口 | WritingWorkspace exportMD :289/exportWord :312 vs researchApi exportArtifact :373/getExportUrl :379 | 前端统一走 `syncExport` -ResearchWorkspace.js:1734 |
| 两处「跑代码」 | ComputationalPage.js:347 `runCode` vs researchApi createTask :285 | 计算社科应复用任务流，而非自建 fetch |

### 4.3 应删除（死代码，附证据）

| 目标 | 证据（`grep -rn` 命中数） | 行数 |
|---|---|---|
| `PaperGenerationDialog.js` 全文件 | `showPaperGenerationDialog` 全仓 **1 命中**（=定义本身 :21） | 171 |
| `PaperReviewDialog.js` 全文件 | `showPaperReviewDialog` **1 命中**（:20） | 156 |
| `paymentApi.getPackages` | paymentApi.js:4，**1 命中** | 1 |
| `constants.js` 三常量 | HUMANITIES_TYPES :101 / READINESS_OPTIONS :110 / CHART_TYPES :116，各 **1 命中** | 26 |
| `state.cnkiResults` | store.js:48 定义 + :73 watch，**2 命中，无任何读取** | 2 |
| 65 个未引用 CSS token | 上轮统计：189 定义 / 128 引用（含 `--bp-*`、`--green-300..800`、`--gray-*`） | ~65 行 |
| 4 个被引用但未定义的 token | `--accent-teal-dim`（components.css:81,92 无 fallback）、`--rw-border`、`--text-1`/`--text-2`（poetry.css 7 处无 fallback） | 需补定义而非删 |

**净收益**：删除 ≈ 421 行死代码（171+156+1+26+2+65），占 JS+CSS 总量 18,395 行的 **2.3%**；合并再省 ~600 行。

---

## 5. 纸本化（雅黄麻纸唯一基底）的代码代价

### 5.1 现状数字

| 维度 | 数字 | 落点 |
|---|---|---|
| 主题块 | 7 套，`:root` 两段（:4 33 变量 / :45 147 行）+ 6 套各 70-77 变量（:227/:301/:376/:451/:532/:613） | variables.css 693 行 |
| 圆角 | 234 处声明，6 档 token（含 `--radius-full`） | components 168 / pages 45 / base 9 / layout 6 / poetry 6 |
| 阴影 | 92 处 box-shadow | components 57 / pages 27 / poetry 5 / layout 2 / base 1 |
| 渐变 | 51 处使用（+84 处 token 定义） | components 31 / pages 13 / poetry 5 / base 1 / layout 1 |
| 玻璃拟态 | 13 处 backdrop-filter | components 6 / layout 4 / pages 3 |
| 白提亮 / 黑压暗 | rgba(255,*) 19 处 / rgba(0,*) 75 处 | 暗房语义，纸本必须反转 |
| 硬编码色 | components.css 26 hex + 12 rgba；poetry.css 8 hex + 19 rgba | 未走 token 的漏网点 |

### 5.2 改动矩阵

| 文件 | 必改内容 | 量级 |
|---|---|---|
| `variables.css` | 重写调色板（bg/text/border/accent 四组 × 多档）+ 删 5 套或降级为「纸本变体」；补 `--duration/--ease` token（现在 0 个） | 150 行 |
| `components.css` | 57 处阴影逐条重判（原型 `2:243`/`2:254` 明写「无外阴影」「无阴影」）、31 处渐变、6 处玻璃、26 hex | 120 行 |
| `pages.css` | 45 圆角、27 阴影、13 渐变、**7 处 999px 胶囊**（违反原型 `2:295`） | 40 行 |
| `layout.css` | 4 处 backdrop-filter（磨砂只对暗底有效）+ 3 处 z-index（sticky 顶栏 :7=100、:71=90、:122=50）；ambient orb 光尘在纸底失效 | 10 行 |
| `poetry.css` | **反哺**：它是唯一已纸本化的文件（8 hex/19 rgba/5 gradient/纸纹语义），应升格为纸本 token 源 | 30 行 |
| `base.css` | 7 个 @font-face 与字阶基准（纸本要求「正文 16px 起 · 行高 1.95」）；`prefers-reduced-motion` 仅 3 处需补 | 20 行 |
| 同步面 | TopNav 主题菜单 7 项（TopNav.js:173-181）、ComputationalPage CM_THEME_MAP 4 套（:9）、Onboarding 文案「4 种主题」（Onboarding.js:69） | 3 处 |

**总量级：6 文件全动、约 370 行、占 CSS 声明 5,851 的 6.3%，但占「视觉关键声明」（radius+shadow+gradient 合计 461 处）的 ~80%。评级 M**（1-2 人日；若要求 7 主题全部保留则升 L）。

### 5.3 三个最大风险

1. **阴影语义反转（92 处）**：暗房靠外阴影把浮层（modal/dropdown/toast/card）抬起；原型 `2:243`/`2:254` 要求零阴影，层级只能靠 1px 内描边 + 底色差建立。**风险**：删阴影后 57 处（components.css）浮层与背景粘连，必须同步补描边，否则「页面呈现不完整」会以另一种形式复发。
2. **提亮/压暗反转（rgba(255,*) 19 + rgba(0,*) 75）**：暗底用白色微透明提亮卡片，纸底必须改用墨色微透明压暗。**风险**：只换 `[data-theme]` 会得到「发灰的卡片」，且 75 处黑压暗在纸面上会变成脏污块。
3. **圆角/胶囊与组件契约冲突（234 处圆角、8 处 999px、`--radius-full` token）**：`.rw-step` 直接写 `border-radius:999px`（ResearchWorkspace.js:242），pill/tag/step 大量依赖胶囊形态。**风险**：全局把半径压到 ≤6 会让 40+ 处 pill 变成方块，状态标签（值/等级/校验）可读性下降；需按「胶囊仅用于状态、其余 ≤6」的规则逐处判定，而不是全局替换。

**附带风险（第 4 条，写进交接）**：单一基底会让「主题切换」这个已存在的全局控件变成死控件（TopNav.js:173-181 + :192 图标逻辑 + TopNav.js:203 应用），需一并决定是删除还是降级为「暗/纸」两个。

---

## 6. 上一轮 9 条 P0/P1 复核（新方案里的处置）

| # | 缺陷 | 复核结果（`sed` 实读当前行） | 新方案处置 |
|---|---|---|---|
| 1 | 遮罩挂 body 无 `_cleanup` | **仍成立**：AgentPage.js:86 `document.body.appendChild(overlay)`、:88 `overflow='hidden'`，仅 :161/:167 两条路径复位 | 原型若保留议题弹窗，必须加 `page._cleanup`（router.js:188-190 是唯一调用点）或改用容器内弹窗 |
| 2 | `setTimeout` 延迟弹窗跨页 | **仍成立**：:1056-1059 `setTimeout(async()=>{…showTopicModal(…)})` | 弹窗改为「进入页面即请求 + 页面存活检查」 |
| 3 | 登出不删 `sm_refresh_token` | **仍成立**：TopNav.js:299-306 只删 3 key；api.js:85-89 刷新成功后又回写 `state.auth.isAuthenticated=true` | 登出必须删 4 key 并 `state.auth` 全清（API 层的 :91-95 已删 3 个，前端漏第 4 个） |
| 4 | 支付轮询无 abort | **仍成立**：PricingPage.js:97-109 `for i<60` + 2s 间隔，成功后 `navigateTo('homepage')` 会把用户从任意页拽走 | 轮询必须绑 AbortController + 页面存活判断 |
| 5 | 标题三重后缀 | **仍成立**：router.js:117 `route.title + ' · ScholarMind'`，而 routes 表 homepage.title 已是「ScholarMind · 工作台」 | title 表改为纯页面名，拼接留给 :117 一处 |
| 6 | 8 路由共用 AgentPage 无权限门 | **仍成立**：grep `isAuthenticated` 仅 ResearchWorkspace 2 处 + AuthPage 1 处 | 原型若只画一个 agent，需保留 agentId 切换 + 未登录降级 |
| 7 | 登录后固定回 homepage | **仍成立**：ResearchWorkspace.js:1834 `UnauthorizedState({ onLogin: () => navigateTo('auth') })` | 需带 `redirect` 回原页；AuthPage 成功后写死 `navigateTo('homepage')` |
| 8 | 上传文件不持久化 | **仍成立**：store.js:46 `uploadedFiles: storage.get('sm_uploads', {})` 但 :68-75 的 8 个 watch 无 `uploadedFiles` | 加 watch 或改为服务端态 |
| 9 | CodeMirror CDN 无 defer | **仍成立**：index.html:20-29 共 9 个外链，5 CSS 在 `<head>`、4 JS 无 defer/async | 纸本化前先自托管：内网/弱网是硬约束 |

---

## 7. 团队交接（5 条最关键结论）

1. **没有丢功能，丢的是入口。** 22 条路由 / 12 页 / 16 组件 / 31 个研究 API 函数都在；四屏原型只画了 4 个界面，**必须补一张「入口地图」**（首页→学科→准备度→agent / 首页→研究域 / 首页→写作 / 首页→计算社科 / 首页→论文工作台），否则用户仍然「不知道如何使用」。
2. **原型每一屏都是源码的子集，且子集选错了重点。** 工作台原型画了「研究问题卡 + 待办 + 模型 92%」= 源码里**根本没有**的三项；却漏画源码真实的**上传 / 诊断 / 提案 diff / 数据笔记 / 任务流 / 四态**。建议按源码重画工作台，而不是按原型的想象补代码。
3. **纸本化是 M 级工程（6 CSS 文件 / ~370 行），不是换主题。** 三大硬风险：92 处阴影反转、19+75 处提亮/压暗反转、234 处圆角与 8 处胶囊冲突。先做 `poetry.css → 纸本 token 源` 的升格，再动 components.css。
4. **可先无痛删 421 行死代码**：PaperGenerationDialog(171) / PaperReviewDialog(156) / paymentApi.getPackages / constants 三常量 / cnkiResults / 65 个死 token。这是本轮唯一「零风险收益」。
5. **9 条 P0/P1 在新方案里全部仍成立**，其中 3 条（遮罩泄漏、支付轮询、登出不清 refresh token）会直接表现为「页面呈现不完整 / 操作错乱」，必须在原型落地前先修，否则新 UI 会继承旧缺陷。

---

## 附录｜本轮未覆盖（留给 lead 决策）

- 后端 FastAPI 契约与 31 个 researchApi 函数的一一对应（本次不审后端）。
- `ResearchWorkspace.js:136-1200` 内联 CSS（约 1,000 行写在 JS 里）能否抽成 `rw.css` —— 与纸本化合并做收益最大，但会牵动 `injectStyles` 的注入顺序。
- `tmp/ui-audit/proto/s1..s3.png` 三张补充截图未纳入对照（不是四屏之一）。
