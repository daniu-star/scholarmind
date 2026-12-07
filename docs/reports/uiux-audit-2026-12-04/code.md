# ScholarMind 前端代码诊断报告（UI/UX 审计 · 代码侧）

- 审计对象：`src/frontend`（vanilla JS SPA，无框架；hash 路由 + 自研 Proxy store + 页面函数返回 DOM）
- 审计日期：2026-12-04
- 审计角色：前端代码诊断师（只诊断、不修复；本报告不改 `src/` 任何文件）
- 结论一句话：**这不是「设计一团糟」，而是「一个只有 2 个页面做了生命周期管理、只有 1 个页面做了权限态、只有 4 层设计 token 真正闭环的 12 页应用」**。用户感受最强烈的三点（不知道从哪开始 / 逻辑冲突 / 页面不完整）在代码里都有**可定位的硬证据**；「文字被压缩」「信息密度过大」则主要是排版与文案归属，代码只能给出约束，不能替代设计师与文案师判断。

---

## 0. 口径与方法（所有数字可复算）

| 项 | 命令口径 | 结果 |
|---|---|---|
| 规模 | `find src -name "*.js" \| xargs wc -l` / `wc -l src/styles/*.css` | JS **12,214 行 / 44 个模块**（12 页 + 16 组件 + 7 services + app/utils）；CSS **6,181 行 / 6 文件 / 213,263 字节** |
| 主题 | `grep -n '^:root\|^\[data-theme' styles/variables.css` | **7 套**：默认暗色 + light/pure/warm/zen/eye-care/volcano-academic |
| `!important` | `grep -c "!important" styles/*.css` | **18**（base 7 / components 8 / pages 3） |
| 内联样式 | `grep -rc "style=" --include=*.js`（HTML 字符串）+ `grep -rc "style: '"`（createElement 属性） | HTML `style=` **27 处 / 11 文件**；createElement `style:` **25 处**（AuthPage 16 处独大） |
| 重复选择器 | 提取每行选择器后 `sort \| uniq -c \| awk '$1>1'` | **16 个选择器重复定义**（最高 3 次 `:root`） |
| 媒体查询 | `grep -hoE "@media[^{]+"` | **28 个块 / 11 个断点值**（768px×12、1024×3、900×2、其余 720/640/600/1180/1200/1440/1920/801-1200 各 1） |
| z-index | `grep -hoE "z-index:\s*[0-9]+"` | **19 个不同值**，其中 9999×4、10000×1、9998×1，与 1×13 并存，无阶梯 |
| token 闭环 | Python 脚本解析 `variables.css` 定义集合 vs 全仓 `var(--x)` 引用 | 定义 **189** / 被引用 **128** / **65 个未被引用（34%）** / **4 个被引用却从未定义** |
| 对比度 | 脚本实现 WCAG 相对亮度公式，16 组色对逐一计算 | FAIL(<4.5:1) 11 组，最低 **1.35:1** |
| 资产 | `find . -type f \( -name "*.png" -o ... \)` | 位图/视频/SVG 独立文件 **0 个**（全部图标为内联 SVG）；`public/fonts` 7 个 woff2 共 **160 KB** |
| 监控证据 | `tmp/ui-audit/shots/`（`capture.mjs`/`metrics.mjs`） | 本 worktree 内截图目录存在；`shots/report.json` 未在本 worktree 中（缺席，本报告不引用其结论） |

> 说明：本报告**没有运行构建**（`dist/` 不存在，`node_modules/` 缺失），因此首屏体积只能给源文件口径，不能给打包口径——这一点本身已写入性能章的约束。

---

## 1. 信息架构与路由

### 1.1 路由表实况（与任务书口径不一致，需以代码为准）

| 断言 | 任务书 | 代码实况 | 证据 |
|---|---|---|---|
| 学科路由数 | 7 个共用 ResearchTypePage | **4 个**共用（engineering / science / humanities / interdisciplinary） | `src/frontend/src/app/router.js:42-45` |
| Agent 路由数 | 5 个共用 AgentPage | **8 个**共用（researcher / reviewer / architect / synthesizer / polisher / agent / custom-agent / external-reviewer） | `src/frontend/src/app/router.js:47-54` |
| 总路由 | — | **22 条**（含 landing/homepage/readiness/settings/auth/pricing/writing/computational/about/research） | `src/frontend/src/app/router.js:39-61` |

复用面比任务书更大，不是更小：**8 个 Agent 路由共用一个 1115 行的页面函数**，状态错乱风险随之放大。

