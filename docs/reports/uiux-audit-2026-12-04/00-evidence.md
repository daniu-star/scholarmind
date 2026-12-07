# 量化取证：ScholarMind 前端 UI/UX 现状（lead，2026-12-04）

> 所有数字均由 Playwright 在 `http://127.0.0.1:5173` 实地渲染测得，非人工估算。
> 截图：`tmp/ui-audit/shots2/*.png`（已消除新手引导遮挡）。旧 `shots/` 目录因引导层遮挡内页，已作废。
> 测量脚本：`tmp/ui-audit/recapture.mjs`（路由遍历 + 截图）、`tmp/ui-audit/metrics.mjs`（字号/裁切统计）。

## 1. 正文字号分布（可见文本节点按计算字号分桶）

| 页面 | 文本节点 | ≤13px 占比 | 18px+ | 结论 |
|---|---|---|---|---|
| settings | 45 | **91%** | 2 | 设置页几乎全由 12–13px 小字构成 |
| computational | 163 | **98%** | 2 | 单屏 163 个文本节点，仅 2 个 ≥18px |
| writing | 21 | **81%** | 2 | 写作台正文区被 12–13px 包围 |
| readiness | 40 | **80%** | 6 | |
| research | 18 | **78%** | 2 | 未登录态只剩空壳标题 |
| auth | 17 | **71%** | 3 | |
| engineering | 30 | **67%** | 6 | |
| homepage | 64 | **66%** | 10 | 工作台首屏同样偏小 |
| pricing | 41 | **63%** | 14 | |
| about | 58 | 14% | 15 | 唯一以 14–15px 为主的内页 |
| **landing** | 70 | **7%** | 20 | 首页字号正常（但同时存在 5 处文字裁切） |

CSS 侧交叉验证（`styles/` 全量统计）：`--text-sm`(13px) 出现 **86 次**、`--text-xs`(12px) **60 次**、`--text-base`(15px) 仅 34 次；硬编码 12px 11 次、13px 7 次、11px 7 次。body 基准 15px/1.65，但组件层系统性下探到 12–13px。

→ 用户所说"文字被压缩、信息密度过大"，在数据上是**字号系统性偏小 1–2 档**，而不是内容太多。

## 2. 文字实际被裁切

`scrollWidth>clientWidth` 或 `scrollHeight>clientHeight` 的可见文本元素：
- landing：**5 处**，含 `<h1>让学术研究，回归思考本身`（72px/800）与两处 41.6px 区块标题。
- homepage：1 处（`ScholarMind`）；about：1 处（副标题）。

## 3. 字体：中文没有 webfont，serif 意图在中文下完全失效

- `styles/base.css:1-50` 仅 7 个 `@font-face`：Inter 400/500/600/700 + Source Serif 4 400/600/700，**全部为拉丁字形**；`public/fonts/` 仅这 7 个 woff2。
- `styles/variables.css:136-137`：
  - `--font-serif: 'Source Serif 4', 'Noto Serif SC', Georgia, serif;`
  - `--font-sans: 'Inter', 'Noto Sans SC', -apple-system, …;`
  → `Noto Serif SC` / `Noto Sans SC` **既未打包也未 CDN 引入**，中文一路回退到系统字体（Windows 微软雅黑 / macOS 苹方）。
- `font-family: var(--font-serif)` 在 `styles/` 中出现 **62 次**；`font-weight: 800` 出现 4 次，但 Source Serif 4 只有 400/600/700 三个文件 → **800 为浏览器合成粗体**。
- 结论：产品最重要的文案（landing hero 72px、about 56px、各区块 35–41px）在中文环境下既不是设定中的衬线体，也不是设定的字重，字形由用户操作系统决定。

## 4. 材质与电影化语言的缺失（量化）

`styles/` 六个 CSS 文件合计约 6240 行：

