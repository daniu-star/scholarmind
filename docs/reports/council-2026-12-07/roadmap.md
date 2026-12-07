# 第 2 届产品研讨会 · 优化排期

**基准**：84 条问题（P0 27 / P1 44 / P2 13，见 `issues.md`），设计系统见 `design-system.md`，原料见 `proto/proto-v4.html`。

**排序原则**：先修「用户看得见的错」，再修「系统长歪的根」，最后做「观感加分」。每一批都必须能用一个脚本量出前后数字，量不出来的不做。

## B0 · 已完成（本批次已落盘）

| 项 | 动作 | 证据 | 验收 |
|---|---|---|---|
| 404 整页纯白 | `components.css` 追加 `.page.active{opacity:1}` | 红队交叉质询发现，我复核 `opacity` 由 `0` → `1` | `node tmp/council/check-404.mjs`，404 页 `opacity:"1"`、正常页仍 `"1"` |
| 原型 v4 三 bug | `.stage` 补 `flex-direction:column`、`.sheet` 改 `width:100%`、`.hoverable`→`[data-label]`、22→24px、13→14px | 桌面溢出 38px、移动 334px、字阶 8 档、名牌 `content:"none"` | `tmp/council/proto-v4-check.mjs`：`docOverflow 0`、`fontKinds [12,14,16,24,34,56]`、`hoverLabel.content "来源与证据"` |
| 设计系统成文 | `design-system.md` 八节 + 13 个 token 全对比度实测 | `--ink-2` 3.88:1 不达标 → `#5C503D` 4.88:1 | 文档内 9 项验收阈值可直接抄成脚本 |

## B1 · 今夜至明日（P0 结构层，6 项）

目标：**把「纸不是纸」与「系统不是系统」两个根因按住**，让后续所有页面改动都站在同一个底座上。

| # | 项 | 动作 | 落点 | 验收 |
|---|---|---|---|---|
| B1-1 | 纸纹换成真纤维 | 删 `body::after` 两层 `repeating-linear-gradient`，改 `paper-fiber-real.webp` `background-size:512px` + `multiply`，颗粒降到单层 `.12` | `components.css` 内 `body:after` 规则；`src/frontend/public/seed-assets/paper-fiber-real.webp`（82,976B 已在库） | 像素振幅 1.0–1.4%（`tmp/council/texture.json` 手法），1440×900 无规则横线 |
| B1-2 | 全站单一主光 | 删 `ambient-orb`(3 个 `blur(80px)` 漂移球) 与 `hero-aura`，渐变统一 135° | `components.css` 的 `@keyframes orbDrift` / `aura-breath` / `.ambient-orb` / `.hero-aura` | 渐变 `background-image` 只剩 135° 单一方向；`animation-name` 无 `orbDrift`/`aura-breath` |
| B1-3 | 层次恢复 | `--bg-card` 升一档（纸 3 → 纸 2），`--border-subtle` → `--rule` `#7A6A47`，四档阴影重写 2/8/20/40 | `components.css` 的 `:root` token 块 | 卡/页对比 ≥1.3:1、界线 ≥3.2:1、四档阴影值真递进 |
| B1-4 | 字阶收成 6 档 | 字面量 17、解析值 44 → `12/14/16/24/34/56`（12 只给拉丁） | `components.css` 全表；`variables.css` 仅作参考不再引用 | `tmp/m17/scale-gate.mjs` 类脚本：`fontSizes` 键集恰为 6；中文 <14px 计数 0 |
| B1-5 | 圆角与间距归位 | 圆角 29 种写法 → `4/6/10`；间距只允许 `4/8/16/24/32/48` | `components.css` | 圆角 `border-radius` 去重 ≤3；padding 非 4 倍数计数 ≤5% |
| B1-6 | `.page` 显式激活态 | 已修，但要做回归：确认无路由依赖 `pageIn` 补 opacity | `components.css` 追加块 | 23 路由逐一 `opacity:"1"`（`tmp/s0/routes.mjs` 扩一项） |

**B1 退出条件**：`npm run build:frontend` 通过 + 上述 6 项验收脚本全绿 + 23 路由扫站零白屏。

## B2 · 三日内（P0 承诺层 5 项 + P1 高价值 4 项）

目标：**把已经对用户做出的承诺兑现或撤掉**。这一批不可拖，因为涉及「说了做不到」。