| ID | 严重度 | 位置 | 问题 | 修复方向 |
|---|---|---|---|---|
| IA-1 | **P1** | `src/frontend/src/app/router.js:39-61` | 8 条 Agent 路由共用 `AgentPage`，路由只注入 `agentId`（`router.js:78-80`），页面内部却大量依赖**全局可变的 `state.discipline` / `localStorage('scholarmind_user_topic')`** | 把 `discipline` / `topic` / `sessionId` 变成路由 props 或 per-agent 命名空间（`sm_topic:<agentId>`），页面函数不再读全局 |
| IA-2 | **P1** | `src/frontend/src/app/router.js:117` + `router.js:66` | `document.title` 双重后缀：`homepage.title = 'ScholarMind · 工作台'`，拼接后又加 `' · ScholarMind'` → 浏览器标签实际显示 **「ScholarMind · 工作台 · ScholarMind」** | 路由 title 只存短名（`'工作台'`），拼接集中在 `router.js:117` 一处；并补 `landing` 特殊分支已用的 `=== 'ScholarMind'` 逻辑到所有条目 |
| IA-3 | **P1** | `src/frontend/src/app/router.js:93-101` | `navigateTo` 只做两件事：`Object.assign(state, extraState)` + `window.location.hash = pageId`。**无 history.pushState、无 route state、无 `document.title` 立即更新、无滚动复位**；`prevPageId` 只在 `navigateTo` 内更新（`router.js:90-91`），浏览器后退时 `hashchange`（`router.js:202-205`）不动 `prevPageId` → 前进/后退方向判断永久错位 | 引入 route 对象（id + props + title + 可选 cleanup）；`hashchange` 里同步 `prevPageId`；导航后 `window.scrollTo(0,0)` |
| IA-4 | **P1** | `src/frontend/src/pages/ResearchWorkspace.js:1834` + `src/frontend/src/pages/AuthPage.js`（登录成功处 `navigateTo('homepage')`） | **未登录落点不回原页**：研究工作区 `UnauthorizedState` 的「去登录」只 `navigateTo('auth')`，无 `redirect` 参数；AuthPage 登录/注册成功后**固定**跳 `homepage` → 用户先去工作区、被要求登录、登录完被丢到首页，上下文全失 | 让 `navigateTo('auth', { redirect: 'research' })`，AuthPage 成功后读 `state.redirect` 并清空 |
| IA-5 | **P1** | `src/frontend/src/pages/ResearchTypePage.js:73` | `const types = researchTypes[discipline] \|\| []` —— 4 个学科路由任一 hash 拼错/直接访问 `#engineering` 以外值时，**页面只剩 header + 底部工具栏，0 张卡片、0 条提示** | 加空态（「未选择学科，返回首页选择」）；或对非法 discipline 直接走 404 |
| IA-6 | **P2** | `src/frontend/src/app/router.js:124-128` | `loader` 缺失分支渲染 `NotFoundPage` 但**不设 `document.title`**（与 404 分支 `router.js:112` 不一致） | 抽 `renderNotFound(title)` 单函数 |
| IA-7 | **P2** | `src/frontend/src/app/router.js:107-108` | 空 hash 首屏语义分裂：router 兜底 `'homepage'`（`router.js:203`），store 初始值兜底 `'landing'`（`store.js:42`）→ 首屏到底进哪个页，取决于谁先跑 | 统一常量 `DEFAULT_PAGE = 'landing'` |
| IA-8 | **P2** | `src/frontend/src/components/TopNav.js:19-52` | 面包屑 `getBreadcrumbs` **没有 `'research'` 分支、没有 `'landing'/'about'`**；`AGENT_NAMES`（`TopNav.js:7-10`）缺 `external-reviewer`，但 29 行分支包含它 → 外审页面包屑显示英文兜底 `Agent` | 用 `routes[id].crumb` 单一数据源生成面包屑，禁止页面自己维护映射 |
| IA-9 | **P2** | `src/frontend/src/pages/ResearchTypePage.js:46-60`、`ReadinessPage.js:31-45` | 步骤条在 **4 个学科共用页**里写死 `① 学科 done`、在 readiness 写死 `①② done` —— 用户从 AgentPage 直接进来时步骤条撒谎 | 步骤条由 `state` 推导，或干脆删掉（见 §7「不要动」的反面） |
| IA-10 | **P2** | `src/frontend/src/app/router.js:132-136` | 加载指示器 **150ms 后才出现**且是追加到 container 而非覆盖旧页 → 慢网下先看到旧页面残影再闪成 loading，观感像「卡住」 | 导航瞬间同步渲染骨架（`page-loading` 覆盖式），150ms 只用于淡入 |
| IA-11 | **P2** | `src/frontend/src/pages/LandingPage.js:9-18` + `TopNav.js:78-85` | Landing 隐藏全局 TopNav（整条 nav `display:none`），自建了一条只有「产品使用」的 nav（`LandingPage.js:26-36`）→ **落地页没有任何登录/注册入口**，新用户必须先点「产品使用」才知道要注册 | Landing 自建 nav 补「登录」（复用 `renderAuthButtons`），或不要隐藏 TopNav |

### 1.2 landing / homepage 双入口职责

| 维度 | Landing（`pages/LandingPage.js`，243 行） | Homepage（`pages/HomePage.js`，129 行） | 判断 |
|---|---|---|---|
| 定位 | 营销页：hero + 3 个 feature block + mockup + 主题切换条 | 工作台：4 学科卡 + 计算社科入口 + 6 功能卡 + 双工具条 + 版本页脚 | **职责可分，但内容重叠** |
| 首屏重复 | 「ScholarMind / 融合 RAG…陪你从选题到成文」 | 「ScholarMind / 让学术研究更从容 / 选择学科开始」+ 又列 6 个功能卡（`HomePage.js:64-80`） | **同一页里「首页→功能宣传→学科入口」三件事挤在首屏下方**，是「信息密度过大」的代码级来源之一（P1，归属：IA + 设计） |
| CTA | 「开始使用」→ homepage；「了解更多」→ about（`LandingPage.js:73-74`） | 学科卡 → 4+1 路由；工具条 → 外审 / 论文工作台弹窗 | CTA 有 handler，**无死按钮** |
| 状态 | 静态，无 loading/空/错 | 静态，`新建项目` 只 `navigateTo('homepage')`（`AgentPage.js:245`）→ **点了没反应的同页重载**（P2，假动作） | — |
| 主题列表 | `THEME_CHIPS` 7 项（`LandingPage.js:9-18`），label「深色星空 / 雅黄麻纸」 | `TopNav.js:173-181` `THEME_OPTIONS` 7 项 + `SettingsPage.js:47-55` `themeMeta` 7 项（label「学术暖暗色 / 温润纸米色」） | **同一事实 3 份拷贝、3 套中文标签**（P1，单一数据源缺失） |

---

## 2. 页面完整性：页面 × 五态矩阵

图例：✅ 实现 / ⚠️ 形式存在但不可用 / ❌ 缺失 / — 不适用。**加粗即本报告判定的缺陷格**。

