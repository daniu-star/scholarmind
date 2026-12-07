# 执行记录：B1 纸与系统

日期 2026-12-07。基线 `bdd02c7`。闸门脚本 `tmp/design/gate.py`，编译器 `tmp/design/compile*.py`（`--probe` 只统计锚点，`--apply` 逐条断言等于期望次数，不符即整体中止不写盘）。

## 1. 前后数字

| 指标 | 改前 | 改后 | 阈值 | 判 |
|---|---|---|---|---|
| font-size 档数 | 19 档（9–64px） | **6 档** 12/14/16/24/34/56 | ≤6 | 过 |
| 越界字号条数 | 81 | **0** | 0 | 过 |
| border-radius 写法 | 20 种 | 10 种（含 4 种合法复合） | ≤4 语义档 | 过 |
| 纯黑阴影 | 0 | 0 | 0 | 过 |
| transition:all | 76 | **0** | 0 | 过 |
| repeating-linear-gradient（纸纹） | 3 | **0** | 0 | 过 |
| 真实纤维引用 | 0 | **1**（`/seed-assets/paper-fiber-real.webp` 512×512） | ≥1 | 过 |
| 间距非 4 倍数占比 | 32.0% | **0.1%** | <5% | 过 |
| 中文 <14px（首页/research/素材） | 31 / 15 / 8 处 | **0 / 0 / 0** | 0 | 过 |
| CSS 字节 | 175,909 | 175,884 | — | — |

命令：

```bash
python tmp/design/gate.py            # 静态闸门
node tmp/design/check-small.mjs      # 真机中文小字
```

## 2. 改了什么

1. **纸纹换真纤维**。原来 `body::after` 是 `repeating-linear-gradient(0deg, … 0 1px, transparent 1px 3px)` 加 `repeating-linear-gradient(90deg, … 0 1px, transparent 1px 96px)`，1440×900 得 300 条等距横线加 15 条竖线，放大就是网格。换成真实扫描件 `paper-fiber-real.webp`（Wikimedia 公有领域，1024²，82,976 B），`background-size:512px`，`opacity .55 → .12`，保留 `multiply`。诗笺卡片那条同款 `1px/4px` 横格也改成单向淡渐变。
2. **光源归一**。删 `.ambient-orb` / `.hero-aura` / `.aura-breath` 三个 80px 模糊光球（8/10/12s 各自漂移，光向互相矛盾）。主光只留桌面 135° 那一道。
3. **层次靠亮度**。`--bg-elevated` 从 `var(--paper-3)`（与卡片同色）改为 `#FFFDF7`，浮层高卡片一档。四档阴影真递进：sm `0 2px 4px -1px .14`、md `0 8px 18px -6px .20`、lg `0 20px 40px -16px .30`、xl `0 40px 72px -24px .34`，全部是 `rgba(72,52,28,…)` 暖影，无纯黑。
4. **界线可读**。`--border #A8966C → #7A6A47`（纸面 3.28:1 / 卡片 5.02:1，达 WCAG 1.4.11 非文本 3:1），`--border-hover → #61533A`（4.65 / 7.11），`--border-subtle → #C0AE86`（分隔线，不承担控件边界）。
5. **字阶收六档**。只改 token，不动 384 处引用：`--text-xs 12→14`、`--text-sm 14`、`--text-base 16`、`--text-md 18→16`、`--text-lg 20→24`、`--text-h4 18→16`、`--text-h3 22→24`、`--text-h2 24→34`、`--text-h1 34`、`--text-display 44→56`。另收 41 处裸字号。
6. **圆角归 4/6/10**，15 处裸值（1/2/3/8/9/12/16/20/24/28）归位。
7. **动效只承诺 transform**。76 处 `transition:all` 改为 `transition:transform`，避免一次交互重排全部属性。
8. **间距归 4 的倍数**，257 处。只作用于 `padding*` / `margin*` 声明，`{10→12, 14→16, 6→8, 2→4, 18→16, 3→4, 7→8, 5→4, 9→8, 30→32, 22→24, 15→16, 11→12}`。

## 3. 一处我改错又改回

