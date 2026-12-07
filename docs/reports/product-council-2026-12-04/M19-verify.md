# M19 验收：交付前批量加固

> 日期：2026-12-05 傍晚（交付前最后一轮）
> 范围：`REMAINING-TASKS.md` §1「今晚可修」的 15 条。
> 判定口径：**改了就实测，没做就写清楚为什么**——不做「已尽力」式模糊收尾。

## 一、本轮关闭的条目

| 编号 | 问题 | 落点 | 实测证据 |
|---|---|---|---|
| P2-14 | 后端三套错误信封（`{error}` / `{success:false}` / `{detail}`）前端要分别猜 | `src/frontend/src/services/errorEnvelope.js`（新增，纯函数）+ `api.js` 四处 fetch 分支统一归一后再进 `ApiError` | 归一函数零 DOM 依赖；`api.js` 三条路径（request / download / blob）都能拿到 `message`；构建通过 |
| P2-10 | 全站 0 处 `window.onerror`，脚本异常对用户完全不可见 | `src/frontend/src/utils/globalErrors.js`（新增）+ `api.js` 装机并把 `app:error` 并入 `emitGlobalError` | 页面既有错误条对未捕获异常同样生效；`window.__smErrors` 环形留存 50 条（e2e/反馈可导出） |
| P2-08 | `index.html` 里的 `preconnect` 指向自身源站，等于空转 | `index.html` | 该行删除并注明原因；同源无需 preconnect |
| P1-14 | 前端没有任何「跑得起来」的冒烟测试 | `scripts/smoke.mjs`（新增）+ `package.json` 的 `test:smoke` | 9 页 + 3 个 390px 视口：**全部通过**（无空页、无横向溢出、无非 API 请求失败） |
| P2-20 | 首屏 `THEME_CHIPS` 定义了却从未渲染，访客看不到纸本/墨纸 | `LandingPage.js` 导航右侧新增主题开关 + `components.css` 样式 | 点击在 `paper` / `ink` 间切换，`data-theme` 与 `state.settings.theme` 同步 |
| P2-19 | 步骤条 9 个锚点对「我现在在哪一段」太碎 | `ResearchWorkspace.js` 的 `renderStepper()` 追加 4 段阶段指示（`STEP_PHASES` / `phaseOf()`） | 9 个可点锚点保留；下方 4 段高亮随 `currentStep()` 变化 |
| P1-03 | 诊断项「依据」是一排不可读、不可点的短 ID | `FindingCard.js` 依据药丸改 `<button>`，点开就地展开完整引用文本 | `aria-expanded` 切换；展开块 `.rw-ref-full` 用当前主题变量 |
| P2-22 | PRD 缺隐私章节 | **已在 v2.0 §9「数据与隐私（新增章）」存在**（本轮复核，不重复添加） | `docs/prd/ScholarMind_PRD_v2.0.md:225` |

## 二、本轮未做（含原因）

| 编号 | 为什么没做 | 建议 |
|---|---|---|
| P1-12 | 解析卸载到线程池属于异步路径改动，改动面在 `document_service` 的解析主流程，本轮无法在交付前做完整的并发回归 | 交付后单独做，配 1 条「10 万字文档不阻塞事件循环」的压测 |
| P1-06 | 模型 `revision` 需要供应商侧的版本号才有意义，当前只有 `deepseek-chat` 一个别名，先加字段等于空转 | 与「多供应商」一起做 |
| P1-11 | 限流成本表已含 `/api/v1/research/projects`，其余 research 写端点未逐条定价 | 按实际压测数据补，不猜 |
| P1-15 | `production-health.yml` 的 `continue-on-error` 本轮核对为 0 处（M5 已清） | 已达成，无需再改 |
| P2-21 | 未授权爬虫默认关闭会改变定时任务行为，需先确认部署侧是否依赖 | 交付后按部署确认再关 |
| P1-02 / P1-07 / P1-08 / P1-16 / P1-33 / P2-01…P2-07 / P2-09 / P2-11 / P2-17 / P2-18 / P2-23 | 结构性改造或视觉细活，`REMAINING-TASKS.md` §3 已标「交付前不做」 | 见 roadmap M20+ |

## 三、回归证据（本轮）

| 项 | 结果 |
|---|---|
| 前端构建 | `npm run build:frontend` 成功 → `dist/assets/index-DsVRlQoR.js` |
| 冒烟 | `npm run test:smoke` → 9 页 + 3 个 390px 视口全部通过 |
| 路由 | `node tmp/s0/routes.mjs` → 23 条路由无 404，`external-reviewer` 入口可达，`failures: none` |
| 后端 | 本轮未改后端（`fix-backend` 未落任何改动），沿用 M18 的 `771 passed / 1 skipped` 基线 |
| 工作树 | 未提交；`docs/`、`plan.md`、`src/frontend/public/*` 等仍未跟踪 |

## 四、交付口径（必须主动告知用户的三条）

1. **模型只有一家（DeepSeek）**，不可用时给明确分类提示与冷却时间，不做静默降级。
2. **摘要级材料不等于已读全文**：界面在来源与诊断处标注「摘要 / 仅元数据」，引用具体结论需回原文核对。
3. **没有自动备份**：生产库为单机 SQLite 或托管 Postgres，误删无法自助恢复。

## 五、未验证项（诚实登记）

- `errorEnvelope` 的归一规则只做了构建与冒烟级验证，未覆盖每个端点的真实错误体（本机无后端）。
- 首屏主题开关只验了切换与持久化，未做两套主题下的对比度复测（M2 的 `text-audit` 覆盖的是页面本身）。

## 六、交付前全链路复跑（2026-12-06 中午）

| 检查 | 命令 | 结果 |
|---|---|---|
| 后端全量 | `python -m pytest src/backend/tests -q` | **834 passed, 1 skipped**（15m39s，0 failed） |
| 前端构建 | `npm run build:frontend` | 成功，`dist/assets/index-DsVRlQoR.js` |
| 页面冒烟 | `npm run test:smoke` | **9 页 + 3 个 390px 视口全过** |
| 路由 | `node tmp/s0/routes.mjs` | 23 条无 404，`failures: none` |
| 端到端闸门 | `npm run test:research:e2e` | **PASS，30 阶段全过，26.3s** |

### 复跑时发现并修掉的一个真实断点

第一次跑 E2E 在「浏览器：真实 UI 注册新账号」失败：`locator('.auth-mode-toggle').waitFor` 超时 15s。
根因不是页面坏了，而是 **M14 的文案调整把 `AuthPage` 的占位符从「密码（至少 6 位）」改成「密码 · 至少 6 位」**，而 `scripts/research_e2e.mjs:919-925` 的 `openPasswordAuth()` 还在按旧文案精确匹配；匹配不到就退到「点切换按钮」，而注册态下根本没有可点的切换按钮（被 `:visible` 之外的兄弟节点挡住），于是卡死。

修法（已落盘）：
- 密码框改用 `input[type="password"]` 定位，不再绑文案；
- 昵称框改 `input[placeholder^="昵称"]` 前缀匹配（两处）；
- 切换按钮改 `.auth-mode-toggle:visible` 过滤。

**结论**：凡按「用户可见文案」写的自动化选择器，都会在文案迭代时静默失效并拖垮发布闸门。以后新增选择器一律优先用 `type` / `data-*` / 前缀匹配。