| 页面（路由） | 加载 | 空 | 错误 | 未登录 | 无权限 | 关键缺陷（file:line） |
|---|---|---|---|---|---|---|
| Landing `landing` | — | — | — | ❌(无登录入口) | — | `LandingPage.js:26-36` nav 只有「产品使用」；`LandingPage.js:92-136` mockup 写「CNKI 网页检索 / WoS 已连接」，与真实能力无关（假状态展示） |
| Homepage `homepage` | — | — | — | ✅(可浏览) | — | `HomePage.js:37-40` 学科卡只设 `state.discipline` 就跳；`AgentPage.js:245`「新建项目」同页重载 |
| 学科页 4×`engineering/science/humanities/interdisciplinary` | — | **❌** | — | ✅ | — | `ResearchTypePage.js:73` 非法 discipline → 白页无提示（IA-5） |
| 准备度 `readiness` | — | — | — | ✅ | — | `ReadinessPage.js:64-68` 缺 `researchType` 时**静默**退回学科/首页，用户不知为何被弹走 |
| Agent 页 8×(`researcher`…`external-reviewer`) | ⚠️(仅 loading 气泡) | ✅ 欢迎语 | ✅ 错误气泡 + 重试 | **❌** | **❌** | 全页无 auth 门（`AgentPage.js` 全文 0 处 `isAuthenticated`）；未登录可发消息，401 后只在气泡里显示「登录已过期」（`api.js:161-166`）而无登录引导 |
| 研究工作区 `research` | ✅ `LoadingState` | ✅ | ✅ 自动重试 8s | ✅ `UnauthorizedState` | ✅ 401/403 | **唯一做全五态的页面**（`ResearchWorkspace.js:430-431, 544, 616, 1834`）——但登录后回不去（IA-4） |
| 写作工作台 `writing` | ⚠️ | ⚠️ toast「内容为空」 | ✅ 401/网络分支 | **❌** | **❌** | 未登录也能编辑；`WritingWorkspace.js:122` 20s 定时云存，未登录每 20s 一次 401 噪音；`442-452` 失败文案合理（非假成功） |
| 计算社科 `computational` | ❌ | ⚠️ **预填示例代码** `DEFAULT_CODE` | ⚠️ toast | **❌** | **❌** | `ComputationalPage.js:21-46` 一进页就有「微博情感分析」完整代码 → 用户以为「我的项目已有内容」（占位数据，P1）；`ComputationalPage.js:9-17` 主题映射只覆盖 4 套，zen/eye-care/volcano 代码区一律 fallback `dracula`（深色块压在护眼主题上） |
| 设置 `settings` | — | — | ✅ 表单校验 | **❌** | — | `SettingsPage.js:145-160` apiBase 校验「URL 语法」而 `api.js:9-20` 只允许**同源** → 填外部地址显示通过、实际整站忽略 = **假成功**（P1） |
| 登录 `auth` | — | — | ✅ 409/401/429 分支齐全 | — | — | **已登录访问 `#auth` 仍显示登录表单**（无重定向）；成功后固定 `navigateTo('homepage')`；无「忘记密码」；输入框只有 placeholder 无 `<label>` |
| 套餐 `pricing` | ❌(无骨架) | — | ⚠️ toast | ⚠️(可点到支付) | — | `PricingPage.js:11-16` 套餐硬编码而 `paymentApi.getPackages` 未用；轮询泄漏见 §3 |
| 关于 `about` | — | — | — | ✅ | — | 静态，健康 |
| 404 / PageError | — | — | ✅ 两个独立页 | — | — | 边界正确：`router.js:20-36` 注释明确「不能伪装成 404」，重试/返回均可用（**稳健，勿动**） |

> 五态统计（`grep -ci` 关键词口径）：`ResearchWorkspace` loading 59 / error 134 / retry 16；`AgentPage` error 19 / retry 6；`AuthPage` error 24；**`HomePage`/`LandingPage`/`ReadinessPage`/`ResearchTypePage`/`AboutPage` 五态关键词全 0**。

### 2.1 死亡按钮 / 假功能 / 不可逆操作

| ID | 严重度 | 位置 | 问题 | 修复方向 |
|---|---|---|---|---|
| C-1 | **P1** | `src/frontend/src/components/TopNav.js:167-169` | 「搜索」按钮只 `showToast('全局搜索功能即将上线','info')` —— 常年可见的假按钮 | 未实现就从 nav 移除；要做就进 roadmap 并在按钮上加「即将上线」标记 |
| C-2 | **P1** | `src/frontend/src/components/TopNav.js:243-245` | 「帮助」只弹一句流程 toast，无帮助页/无文档链接 | 链到 `about` 或新建 `help` 路由 |
| C-3 | **P2** | `src/frontend/src/components/TopNav.js:146-147` | 「任务」角标数值用 `state.skills.length` 冒充「任务数」 | 接真实任务流（`TaskStream` 已有数据源）或去掉角标 |
| C-4 | **P1** | `src/frontend/src/components/TopNav.js:299-306` | **登出不彻底**：只删 `sm_token/sm_user/sm_entitlements`，**不删 `sm_refresh_token`**；而 `api.js:52-98` 任何 401 都会用这个 refresh token 换新 token 并（`api.js:85-89`）把 `state.auth.isAuthenticated` 重新置 `true` → **退出后下一个人点一下任意需要登录的功能，就被自动登回上一个人的账号**（共用设备=账号泄漏） | 登出时 `localStorage.removeItem('sm_refresh_token')` + 清 `sm_messages/sm_sessionId`；并把「清凭据」抽成 `authApi.logout()` 单一入口 |
| C-5 | **P2** | `src/frontend/src/pages/PricingPage.js:11-16` | 三档套餐价格/权益写死在前端 | 以 `paymentApi.getPackages()` 为唯一来源 |
| C-6 | **P2** | `src/frontend/src/pages/AgentPage.js:1021` | 错误文案「加载失败，请检查后端是否启动」把开发语境暴露给终端用户 | 改用户向文案（交文案师） |
| C-7 | ✅ 稳健 | `src/frontend/src/components/ConfirmDialog.js` + `SettingsPage.js:88-104`、`ResearchWorkspace.js:820/1120/1163/1263/1431` | 「清除所有对话历史」有 `showConfirmDialog` 二次确认 + `variant:'danger'` | **勿动**（TopNav 登出却无确认，见 C-4 一并修） |

