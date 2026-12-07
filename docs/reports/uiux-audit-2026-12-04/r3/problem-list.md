# 问题清单（全 39 条 · plan.md §2 的完整版）

> 用途：plan.md 只保留决定排期的 22 条，这里是全表。行号均为 `sed` 实读。优先级：**P0** 页面不完整/操作错乱、**P1** 不知道怎么用、**P2** 不好看。

### A 组 · 基底与材质（P2 · 好看）

| # | 问题 | 证据 | 处置 |
| --- | --- | --- | --- |
| A1 | zen 基底=卡片同色，层级 1.00:1 | `variables.css:452,454` | 纸 4 档明度阶梯（§3.1） |
| A2 | 品牌色七套各不相同，雅黄被绿替换 | zen `--accent-brand:#117C0D`；dark `#F59E0B` | 全站唯一朱砂 `#9E3B2E` + 金 `#A67C38` 只做填充 |
| A3 | 主题入口 4 处、真正可用的 1 处 | `TopNav.js:173-181` / `SettingsPage.js:47-54` / `Onboarding.js:69`（称 4 种）/ `LandingPage.js:9-17`（7 chip）；`zen:451`、`eye-care:532`、`volcano-academic:613` 各只 1 处覆盖 | 删 5 套，保留纸本 + 墨纸夜间 |
| A4 | 无中文字族 | `variables.css:136-137`；`public/fonts/` 仅 7 个拉丁 woff2 | 自托管：思源宋体、Noto Sans SC、Inter、霞鹜文楷；子集化（§3.9） |
| A5 | 材质为零，装饰泛滥 | `backdrop-filter` 8（5 处在顶栏/输入区）、`box-shadow` 92、`gradient` 127 处、硬编码 hex 396 处 | 2 件 CSS 材质（<1.5KB）+ 两档内高光；删渐变与硬编码色 |
| A6 | 光晕与内容无关、且与品牌色冲突 | `base.css:168-246`、`base.css:297` 某个断点直接 `display:none` | 全站只留 2 处光，且与内容同侧 |
| A7 | 中文字距被压 | `variables.css:156 --tracking-tight:-0.015em` | 中文 0~+0.04em，禁负值 |

### B 组 · 模块与入口（P1 · 不会用；B9/B10 是 P0）

| # | 问题 | 证据 | 处置 |
| --- | --- | --- | --- |
| B1 | **首页无「继续/最近/主助手」入口** | `HomePage.js` 全 129 行，仅学科卡 + 六特性 + 两工具卡 | 首页重构为「三入口」：继续上次 / 新建课题 / 打开课题列表（§4.1） |
| B2 | 学科 → 研究类型 → 准备度 → Agent 四跳无进度与返回 | `router.js:44-74`；`ReadinessPage.js:35` 问句 | 面包屑 + 步骤条（与 `rw-step` 同源）+ 可回退 |
| B3 | 8 条 agent 路由无权限门、无 agentId 语义 | `grep isAuthenticated` 仅 Research 2 处 + Auth 1 处 | 统一 `requireAuth` 门 + AgentPage 显式 `agentId` |
| B4 | 研究域四态存在但只在 Research 页生效 | `WorkspaceStates.js:60/68/99/133` | 四态提升为全局组件契约（§3.7） |
| B5 | 三对话框职责重叠、两套「当前项目」 | `PaperWorkbenchDialog.js:33` 活；`PaperGenerationDialog.js:21` 与 `PaperReviewDialog.js:20` 各 0 调用；`AgentPage.js:211-256` vs `ProjectList.js:6` | 三合一；项目面板统一到 ProjectList |
| B6 | 两处导出、两处跑代码 | `WritingWorkspace.js:289/312` vs `researchApi:373/379`；`ComputationalPage.js:347` vs `researchApi:285` | 统一走 `syncExport` 与任务流 |
| B7 | 登录后固定回 homepage、支付成功把用户拽走 | `ResearchWorkspace.js:1834`、`AuthPage.js` 成功分支、`PricingPage.js:97-109` | 带 `redirect`；轮询绑 AbortController + 页面存活判断 |
| B8 | 入口地图缺失 | 见 §5 | 新增 `docs/ia-map.md`（**不做站内页**，见 §6 S4-3） |
| B9 | 外审专家入口 404 | `AGENTS.external_reviewer.id` 下划线 vs 路由键 `external-reviewer`；`ReadinessPage.js:82` → `router.js:110` | 统一 id；用 V14 卡住 |
| B10 | `research` 页零入边 | `grep 「navigateTo('research')」` = 0 | 首页「继续上次」与四章完成态落此页 |
| B11 | 「继续上次」依赖的字段不存在 | `store.state.currentProject` 全仓 0 命中 | 新增 `store.state.lastProjectId`（S0-7） |

### C 组 · 文字与语域（P2 · 好看）