| 信号 | 数量 | 说明 |
|---|---|---|
| `backdrop-filter`（玻璃/磨砂） | **13** | 仅出现在弹层/顶栏滚动态，正文区为 0 |
| `@keyframes` | 25 | |
| `transition` | 135 | duration 值不统一 |
| `prefers-reduced-motion` | **3** | 动效降级覆盖不足 |
| `gradient` | 91 | variables 42 / components 31 / pages 11 / poetry 5 |
| `box-shadow` | 89 | |
| `border-radius` | 228 | 统一 12px 系，无层级差异 |
| `!important` | 18 | |
| inline `style:` | 25 处（JS 内） | 绕过 token |

`base.css:168-246` 的"呼吸感"实现：`.ambient-orb` `filter: blur(80px)` + `orbDrift1/2/3` 动画，但动画作用在 **top/left**（触发布局重排，而非 transform）；深色主题三个 orb 用 `rgba(74,140,80,.06)` 绿 / `rgba(92,156,230,.04)` 蓝 / `rgba(63,185,80,.03)` 绿，与本主题琥珀色 `--accent-brand: #F59E0B` 不同源。

## 5. 媒体素材：产品内几乎没有真实画面

- `<img>` 使用：**1 处**；`<video>` / `<canvas>` / WebGL：**0**；内联 SVG 图标工具：7 处；图标字段 38 个（`utils/constants.js`）。
- 即：全站视觉完全由 CSS 渐变 + 圆角 + 阴影构成，没有任何摄影、胶片颗粒、纹理、景深或动态影像层。

## 6. 内页"单屏塞满"与页面不完整

各内页 `document.body.scrollHeight`（视口 900）：engineering 900、readiness 900、computational 906、researcher 909、writing 913、research 913、settings 960、auth 966 —— 内页被固定在**一屏内**，内容靠内部滚动，无滚动叙事节奏；而 landing 4051px、about 2840px、homepage 1778px 有滚动。内外体验断裂。

- computational：**无 h1**，163 个文本节点挤在一屏（98% ≤13px）。
- research（未登录）：出现"需要登录后才能使用研究工作区"，但页面上仍渲染 4 个空面板标题（研究项目/功能状态等）→ 空状态未设计。
- engineering：整页仅 h1「工科」+ 一行副标题 + 步骤条。
- researcher：新手引导虽已关闭，仍被"请问您想研究什么议题？"模态覆盖工作区。

## 7. 信息架构与逻辑冲突

- 路由 22 条（`app/router.js`）：7 个学科路由共用 `ResearchTypePage`，7 个 agent 路由共用 `AgentPage.js`（1115 行），面包屑 `首页 › 工科` 与页面 h1「工科」重复一次。
- 标题重复：`首页 · ScholarMind · ScholarMind`（`document.title` 拼接逻辑导致）。
- 顶栏 **8 个可点元素**：新建(主色)、任务、搜索、主题、帮助、设置、登录(**主色**)、注册 —— 两个同权重橙色主按钮并存；另一变体还有"升级 Pro"。
- 主题系统：`variables.css` 定义 7 套（dark 默认 + light:227 / pure:301 / warm:376 / zen:451 / eye-care:532 / volcano-academic:613），但 `[data-theme]` 覆盖呈极端不均衡：dark 3 处、light 7、pure 6、warm 6、**zen 1、eye-care 1、volcano 1**；`LandingPage.js`、`SettingsPage.js:47-54`、`TopNav.js:176-180` 均暴露 7 套，`Onboarding.js` 却写"4 种主题"。设置页 7 张色卡撑破三列网格，色块为对角双色渐变，无法预览真实界面。
- `index.html:20-29` 从 `cdn.jsdelivr.net` 加载 CodeMirror 5.65.16（4 个主题 CSS + mode），写作台对外网强依赖。

## 8. 截图视觉转述（vision 模型，节选）

- **landing**：近黑底 + 单一琥珀强调色，通用暗色 SaaS 模板感；12px 统一圆角；无颗粒/无玻璃/无纹理；次级按钮对比过低近似禁用；页脚三列标题与链接同字号。
- **settings**：标题居中而内容左对齐，轴心割裂；顶栏 8 个控件过密；色卡语义与视觉不符（"禅意风·温润纸米色"显示高饱和亮绿）；右栏底部大片空白。
- **内页背景**（被模态遮挡时）：仅能看到顶栏与幽灵卡片，说明内页视觉信息量本就极低。