---

## 3. 逻辑冲突与状态

| ID | 严重度 | 位置 | 问题 | 修复方向 |
|---|---|---|---|---|
| S-1 | **P0** | `src/frontend/src/pages/AgentPage.js:86,88,161,167` | **全局遮罩泄漏**：`document.body.appendChild(overlay)` + `document.body.style.overflow='hidden'`，只有 confirm/cancel 两条路径复位。AgentPage **没有 `_cleanup`**，`router.js:188-190` 只对声明了 `_cleanup` 的页面做清理（全仓仅 2 处：`ResearchWorkspace.js:2414`、`SettingsPage.js:200`）→ 议题弹窗打开时点导航/后退，**新页面被残留遮罩盖住且无法滚动** | 所有 body 级 overlay 统一走 `mountOverlay()` 注册表，页面 `_cleanup` 里卸载；`overflow` 用 class 而非内联 |
| S-2 | **P0** | `src/frontend/src/pages/AgentPage.js:1056-1059` | **跨页延迟弹窗**：`setTimeout(async () => { const topics = await fetchTopics(); showTopicModal(...) })`，网络回来时用户已离开 → 弹窗在**别人页面**上弹出（叠加 S-1 的遮罩锁死） | 弹窗前校验 `state.currentPage === agentId`；或把「选议题」改为页面内联区块而非模态 |
| S-3 | **P1** | `src/frontend/src/pages/PricingPage.js:97-109` | **支付轮询泄漏**：`pollOrderStatus` 60 次 × 2s = 120s，无 `AbortController`、无 `_cleanup`；离开页面仍跑，成功后 `navigateTo('homepage')` 会把用户**从别的页面拽走** | 加 abort + 页面卸载即停；跳转前校验仍在 pricing |
| S-4 | **P1** | `src/frontend/src/pages/PricingPage.js:60-74` | 支付二维码弹窗 append 到 `document.body`，页面无 `_cleanup` → 导航后残留 | 同 S-1 |
| S-5 | **P1** | `src/frontend/src/app/store.js:46` + `store.js:68-75` | **`uploadedFiles` 从未被持久化**：`state.uploadedFiles` 初始读 `sm_uploads`，但 watch 列表 8 个 key 里**没有 `uploadedFiles`** → 上传的文献刷新即丢，而 `messages` 会持久化 → 用户认知「对话还在、文件没了」= 典型「逻辑冲突」 | 补 `watch('uploadedFiles', …)`；文件本该走服务端而不是 localStorage，需与后端约定 |
| S-6 | **P1** | `src/frontend/src/app/store.js:64-75` | **300ms debounce 丢写窗口**：除 `auth` 外全部状态延迟 300ms 落盘（`debouncedStore`），关标签页/切页期间最后 300ms 的 `messages` 写入丢失；`auth` 走同步（75-79）→ 两套语义。且 `messages` 整对象反复序列化，会话越长每次写入越贵 | `beforeunload` 强制 flush；`messages` 按会话 key 拆分存储 |
| S-7 | **P2** | `src/frontend/src/app/store.js:47` | `currentSessionId: storage.get('sm_sessionId', crypto.randomUUID())` —— 默认值**不落库**，未发消息前每次刷新换 UUID，会话 id 不稳定 | 初始化时若为空立即写回 |
| S-8 | **P2** | `src/frontend/src/pages/AgentPage.js:242` / `TopNav.js:41` | `state.currentAgent`、`state.disciplineName`、`state.researchTypeName` **未在 store 声明、未持久化**（Proxy 允许写，但刷新即丢）→ 写作工作台面包屑（`TopNav.js:41`）跨刷新丢失 | 在 store 声明并持久化，或改为路由 props |
| S-9 | **P2** | `src/frontend/src/pages/SettingsPage.js:145-160` vs `src/frontend/src/services/api.js:9-20` | 校验与真实约束不一致（见 §2 表格 `settings` 行）= 假成功 | 校验直接复用 `sanitizeApiBase`，跨源即报错并说明 |
| S-10 | ⚠️ 已实现，勿动 | `src/frontend/src/pages/AgentPage.js:698,749-753,706-739` | 并发/重复发送**有**防护：发送中禁用 input + sendBtn、`abortController` 可中断、6s 撤销条 `showUndoBar`；错误气泡带「重试」重填最后一条用户消息（`AgentPage.js:681-691`） | **保持**（这是全仓做得最好的交互细节） |
| S-11 | ⚠️ 已实现，勿动 | `src/frontend/src/services/api.js:52-98` | 401 单飞刷新状态机（`_isRefreshing` + `_refreshPromise` 复用），避免并发刷新风暴 | 结构**保留**，只修 C-4 的登出缺口 |
| S-12 | **P1** | `src/frontend/src/pages/ResearchWorkspace.js:158,317` | 内联 CSS 用了未定义 token `--rw-border`（`var(--rw-border, …)` 有 fallback，暂不出错）→ 说明「内联样式里散落的私有 token」已在失控边缘 | token 归口 `variables.css`，禁止页面内联私有变量 |
| S-13 | **P1** | `src/frontend/src/pages/ComputationalPage.js:9-17` | 主题→CodeMirror 映射只 4 套，7 套主题里 3 套（zen/eye-care/volcano）代码编辑器永远深色 | 补 3 条映射或统一用 CSS 变量驱动编辑器主题 |

### 3.1 7 套主题的 token 闭环（grep `data-theme` 实测）