| # | 项 | 动作 | 落点 | 验收 |
|---|---|---|---|---|
| B2-1 | 素材收集师上线 | 提交工作区已改的 5 处注册 + `asset_collector.j2` + 测试，重新部署 | `src/backend/services/agent/prompt_builder.py`、`agent_service.py`、`services/agent/prompt_templates/asset_collector.j2`、`tests/test_services/test_asset_collector_agent.py` | `curl /api/v1/agent/stream` 传 `asset_collector` 返回 200 而非 400 |
| B2-2 | 素材走后端 | 新增 `GET /api/v1/assets/search` + `assets` 表存 `source_url/license/retrieved_at`，前端不再直连 Openverse | `src/backend/routers/assets.py`（新建）、`src/backend/models/orm.py`、`src/frontend/src/components/research/AssetGallery.js` | 许可与出处落库可查；超时/429/503 分别有状态码 |
| B2-3 | 中文输入法不误发 | keydown 加 `isComposing` 守卫 + `compositionend` 标记 | `src/frontend/src/pages/AgentPage.js:970-979` | 输入拼音回车不发送；合成后回车才发送 |
| B2-4 | 流式不重绘整段 | 增量追加文本节点，滚动合入 rAF | `AgentPage.js:866-876`、`:675-679` | 长回答期间 `innerHTML` 赋值次数 = 0 |
| B2-5 | 旧双管线下线 | 撤 `app.py:313-314` 两个 router 与 `PaperWorkbenchDialog` 入口 | `src/backend/app.py`、`pages/HomePage.js:127`、`pages/ResearchTypePage.js:110`、`components/PaperWorkbenchDialog.js` | 首页与选型页无「一键生成」入口；接口 404 |
| B2-6 | `/agents` 由注册表派生 | `VALID_AGENTS` 为单一源，接口与前端一致 | `src/backend/services/agent_service.py:993-1032` | `GET /agent/agents` 条数 = `len(VALID_AGENTS)`，且含 `custom/external_reviewer/computational/asset_collector` |
| B2-7 | 计算社会科学用 `computational` 身份 | 改传参 | `src/frontend/src/pages/ComputationalPage.js:311` | 对话请求 `agent_id=computational` |
| B2-8 | 错误提示常驻 | error 不再 3–5s 自动消失，改手动关闭 + 「最近错误」 | `src/frontend/src/components/ConfirmDialog.js:119` | 32 处 toast 中 error 类 `duration` 不再取默认 3000 |
| B2-9 | 凭证三处混搭 | 保存前校验 provider/base_url 域名/模型前缀三者匹配；`_apply_to_runtime` 同步写 `LLM_PROVIDER`；基线在模块导入时冻结 | `src/backend/services/llm_config_service.py:270-271`、`:138-143`、`:43-59`；`src/backend/research/runtime.py:151` | 只存 `base_url` 不存 key 时拒绝落库；provider 切换后 `runtime` 标识随之变；清空配置回到「模块导入时基线」而非当前环境变量 |

**B2 退出条件**：`pytest src/backend/tests -q` 全绿 + 上述 9 项验收 + 生产部署后 `/api/v1/health` 与对话实测。

## B3 · 一周内（P1 一致性 8 项）

| # | 项 | 落点 | 验收 |
|---|---|---|---|
| B3-1 | 组件解剖统一 | `.btn` 90 条规则 → 1 基础 + sm/md/lg；卡片 1 种解剖；输入框 1 条基础、高 40px | `components.css` | 每组件基础规则 = 1；按钮高度档 ≤3 |
| B3-2 | 交互态收口 | `transition:all` 76 处 → `transform/opacity` 白名单；hover 位移 5 档 → 1 档；`--focus-ring` 单一来源 | `components.css` | `transition:all` 计数 0；`--focus-ring` 引用 ≥1 |
| B3-3 | 悬停名牌 / 下拉 / 渐显 上线 | 按 `design-system.md` §6 参数表 | `components.css` + 相关页面 JS | 三者在真机可用，`prefers-reduced-motion` 下关闭 |
| B3-4 | 钉子：`agent` 路由 | 删键与 loader，或补唯一入口 + 面包屑 | `src/frontend/src/app/router.js:78`、`TopNav.js:29` | `grep -c navigateTo('agent')` 决定去留，二选一后无零入边 |
| B3-5 | 首屏答得出「这是什么」 | 副标改功能陈述，slogan 移页脚；landing 与 homepage 合并为一个主入口 | `HomePage.js:13-14`、`LandingPage.js:57,61` | 首屏 1 秒内可读出产品用途；主入口 1 个 |
| B3-6 | 窄屏「下一步」 | 点击前展开 `details` 再滚动与聚焦 | `ResearchWorkspace.js:2453`、`:1422`、`:2426` | 390px 下每步按钮点击均可推进 |
| B3-7 | 导出按刊 | `XwycbyjFormatter` 落地字号/行距/页下注/三线表 | `src/backend/routers/export.py` | 导出件用 Word 打开后段落样式与目标刊一致 |
| B3-8 | 来源卡带出处 | 加页码与原文摘录 | `AgentPage.js:888-897` | 每条来源可点回原文位置 |

## B4 · 需资源或暂缓

| 项 | 卡点 | 处置 |
|---|---|---|
| 175KB 单行 CSS 拆分 | 需要稳定的构建期拆分方案，改动风险高（`M17/P1-16` 曾因基于 HEAD 重建而丢改动） | 暂缓；先做 B1 的 token 收口，拆分随下次重构 |
| 玻璃感回归 | 与「纸不是玻璃」主张冲突 | 只在浮层（对话框/更菜单）用 `blur(12px) saturate(1.1)` + 1px 高光边，不为全局加 |
| 视觉类结论复核 | 本机 `describe_image` HTTP 402，无视觉通道 | 全部标注「数值可测 / 观感待人工确认」，交付时由用户目视终判 |
| 素材许可自动化 | 需第三方许可 API | 先落库人工标注，后续接 |

## 验收闸门（每批必跑）

| 脚本 | 断言 |
|---|---|
| `tmp/s0/routes.mjs` | 23 路由无 404、无白屏（`opacity` 全 1） |
| `npm run build:frontend` | 构建通过，产物无 CSV 外链 |
| `python -m pytest src/backend/tests -q` | 全绿（当前基线 849 passed / 1 skipped） |
| `tmp/council/check-404.mjs` | 404 页与正常页均 `opacity:"1"` |
| `tmp/m17/ab-count.mjs` | 逐元素样式差异不新增 |

## 风险

1. **B1 全部落在 `components.css` 单文件**（175KB 单行，行尾混合 CRLF/LF）。所有改动必须「追加或定替换」，改完 `git diff --numstat` 确认不是整文件重写。
2. **B2-2 新增后端路由**会改动部署包结构，需与 Vercel 函数冷启动时间一起看（当前 `api/py.py` maxDuration 300s）。
3. **B2-9 触碰凭证链路**，是生产登录/对话的命门，必须先补测试再改。
4. 每次上线前跑一次 12 页扫站（`tmp/final/sweep.mjs`），这是目前唯一能挡住「页面不完整」的自动闸门。
