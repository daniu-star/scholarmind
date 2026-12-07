# M3 验收记录 · 入口、状态与移动端

日期：2026-12-04 18:20
范围：`src/frontend`（7 个文件）+ 文档
对照：`roadmap.md` M3（功能补齐 10.5 人日）、`issues.md` P0-05 / P0-08 / P0-09 / P1-09 / P1-10

## 一、改了什么

| # | 问题 | 改法 | 文件 |
|---|---|---|---|
| 1 | 研究工作区 8 步流程只有装饰性进度条，用户不知道下一步在哪 | 步骤条改为 `<button>` 导航；新增 `STEP_TARGETS` + `jumpToStep()`（滚动到区块、加 900ms 高亮、聚焦首个控件）；header 新增「下一步」主按钮，按 `currentStep()` 更新文案，只导航不触发任务 | `src/frontend/src/pages/ResearchWorkspace.js` |
| 2 | 8 个 Agent 路由未登录时不拦截，能直接看到对话输入区 | `AgentPage()` 开头加门禁，未登录返回 `renderAgentGate()`；门禁含 Agent 名、标题、三条权益、登录/返回首页；登录按钮把当前 hash 写进 `sm_after_login` | `src/frontend/src/pages/AgentPage.js` |
| 3 | 登录成功一律跳首页，用户回不到刚才要去的页面 | 读 `sm_after_login` 跳回原路由，无则回 homepage | `src/frontend/src/pages/AuthPage.js` |
| 4 | `custom-agent` / `asset-collector` 两个路由零入边，只能手输 hash | 准备度页 agent 网格下新增「自定义 Agent / 素材收集师」两卡；首页底部工具栏加「素材收集师」 | `src/frontend/src/pages/ReadinessPage.js`、`HomePage.js` |
| 5 | ≤430px 时顶部导航把页面撑宽 67px，22/23 页横向滚动 | `layout.css` 新增 `@media (max-width:430px)`：面包屑隐藏、新建/任务按钮图标化、升级按钮与用户徽章隐藏、`nav-icon-btn` 34px、页面左右内距 16px | `src/frontend/src/styles/layout.css` |
| 6 | 登录页 3 处中文 11.8–13.1px | `.82rem / .8rem / .74rem` 全部改 `var(--text-sm)` | `src/frontend/src/pages/AuthPage.js` |
| 7 | 议题接口失败只写 console，用户以为「没有议题」 | 补 `showToast('在线议题暂时不可用，已改用示例议题','info')` | `src/frontend/src/pages/AgentPage.js` |
| 8 | 门禁卡与两处新入口没有样式 | `components.css` 补 8 条 `.agent-gate-*`；复用既有 token | `src/frontend/src/styles/components.css` |

## 二、验证

| 项 | 脚本 | 结果 |
|---|---|---|
| 门禁生效 | `tmp/m3/check.mjs` | 未登录 `#researcher`：`.agent-gate-card` 存在、标题「这个对话需要登录」、`#inputDialog` 与 `.chat-input` **均不存在**；点登录 → `hash=#auth`、`sm_after_login="#researcher"` |
| 工作区导航 | 同上 | 步骤条 8 个且 `tagName=BUTTON`；7 个锚点 id 全部存在；「下一步」= 「上传文档」；点第 5 步后 `#rw-sec-findings` `inView=true` |
| 新入口 | `tmp/m3/entries.mjs` | 准备度页 8 个 Agent 卡（含新增 2 个）；点「素材收集师」→ `#asset-collector`、标题「素材收集师 · ScholarMind」、右侧 tabs = 任务/资料/协作/素材；首页工具栏 = 外审专家 / 素材收集师 / 论文工作台，点击同样跳 `#asset-collector` |
| 390px 全站 | `tmp/m3/mobile.mjs`（23 路由） | 修复前 **22 页溢出，scrollWidth=457**；修复后 **0 页溢出**；中文 <14px 从 auth 3 + research 1 → **全部 0** |
| 1440 / 768 | `tmp/m3/desk.mjs`（46 页·次） | 46/46 无横向溢出、中文 <14px = 0、无 404 |
| 四态 | `tmp/m3/states.mjs` | 未登录：「需要登录后才能使用研究工作区」+「去登录」；401 同左；断网：「研究工作区没加载出来 / 暂时连接不上服务，正在自动重试」+「重新加载」「去登录」；慢网：`LoadingState`（正在读取研究域能力与项目…） |
| 断网全站 | `tmp/m3/offline.mjs`（11 页） | 全部弹出「服务连接中断，正在自动重试… 立即重试 ✕」顶部横幅，无空白页、无卡死加载 |
| 路由回归 | `tmp/s0/routes.mjs` | **23/23 OK**，无 404 标题，`#external-reviewer` 入口点开正常，failures none |
| 后端回归 | `pytest src/backend/tests/test_routers -q` | **55 passed, 1 warning in 86.85s** |

截图：`shots-m3/{research,readiness,homepage}-{desk,mob}.png`、`shots-m3/gate-desk.png`。

## 三、与 roadmap 的偏差

1. **「下一步」按钮只导航、不执行。** roadmap 写的是「一键推进」，但自动触发全文诊断会直接产生服务端费用，用户没有确认环节。改为滚动 + 高亮 + 聚焦，把决定权留给用户。
2. **诊断报告 / 提案 diff 的入口化没有重做布局。** 二者已在工作区主列内（`#rw-sec-findings` / `#rw-sec-proposal`），真问题是「找不到」，用步骤条锚点解决；没有按原计划把它们塞进独立 tab —— 那会让 8 步流程变成 8 个 tab，重蹈 PRD 判过的「信息架构碎片化」。
3. **移动端只做到 430px 不溢出 + 无小字。** 折叠为汉堡菜单、表格横向滚动容器、聊天面板抽屉这些留到 M4；本轮目标是「不再横向滚动」这一条硬指标。

## 四、遗留（M4）

- `P0-05` 埋点接回、`P0-09` 备份与 readyz 真检查、serverless 执行路径与 celery beat 迁移（均属后端，本阶段未动）。
- 视觉回归依赖人工目视：本机 vision 端点 402（余额不足），所有判断均为脚本可测量指标（字号、对比度、溢出、状态文案），未做主观观感判定。
- `plan.md` 与 `issues.md` 中「上传入口缺失」一条已在 M2 复核撤销（`DocumentUpload.js:80-84` 本就存在），此处不再重复。