| 主题块 | 定义变量数 | 与 :root 差异 | 结论 |
|---|---|---|---|
| `:root` 第二块（默认暗色） | **147** | 基线 | 全部 token 在暗色下成立 |
| `light` | 70 | 缺 `--chat-bubble-ai`、`--color-warning`、`--color-success` | **浅色主题下 AI 气泡、警告/成功色靠 root 继承 → 对比度崩（见 §5）** |
| `pure` | 71 | 缺 `--color-warning`、`--color-success`，有 `--chat-bubble-ai` | 同上（warning/success 继承琥珀/绿） |
| `warm` | 71 | 缺 `--color-warning`、`--color-success` | 同上 |
| `zen` | 77 | brand=amber=green=**#117C0D** | 语义塌陷（品牌/警告/成功同色） |
| `eye-care` | 77 | brand=amber=green=**#2D6A4F** | 同上 |
| `volcano-academic` | 77 | green=amber=**#F59E0B** | 成功=警告=品牌同色（`variables.css:625-633`） |

三个确定的 token 冲突（不是「感觉不一致」，是可复算的取值冲突）：

| ID | 严重度 | 位置 | 冲突 | 后果 |
|---|---|---|---|---|
| T-1 | **P1** | `src/frontend/src/styles/variables.css:65,244,321,396` | `--accent-amber: var(--accent-brand)` 是**别名**，而 `--accent-brand` 在深色=琥珀 `#F59E0B`、浅色=绿 `#3D6B4A`；zen/eye-care/volcano 又改成字面值（463/544/625） | 「琥珀色 Agent（研究员/外审专家）」在 light/pure/warm 下**变成绿色**；同一变量 4 套语义 |
| T-2 | **P1** | `src/frontend/src/styles/variables.css:625-633,463-471,544-552` | 深/浅两色板里 `--accent-green` 与 `--accent-amber`（或 brand）取同一 hex | 成功 toast / 研究中 chip / 品牌 CTA 全同色，**状态只能靠文字读，颜色失效** |
| T-3 | **P2** | `src/frontend/src/styles/variables.css` 各主题块 | `--color-warning`/`--color-success` 只在 root/zen/eye-care/volcano 定义，light/pure/warm 不覆盖 | 浅底上 warning `#F59E0B` = **2.15:1** |
| T-4 | **P2** | 全仓 token 扫描 | **65 个 token 定义但无人引用**（`--bp-*`/`--z-*`/`--gray-*`/`--green-*`/`--space-*`/`--icon-*`…），**4 个被引用却未定义**（`--accent-teal-dim` components.css:81,92 无 fallback→工科图标无底色；`--text-1/--text-2` poetry.css:152,166,189 无 fallback→诗歌图表文字用继承色） | 删死 token；补 4 个缺失定义 |

---

## 4. CSS 架构

| ID | 严重度 | 位置/口径 | 问题 | 修复方向 |
|---|---|---|---|---|
| X-1 | **P1** | 28 个 `@media` / 11 个断点值（`768px`×12、`1024px`×3、`900px`×2…） | 断点**全硬编码**，而 `--bp-sm/md/lg/xl` 四个 token 存在但用法上不可用（CSS 变量不能进 `@media`）→ 四个 token 是死 token、断点是散的 | 定 3 档（640/1024/1280）并写进 lint 约定；删 `--bp-*` |
| X-2 | **P1** | `grep z-index` 19 个值，`9999`×4、`10000`、`9998`、`1000`、`201`、`200`×3、`120`、`100`×3、`90`、`50`、`20`、`12`、`10`、`5`×2、`4`、`3`、`2`×2、`1`×13、`0`×4 | 无 z-index 阶梯，靠 9999 压制；`--z-modal/--z-toast/--z-overlay/--z-sidebar/--z-skip-link` 五个 token **全部未被引用**（与硬编码并存） | 建立 6 级阶梯（`base/content/dropdown/sticky/modal/toast`），硬编码进 lint 黑名单 |
| X-3 | **P1** | `.btn { padding: 8px 16px; line-height: 1.4; font-size: var(--text-sm)=0.8125rem }`（`components.css:125-132`） | 主按钮实际高度 ≈ **13px×1.4+16px = 34px < 44px**；`min-height: 36px` 出现 6 次 → 移动端点击目标普遍不达标（`min-height:44px` 只有 11 处） | `.btn` 全局 `min-height:44px`（桌面用 padding 折中），或至少 `min-height:40px` + `@media(max-width:768px)` 抬到 44 |
| X-4 | **P2** | `components.css` 内 `100vw` **6 处** / `overflow-x` 3 处（base 1、components 2、layout 1）/ `white-space:nowrap` 15 处 | `100vw` 在含滚动条的桌面端会**横向溢出**；`nowrap` 与中文长标题组合 → 溢出/被裁 | `100vw → 100%`；`nowrap` 只允许用于短标签 |
| X-5 | **P2** | 16 个重复选择器（如 `:root`×3、`.page.active`×2、`.chat-input`×3、`.agent-insight-panel`×2） | 后者覆盖前者，改一处不生效（典型「改了没用」的维护陷阱） | 合并同选择器块；CI 加重复选择器检查 |
| X-6 | **P2** | `!important` 18 处（base 7 / components 8 / pages 3） | 数量可控但已用于覆盖内联样式（`router.js:142-185` 直接写 opacity/transform，逼得 CSS 加 `!important`） | 用 class 驱动过渡，删除 `!important` |
| X-7 | **P2** | 内联样式 27 + 25 处 | AuthPage 一个页面 16 处 `style:`（`AuthPage.js:10-16` fieldIcon 用 `position:absolute` 内联等） → 主题切换/对比度修正时改不动 | 全部回落 class |
| X-8 | **P2** | `styles/*.css` 213,263 字节 / 未压缩 | 12 页应用 208 KB CSS，其中 `components.css` 120 KB（3726 行）单文件 | 按页拆分 + 只加载用到的（Vite 已支持按 import 分 CSS，需改成组件级 import） |
| X-9 | **P3/观察** | `components.css:3419` 等 | `--chat-bubble-ai` 在 root/light 无定义，靠 `var(--chat-bubble-ai, #1A1A1A)` 兜底 → **浅色主题上落一个深色气泡** | 补 light/root 定义 |

---

## 5. 可访问性