首版把 `--text-xs` 保持 12px，理由是「12px 只给拉丁」。真机一跑，`--text-xs` 被用在 31 处中文标签上（顶部「新建/登录/注册」、学科标签、工作区状态胶囊、引导进度）。于是 `--text-xs` 直接提到 14px，中文小字归零。代价是 12px 这一档在中文界面不再用于正文，只保留给等宽数字。

## 4. B2 兑现承诺（八项）

| 项 | 改前 | 改后 |
|---|---|---|
| `/api/v1/agent/agents` | 写死 6 个，能聊的没列出（`VALID_AGENTS` 有 9 个） | 由 `VALID_AGENTS` 派生，补 `external_reviewer`/`computational`/`custom`，按固定顺序返回 |
| 计算传播页身份 | `agent_id: 'custom'`，白丢方法论约束 | `agent_id: 'computational'` |
| 未知 agent 的错误码 | 400 | 404（资源不存在） |
| 中文输入法回车 | 确认候选词直接发送 | `if (e.isComposing || e.keyCode === 229) return;` |
| 流式渲染 | 每 token 整段 `innerHTML` 重设，长回答卡顿 | Text 节点 `appendData`，滚动 rAF 合并（实测 `firstChildType: 3`） |
| 错误提示 | 3 秒自动消失，用户看不到原因 | error 类常驻 + 关闭按钮，底色回纸面（原为 `#3a1a1a` 暗色块） |
| 凭证三者匹配 | 库里有 base_url 没 key 时拼环境基线 key；provider 只回显不生效 | 缺 key 直接跳过并告警；`provider` 写入 `settings.LLM_PROVIDER` 并对研究运行时生效 |
| 旧双管线 | 首页/学科页仍挂「论文工作台」弹窗 | 同一能力两个入口 → 统一进研究工作区，删 `PaperWorkbenchDialog.js` 与 `paperPipelineApi.js` |

**一处必须说清的连带修复**：`src/backend/research/runtime.py` 的 `SUPPORTED_PROVIDERS` 原本是 `frozenset({"deepseek"})`，而 `capture_snapshot` 现在会写入真实的 `LLM_PROVIDER`。两者不同步时，配了 360 就得到 `UnavailableClient`，任务被记为不可用——这正是全量测试里 8 个 `test_research_r2` 用例失败的原因（任务不落终态，后续建任务撞上「你已有进行中的研究任务」）。已把集合扩到 `{"deepseek", "zhinao", "custom"}`（三者都走 OpenAI 兼容协议，同一个 `llm_client`）。改后 `855 passed, 1 skipped`。

## 5. B3 一致性与交互（六项）

1. **七种交互落地**：新增 `src/frontend/src/utils/interactions.js`（约 470 行）与 `src/frontend/src/styles/interactions.css`。光标四态（默认/链接/聚光/文本）、悬停名牌只给无文字图标按钮、下拉进入即开离开 1 秒收起、聚光灯同刻只亮一个、滚动渐显只播一次、倾斜 ±6°、磁吸半径 96px 系数 0.28。`prefers-reduced-motion` 与 `pointer:coarse` 全量降级。
2. **动态内容也能被标记**：`MutationObserver` 监听 `body`，素材面板/任务中心的后续插入卡片同样获得倾斜与聚光（实测插入 400ms 后 `tilt:true`）。
3. **主题下拉改悬停驱动**：`TopNav` 的 `theme-dropdown` 加 `menu-host` 类，复用同一套开合逻辑，点击通道保留。
4. **路由去重**：`#agent` 与 `#researcher` 是同一个页面、同一个 `agentId`、零入边。删掉重复路由，保留别名 `ROUTE_ALIASES = { agent: 'researcher' }`，老书签仍可用（实测 `#agent` → 标题「研究员对话」、`notFound:false`）；未知路由仍是 404 页。
5. **首屏说清这是什么**：落地页 `h1` 由「让学术研究，回归思考本身」改为「从选题到成稿，每处引用都能点回原文」，副文案把 RAG/多 Agent 换成「上传文献，检索证据，核对来源，导出 Word」；首页副标题同样改为四步动作。另删掉无法证实的「13 Agent 协作循环精炼」。
6. **按刊导出真的不一样**：`src/backend/services/journal_formatter.py` 原来四个刊只差页边距。现在每刊有正文字号、行距、首行缩进、三线表、参考文献悬挂缩进与题目字号规格，新增 `JOURNAL_SPECS` / `list_specs()` 供前端说明差异。实测四刊产物字节数不同（35,842–35,848 B），新增 6 个规格测试。

