# S0 止血 · 执行与验证记录（2026-12-04）

> 范围：plan.md §6 S0 阶段。只修功能与状态，不动视觉。验证环境：`python tmp/s0/serve.py 5174`（模拟 vite publicDir）+ Playwright 1440×900。

## 已完成 11 项

| # | 项 | 改动 | 验证 |
| --- | --- | --- | --- |
| 1 | 死代码 | 删 `components/PaperGenerationDialog.js`(171) + `PaperReviewDialog.js`(156)，删 `paymentApi.getPackages` | `grep -rn "showPaperGenerationDialog\|showPaperReviewDialog" src` = 0 |
| 2 | 遮罩残留 | `AgentPage.js` 导出 `closeActiveTopicDialog()`，`page._cleanup` 清定时器 + 关弹窗 | 进入 researcher 后弹窗 `#inputDialog` 出现、`body.overflow=hidden`；跳到 about 后弹窗消失、overflow 复位、可滚动 |
| 3 | 登出竞态 | `TopNav.js` 登出补删 `sm_refresh_token`、清 `messages/currentSessionId/lastProjectId`；`api.js` 刷新前用 `sm_refresh_token` 比对，会话已失效即丢弃结果，失败分支同时复位 `state.auth` | 代码路径审阅（无后端，无法端到端） |
| 4 | 支付轮询空转 | `PricingPage.js` 增加 `pollCancelled` + `page._cleanup`，循环前后各判一次 | 代码路径审阅 |
| 5 | 标题三重后缀 | `router.js:116` 改为 `route.title.includes('ScholarMind') ? route.title : route.title + ' · ScholarMind'` | 22 条路由逐个读 `document.title`，全部单后缀（如「工科 · ScholarMind」「外审专家对话 · ScholarMind」） |
| 6 | landing 55% 不可见 | `LandingPage.js` 末尾接 `IntersectionObserver` + 2.5s 兜底，`page._cleanup` 断开 | 11 个 `.reveal` → 3.9s 时 11/11 `visible`，`opacity<0.9` 计数 0 |
| 7 | 上传不持久化 | `store.js` 补 `watch('uploadedFiles', …)` | 代码路径审阅 |
| 8 | 无「继续上次」 | `store.js` 增 `lastProjectId` + 持久化；`HomePage.js` 增唯一主 CTA「继续上次课题 / 开始一个课题」 | 首页渲染出按钮（文本随 `lastProjectId` 变化） |
| 9 | CodeMirror 阻塞首屏 | 10 个文件本地 vendor 到 `public/vendor/codemirror/`（460KB），新增 `utils/codeMirrorLoader.js` 按需注入，`index.html` 移除 10 条 CDN 外链；`CM_THEME_MAP` 补 zen/paper/eye-care | 计算页：`window.CodeMirror` 就绪、`.CodeMirror` 节点存在、CDN 请求 0、本地 vendor 请求 7 |
| 10 | 外审专家 404 | `ReadinessPage.js:82` `navigateTo(a.id)` → `a.id.replace(/_/g,'-')`（agentId 下划线 / 路由键连字符） | readiness 页点「外审专家」→ `#external-reviewer`，标题「外审专家对话」，非 404 |
| 11 | 22 路由可达 | — | 22/22 渲染非空、无 404 标题、无空白页（`kids=1`、`textLen>30`）；S3 新增 `asset-collector` 后复测 **23/23** |

## 未做（留给 S1 / 后续）

- 三个 P0 缺口入口化（上传 / 诊断报告 / 提案 diff 的显式入口与四态）：`WorkspaceStates`、`DocumentUpload`、`DiagnosisReport`、`RevisionDiff` 组件已在，但入口仍在 ResearchWorkspace 的隐式流程里，需要单独一轮 UI 改动。
- 8 条 agent 路由无权限门：属 P1，与「未登录四态」一起做。
- 控制台仍有 3–4 条 404：全部来自 `/api/v1/health` 探活（本环境无后端），非资源缺失。

## 变更面

`git diff --stat`：14 文件、+97 / −357 行（含 2 个文件删除 327 行）；新增 `src/frontend/public/vendor/`（10 文件 460KB）与 `utils/codeMirrorLoader.js`。`src/frontend/src/styles/*` 未动，视觉零变化。