| ID | 严重度 | 位置 | 问题 | 修复方向 |
|---|---|---|---|---|
| A-1 | **P1** | `grep -c ":focus-visible"` → base 4 / components 4 / **pages 0 / layout 0 / poetry 0** | `:focus-visible` 只有 8 处，`pages.css`（987 行）**零覆盖**；而 `:focus`（非 visible）有 13 处 → 键盘用户在很多控件上看不到焦点 | 全局 `*:focus-visible { outline: 2px solid var(--accent-brand); outline-offset: 2px }`，逐页补关键控件 |
| A-2 | **P1** | `src/frontend/src/components/Onboarding.js:162,201-203` | 引导弹窗**无焦点陷阱**：只加 `role="dialog" aria-modal="true"`，无初始 focus、无 Tab 循环、无焦点归还；ESC 监听绑在 `overlayEl` 自身，焦点在 `body` 时收不到 | focus trap 标准三件套（初始 focus / Tab 循环 / 关闭归还）+ `document` 级 ESC |
| A-3 | **P1** | `App.js:39-47` + `Onboarding.js:14-75` | 引导在 **landing 首屏 500ms 后**自动遮住整屏（`setTimeout(maybeOnboarding,500)`，`hashchange` 后 600ms 再来一次）；只在 `auth` 页跳过 | 首访只在 `homepage` 触发；landing 永不弹；`hashchange` 不重弹 |
| A-4 | **P1** | `src/frontend/src/pages/AuthPage.js:53-63,68-78` | 邮箱/密码/验证码输入**只有 placeholder，无 `<label>`、无 `aria-label`**（读屏与自动填充双输） | 加 `<label for>` 或 `aria-label`；错误用 `aria-describedby` 关联 |
| A-5 | **P1** | 对照度实测（WCAG 相对亮度公式） | 11 组 FAIL，见下表 | token 层修，不要在页面里打补丁 |
| A-6 | **P2** | `grep -c "prefers-reduced-motion"` → **仅 3 处**（base:290 / pages:938 reduce、poetry:238 no-preference）；`@keyframes` **25 个**、`animation` 属性 **40 处** | 25 个关键帧动画只有 3 处做了降级；`App.js:10-22` 还额外注入 3 个常驻浮动球（`ambient-orb`） | 全局 `@media (prefers-reduced-motion: reduce) { *,*::before,*::after { animation-duration:.01ms!important; transition-duration:.01ms!important } }` |
| A-7 | **P2** | `grep -c "aria-live"` → 仅 6 文件（AgentPage 1、AuthPage 1、WritingWorkspace 2、ConfirmDialog 1、TaskStream 2、WorkspaceStates 1） | 全仓 12 个异步状态点只有 6 处播报；`showToast` 是唯一全局通道 | toast 容器常驻 `aria-live="polite" role="status"`，不要每次新建节点 |
| A-8 | **P1** | `variables.css` 中 `--chat-bubble-user`/`--chat-bubble-ai` 语义气泡 + 主题 T-2 | **仅用颜色表达状态**：`status-chip-success`（「研究中」）、`accent-amber/teal/...` 区分 Agent 身份、`discipline-icon` 底色 —— 在 zen/eye-care/volcano 三个主题里这些颜色**互相同色**（T-2）→ 状态不可辨 | 颜色 + 图标/文字双编码（`aria-label` 已有一部分，补图标） |
| A-9 | **P2** | `src/frontend/src/pages/LandingPage.js:49-62` | 主题色块按钮只有 `title`，无 `aria-label`/`aria-pressed`（对比：SettingsPage 有，`SettingsPage.js:62-74`） | 复用 Settings 的写法 |
| A-10 | ✅ 稳健 | `router.js` + `TopNav.js:89-98` | 有 skip-link、`#main-content tabindex="-1"`、404/PageError 用 `role`/语义标题 | **勿动** |

### 5.1 对比度实测（WCAG AA 正文 4.5:1）

| 主题 | 前景/背景 | 比值 | 判定 |
|---|---|---|---|
| dark | `--text-secondary #8E98A2` / `--bg-card #1A1F26` | **6.46** | PASS |
| dark | `--accent-red #D05A52` / `#1A1F26` | **4.15** | **FAIL**（聊天里的错误文字） |
| dark | `--accent-green #3FB950` / `#1A1F26` | 6.52 | PASS |
| light | `--text-secondary #5A5650` / `#FFFFFF` | 6.35 | PASS |
| light | `--text-tertiary #8A8478` / `#FFFFFF` | **3.72** | **FAIL**（辅助说明/时间戳） |
| light | `--color-warning #F59E0B` / `#FFFFFF` | **2.15** | **FAIL** |
| light | `--accent-green #3D8B40` / `#FFFFFF` | **4.23** | **FAIL**（边缘） |
| pure | `--text-tertiary #9CA3AF` / `#FFFFFF` | **2.54** | **FAIL** |
| warm | `--text-secondary #8B6F47` / `--bg-base #F5E0C8` | **3.67** | **FAIL** |
| warm | `--color-warning #F59E0B` / `--bg-card #FFFAF5` | **2.07** | **FAIL** |
| warm | `--text-tertiary #B0987A` / `#FFFAF5` | **2.66** | **FAIL** |
| zen | `--color-warning #FAC75E` / `--bg-base #EFEEE5` | **1.35** | **FAIL（全仓最差）** |
| zen | `#FFFFFF` / `--accent-brand #117C0D` | 5.37 | PASS |
| eye-care | `--text-secondary #4A6B50` / `--bg-base #B8E0BE` | **4.11** | **FAIL** |
| volcano | `--text-tertiary #6A7488` / `--bg-card #111729` | **3.79** | **FAIL** |
| volcano | `--text-secondary #8E98A2` / `#111729` | 6.93 | PASS |

---

## 6. 性能