## 6. 没做的

- `--rule` 仍是 `#C0AE86`（纸面 1.35:1），它当分隔线用，不承担控件边界。
- `.asset-thumb` 在横卡里 `height:auto` 会被父卡拉伸，第 3 张起缩略图偏高，未处理。
- 后端 `/api/v1/paper-pipeline/*` 暂留：`test_idor_security.py` 与 `test_auth_entitlements.py` 有 7 处依赖，删路由要先改测试，本轮只下前端入口。
- 175KB 单行 CSS 未做构建期拆分。
- 观感终判：本机无视觉通道（`describe_image` HTTP 402），只做几何与像素数值断言，截图见 `shots/b1/` 与 `shots/b3/`。

## 7. 数字对照

| 指标 | B1 前 | B1 后 | B2/B3 后 |
|---|---|---|---|
| CSS 字节 | 175,909 | 175,884 | 177,528（+交互层与 toast） |
| 字号档位 | 19 档 / 越界 81 条 | 6 档 / 越界 0 | 6 档 / 越界 0 |
| 12px 以下中文 | 首页 31 / 研究 15 / 素材 8 处 | 0 | 0 |
| 圆角写法 | 20 种 | 10 种（4 条为合法复合） | 10 种 |
| `transition:all` | 76 | 0 | 0 |
| 规则横格纹理 | 3 条 repeating-gradient | 0（真纤维 1 处） | 0 |
| 间距非 4 倍数 | 32.0% | 0.1% | 0.1% |
| 卡片/页面亮度对比 | 1.53:1（`--bg-elevated` 与卡片 1.03） | 浮层 1.58:1 | 1.58:1 |
| 控件边界对比 | `#A8966C` 1.80:1 | 3.28:1 | 3.28:1 |
| 无效承诺 | — | — | 「13 Agent」「论文工作台」双入口已处理 |
| 后端测试 | 834 passed | — | 855 passed, 1 skipped |
| 23 路由点击回归 | failures: none | none | none |

## 8. 上线验收（生产 https://www.quannengyanjiu.cn，commit `93b1a0c`）

| 检查 | 结果 |
|---|---|
| `/api/v1/health` | 200 · `llm_provider: zhinao` · `model_circuit.state: closed` |
| `POST /api/v1/agent/chat`（`agent_id=asset_collector`） | 200 · 1,115 字中文回答 |
| `/api/v1/agent/agents` | 9 个：`researcher/reviewer/architect/synthesizer/polisher/asset_collector/external_reviewer/computational/custom` |
| 纸纤维资源 | `GET /seed-assets/paper-fiber-real.webp` → 200 · `image/webp` · 82,976 B（与本地同字节） |
| 首页 token | `--text-sm: 14px` · `--border: #7A6A47` |
| 交互标记量（首页） | 倾斜 14 / 聚光 14 / 磁吸 3 / 渐显 6 / 下拉宿主 1 |
| 磁吸实测 | 靠近 → `matrix(1,0,0,1,-4.27,0)`；离开 → `none` |
| 倾斜实测 | `matrix3d(...)` 生效，`data-lit="1"`，同刻亮点数 1 |
| 滚动渐显 | 6 个 `.reveal`，滚到底后未触发 **0** |
| 下拉延迟 | 悬停开 → 500ms 仍开 → 1.4s 已关 |
| 光标态 | 移到主按钮 → `data-cursor="link"`，环存在 |
| 首屏文案 | 「从选题到成稿，每处引用都能点回原文」 |
| `#agent` 别名 | 标题「研究员对话」· `notFound:false` |
| 未知路由 | `.not-found-page` 可见（`opacity:1`） |
| 12 页扫站 | 全部 `has404:false`；仅 `computational` 404 `code-execution/packages`（设计内）、`settings` 403 `admin/llm-config`（未登录） |
| 控制台 | 0 错误；页面异常 0 |

截图：`shots/b3/prod-homepage.png`、`shots/b3/prod-landing.png`、`shots/b3/landing.png`、`shots/b3/homepage.png`。