| # | 问题 | 证据 | 处置 |
| --- | --- | --- | --- |
| C1 | 问句当标题 | `ReadinessPage.js:35`「你目前处于研究的哪个阶段？」、`AgentPage.js:60`「请问您对何议题感兴趣？」、原型 `2:106/2:108` | 全部陈述化；仅保留 5 处「后果确认」问句白名单 |
| C2 | 把用户当傻子的解释 | `ResearchWorkspace.js:2182`「页面不会在看空列表时伪造示例数据」、`AgentPage.js:410/422/929` 同一 `meta.role` 渲染两次、`ComputationalPage.js:160-164` 长自我介绍 | 删解释，只留事实 + 动作 |
| C3 | 工程词泄漏 | `AgentPage.js:884` uvicorn 命令、`ComputationalPage.js:412` `CODE_EXECUTION_ENABLED`、`ResearchWorkspace.js:2122`「任务在服务端执行」 | 换用户后果（§3.5 词表） |
| C4 | 术语三套并存 | 对话/会话/聊天、助手/智能体/Agent、项目/课题、Flash/Pro/快速/深度、诊断项/疑点 | 五词换血 + 常量表 |
| C5 | 数字与承诺打架 | 学科 3 vs 4、图表 11 vs 12、主题 4 vs 7；`LandingPage.js:130`「达到 CSSCI 顶刊发表水平」、`LandingPage.js:134-135` 硬编码 96 分环 | 删不可证伪承诺；一处数字只有一个来源 |
| C6 | 全站字号挤在 12–13px | `--text-sm 13px` 86 次、`--text-xs 12px` 60 次、`--text-base 15px` 仅 34 次；settings 页 91% 文本 ≤13px、computational 98% | 字阶改 8 档（§3.2） |

### D 组 · 布局与栅格（P2 · 好看）

| # | 问题 | 证据 | 处置 |
| --- | --- | --- | --- |
| D1 | 没有栅格，全靠 flex 挤 | 12 栏不存在；`padding:0 24px` 随处 | 1440 / 外边距 64 / 12×80 + 沟 32 |
| D2 | 内页固定一屏不滚动 | body.scrollHeight：engineering 900、researcher 909、writing/research 913 | 内页允许滚动；一屏只放一屏该放的东西 |
| D3 | 同一层级三处重复 | `2:33` + `2:58` + `2:221` | 只留装订轨 96px |
| D4 | 阅读版心与边注失衡 | 屏 03 边注列实测 460px、字号 12px（`2:192-194`） | 边注 200px / 14px / 每段 ≤18 字；正文 640 |
| D5 | 图标模板化 | 48px 圆角方块 + dim 底，5 处（`components.css:15-20`） | 40px 无底色 + 1px 细框 + 20px 线稿图标 |
| D6 | 卡片圆角 12/28/20px 随机 | `components.css:2-14` `.card` 12px、`.landing-card` 28px | 只留 4/6/10 |
| D7 | 整帧大色块当纸 | `2:165` 整帧 #F6F2E7，无桌面/纸边/页码/行号 | 纸页浮在桌面上（§3.6） |
| D8 | 行高与基线不成体系 | 8 档行高乘积 63.84/47.6/33.6/31.5/30.4/24.5/19.6/16.8，无一是 8 的倍数 | 行高改 px 且全为 8 的倍数（§3.2） |

### E 组 · 交互状态与工程债（P0 · 页面不完整，S0 全部修完）

| # | 缺陷 | 证据 | 性质 |
| --- | --- | --- | --- |
| E1 | 遮罩挂 `body` 无 `_cleanup` | `AgentPage.js:86` `appendChild`、`:88` `overflow='hidden'`，仅 `:161/:167` 复位；唯一清理点 `router.js:188-190` | 切页残留遮罩、无法滚动 = 「页面不完整」 |
| E2 | `setTimeout` 跨页弹窗 | `AgentPage.js:1056-1059` | 弹窗在别的页面弹出 |
| E3 | 登出漏删 `sm_refresh_token`，且刷新后回写 `isAuthenticated=true` | `TopNav.js:299-306`；`api.js:85-89` / `:91-95` | 登出后又「自动登录」 |
| E4 | 支付轮询 60×2s 无 abort | `PricingPage.js:97-109` | 用户在别的页面被拽回首页 |
| E5 | 标题三重后缀 | `router.js:117` `route.title + ' · ScholarMind'`，而 `homepage.title` 已是「ScholarMind · 工作台」 | 观感廉价 |
| E6 | 上传文件不持久化 | `store.js:46` 有 `uploadedFiles`，`:68-75` 八个 watch 无它 | 刷新丢资料 |
| E7 | CodeMirror 9 个外链无 defer、依赖 jsdelivr | `index.html:20-29` | 内网/弱网白屏（AT-048 自托管要求） |
| E8 | 死代码 421 行 | `PaperGenerationDialog.js`(171)、`PaperReviewDialog.js`(156)、`paymentApi.js:4`、`constants.js:101/110/116`、`store.js:48`、65 个死 token | 零风险收益 |
| E9 | 未定义 token 致透明 | `components.css:81,92` `var(--accent-teal-dim)` 无 fallback | 删 token 前必须 grep |

---