| ID | 严重度 | 位置/口径 | 问题 | 修复方向 |
|---|---|---|---|---|
| P-1 | **P1** | `src/frontend/index.html:20-29` | **CodeMirror 走 jsdelivr CDN**：5 个 CSS + 4 个 JS 全在 `<head>`、**无 `defer`/`async`** → 弱网/内网/离线环境下**首屏解析被外部域名阻塞**（这正是「打开很慢/白屏」的典型单点故障），且只要计算社科页在别的内网环境打开就整体不可用 | 改为本地依赖 + Vite 打包（`codemirror` 5.65.16 进 dependencies），或至少 `defer` + `onerror` 降级为 `<textarea>` |
| P-2 | **P1** | `src/frontend/src/styles/base.css:2-50`（7 个 `@font-face`，`font-display: swap`）；`index.html:12` 只有 `preconnect /api` | **7 个 woff2（160 KB）无 preload、无 subset**；`Source Serif 4` 3 个字重只在标题用 → 首屏必然 FOUT + 62 KB 浪费 | 标题字体 `preload` 只预载 1 个字重；正文 Inter 400/500 预载；考虑 `unicode-range` 子集化 |
| P-3 | **P2** | 12 页全部 `import(...)` 懒加载（`router.js:39-61`）✅ 但 `index.html` 仅 1 个 `module script`、无 `modulepreload` | 页面切换靠运行时动态 import，首跳每次多一次 RTT（弱网明显） | 给 `homepage`/`agent` 加 `<link rel="modulepreload">` 或路由预取 |
| P-4 | **P2** | 25 个 `@keyframes` / 40 处 `animation`；`App.js:10-22` 常驻 3 个浮动球 | 常驻动画（ambient orb）会持续触发合成/重绘；`transition: width 0.5s`×2、`max-height`×2、`top` 等**触发 layout** 的属性有 6 处 | 常驻动画限定 `transform/opacity`；宽度/高度过渡改 `scaleX`/`clip-path` |
| P-5 | **P2** | 零图片/零视频资产（`find` 实测 0） | 无图片优化空间，但也说明**首屏完全靠 CSS 装饰**——观感「空/廉价」不是加载慢，是缺视觉资产（归属设计，非性能） | 见 §7 |
| P-6 | ✅ 稳健 | 无 `console.log` 残留、无 `alert()`、无 `TODO/FIXME/HACK`、`dist` 未提交 | 代码卫生良好 | **勿动** |

---

## 7. 对用户判断的反思：证据归属

用户原话拆成 5 条，逐条判定「代码能否证明」：

| 用户判断 | 代码证据 | 归属 | 我的结论 |
|---|---|---|---|
| 「前端设计一团糟」 | 部分：3 份主题清单、5 个断点值、19 个 z-index、65 个死 token、内联 52 处 | **架构有据（P1）**，但「一团糟」的**观感**来自视觉层，代码只能给出「系统性混乱」的证据，不能替代设计评审 | 归代码（架构）+ 设计（观感），**建议双方各出一半** |
| 「用户根本不知道如何使用」 | **强证据**：landing 无登录入口（IA-11）；Homepage 首屏同时是宣传+功能+学科入口（§1.2）；引导弹窗 500ms 遮挡首屏且在 landing 就弹（A-3）；Computational 预填示例代码造成「已有项目」错觉（§2）；点「新建项目」只是回首页（C-3） | **归属：IA + 文案 + 设计三方**。代码侧硬伤是：无登录入口、无角色化首屏、引导时机错误 | **有代码证据，且是本次最该修的一类** |
| 「逻辑冲突」 | **强证据**：S-1/S-2 遮罩与延迟弹窗跨页、S-3 轮询抢跳、S-5 上传文件不持久化而对话持久化、S-6 debounce 丢写、C-4 登出被 refresh 复活、T-1 amber 别名在浅色变绿 | **归属：代码**（100%） | **完全成立**，其中 C-4 是安全级 |
| 「页面呈现不完整」 | **强证据**：五态矩阵里 8 个 Agent 路由 + writing + computational + settings 全部 0 权限态；ResearchTypePage 空态缺失；PricingPage 无加载骨架；Computational 无空态但有占位填充 | **归属：代码为主**，但「留白/空荡」的视觉观感归设计 | 成立；但要区分「没实现状态」与「实现了但不好看」 |
| 「文字被压缩」 | 只能给约束：`white-space:nowrap` 15 处、`font-size` 出现 **10px**×2、**9px**×1、**11px**×7、**12px**×11；`--text-xs: 0.75rem`、`--text-sm: 0.8125rem` 偏小；`min-height:44px` 仅 11 处 | **归属：设计（排版）+ 文案（长度）**。代码侧可证「有 9–12px 字样与 15 处 nowrap」，但**是否压缩**必须由设计/截图判定 | **不越界**：这是设计师的结论域 |
| 「信息密度过大」 | 只能给结构证据：Homepage 129 行内塞 6 个功能卡 + 双工具条 + 版本页脚（`HomePage.js:64-112`）；AgentPage 三栏 + 侧栏 4 个 tab（`AgentPage.js:211-260`） | **归属：设计（布局密度）+ 文案（字数）** | **不越界**：代码只报「结构堆叠点」，不判密度 |

### 7.1 「不要动」的稳健部分（明确建议保留）

| 项 | 位置 | 理由 |
|---|---|---|
| 404 与 PageError 的边界 | `src/frontend/src/app/router.js:20-36` | 注释与实现一致：「地址错」与「渲染错」分开，各自有重试/返回；这是全仓最正确的一处错误设计 |
| 全局错误总线 + 单飞 token 刷新 | `src/frontend/src/services/api.js:48-98,132-166` | 无重复刷新风暴，401 自动重试原请求；只缺登出清 refresh（C-4） |
| `workspace 五态组件` | `src/frontend/src/components/research/WorkspaceStates.js:60-205` | Loading/Unauthorized/Error/Capability 四件套齐全，文案克制（「页面也不会假装成功」），**可作为其它页面的模板** |
| Agent 发送交互 | `src/frontend/src/pages/AgentPage.js:698-753` | 禁用 + abort + 撤销条 + 重试，完整 |
| 同源 apiBase 白名单 | `src/frontend/src/services/api.js:9-20` | 有注释说明历史事故（旧域名残留导致「后端未启动」），是正确的防御；**不要为了「高级设置」放开** |
| 骨架/降级兜底 | `src/frontend/src/main.js:23-63` | 后端探活 + 8s 重试 + `role="status"` 离线横幅，含「立即重试/关闭」 |
| 体裁与代码卫生 | 无 `console.log`/`alert`/TODO | 不要为了修 UI 引入调试残留 |

---

## 8. 团队交接

### 8.1 给设计师的 3 条必须遵守的实现约束

1. **性能约束（硬）**：`src/frontend/index.html:20-29` 的 CodeMirror 仍走外部 CDN。**任何新增页面/弹层都不得依赖网络字体或 CDN 资源渲染首屏**；视觉稿里凡是「大图 hero」必须给出**纯 CSS/内联 SVG 降级方案**（全仓位图资产为 0，`find` 实测）。同时：`--text-xs(0.75rem)/--text-sm(0.8125rem)` 是现有基线，**设计稿最小正文不小于 0.8125rem、最小标签不小于 0.75rem**，禁止再出现 9px/10px（现有 CSS 里 9px×1、10px×2、11px×7 已是历史债，不要新增）。
2. **降级约束（硬）**：7 套主题里 **zen / eye-care / volcano-academic 的品牌色=警告色=成功色（`variables.css:463/544/625`）**，`--accent-amber` 还是 `--accent-brand` 的别名（`variables.css:65`），「琥珀 Agent」在浅色主题会变绿。**设计稿必须做到「颜色 + 图标或文字」双编码**，任何状态/身份只靠色相区分都不予通过；对比度按 §5.1 那张表逐格自检（zen 的 warning 只有 **1.35:1**）。
3. **状态约束（硬）**：页面必须按 §2 的五态矩阵出图——**至少为 Agent 页（8 路由共用）、写作工作台、计算社科补「加载 / 空 / 错误+重试 / 未登录」四张图**；未登录态必须给出「登录后会回到原页」的视觉表达（对应 IA-4）。禁止用「占位示例数据」填满空态（`ComputationalPage.js:21-46` 的预填示例代码即反例）。

### 8.2 给文案师的 3 条 i18n 与错误提示硬约束

1. **文案源单一（i18n 前提）**：同一事实现存 3 套中文标签（主题：`LandingPage.js:9-18`「深色星空/雅黄麻纸」vs `TopNav.js:173-181` vs `SettingsPage.js:47-55`「学术暖暗色/温润纸米色」）；学科/Agent 名称也在 `constants.js` 与各页面各写一份。**所有用户可见名称必须先收敛到 `src/frontend/src/utils/constants.js` 一张表，页面只引用 key，不写字面量**，否则翻译时必然 3 份漂移。
2. **错误提示三段式（禁止开发语境）**：现网已有反面样例——`AgentPage.js:1021`「加载失败，请检查后端是否启动」、`TopNav.js:167`「全局搜索功能即将上线」、`WorkspaceStates.js:68-97` 属正面样例。**每条错误必须写成「发生了什么 → 你的数据怎么样 → 你可以做什么」**，不得出现「后端/接口/CDN/服务未启动」等实现词；`src/frontend/src/main.js:18` 已有这条原则，把它变成 checklist。
3. **数字与状态不可夸大（合规）**：`LandingPage.js:96-136` 写「CNKI / WoS / Scopus / PubMed 已连接」、`LandingPage.js` mockup 里出现「96 综合评分」等，属未实现能力的陈述（代码里没有对应集成）。**irreversible/status 类文案（已连接、已到账、已保存、已同步）必须与代码里的真实写入点一一对应**（参考 `WritingWorkspace.js:442-452` 的「云端保存失败，草稿已保存在本机」这种可验证写法）；涉及计费的提示必须写明「到账延迟」与「退款路径」。

---

## 附录 A：本报告引用但未展开的次要问题

| 位置 | 说明 | 严重度 |
|---|---|---|
| `src/frontend/src/pages/AuthPage.js:150-157` | 用裸 `fetch('/api/v1/auth/email-capability')` 绕过 `api.js` 封装（不走 baseUrl/TUNNEL_HEADERS/错误总线） | P2 |
| `src/frontend/src/pages/AuthPage.js:263-270` | 登录成功后自己写 4 个 localStorage key，与 `store.js:76-79`、`api.js:78-89` 形成**第三处凭据写入点** | P2 |
| `src/frontend/src/components/TopNav.js:270-324` | 用户区直接读 localStorage 而非 store，绕开订阅 | P2 |
| `src/frontend/src/utils/storage.js` | `remove` 无 try/catch、`clear()` 直接 `localStorage.clear()`（会清掉其它 key） | P2 |
| `src/frontend/src/pages/AgentPage.js:1052` | `existingTopic` 取了不用（死变量） | P3 |
| `src/frontend/src/components/Onboarding.js:14-75` | 文案与实现漂移：「三个学科」（实 4 个）、「五位 Agent」（实 6 个）、「4 种主题」（实 7 套） | P2（交文案师） |
| `src/frontend/src/components/Onboarding.js:214-220` | `resetOnboarding` 用裸 `localStorage.removeItem` 而非 storage util | P3 |
| `src/frontend/src/router` 全局 | 无 `beforeunload` 强制 flush debounce | P2（见 S-6） |

## 附录 B：复算脚本口径

```bash
# token 闭环
python -c "解析 styles/*.css 的 --x: 定义集合 vs 全仓 var(--x) 引用集合，求差"
# 对比度
python -c "对 16 组 (fg,bg) 计算 WCAG 相对亮度与比值"
# 主题覆盖
python -c "按 :root/[data-theme=] 花括号分块，逐块统计变量名集合"
# 其余均为 grep -c / grep -hoE / sort|uniq -c 统计（命令见 §0 表）
```
