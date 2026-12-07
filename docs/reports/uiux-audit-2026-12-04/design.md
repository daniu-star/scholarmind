# ScholarMind 视觉设计诊断（设计视角 · 2026-12-04）

> 审计人：视觉设计师（子代理）。范围：`src/frontend/src/styles/*`（6,181 行）、`src/frontend/src/pages/*`、`components/*`、`utils/icons.js`、`index.html`。
> 证据三条腿：① 代码静态取证（file:line）；② `tmp/ui-audit/shots2/*.png` 看图转述（vision 模型逐张读）；③ **本次现场 DOM 实测**（Playwright，1440×900，`http://127.0.0.1:5173`，取 computed style 与 `document.fonts`）。
> 旧目录 `tmp/ui-audit/shots/` 已作废（内页被新手引导遮挡），本文不引用；正文引用截图一律写 `shots2/`。
> 本文只诊断，不改 `src/`，不跑构建。

**一句话结论**：这不是"配色不好看"的问题，是**三处硬伤叠出来的廉价感**——(1) 字体 7 个 `@font-face` 全部 404，全站零 webfont、中文零字体设计；(2) 表面层级 1.02–1.39:1，卡片/背景/描边几乎同色，于是所有"空间感"只能靠圆角+阴影假装；(3) 落地页 55% 的正文永久 `opacity:0`。在这三条之上，才是版式模板化和材质缺失。

---

## 0. 证据与量测口径

| 项 | 方法与结果 |
|---|---|
| 视口 | 1440×900，deviceScaleFactor 1（`tmp/ui-audit/recapture.mjs`） |
| 文档高度 | landing 4052 / about 2840 / homepage 1778 / pricing 1067 / 内页 900–966（内页全部压在一屏内，靠内部滚动） |
| 字体实测 | `[...document.fonts]` → `Inter 400 error / 500 unloaded / 600 error / 700 unloaded / Source Serif 4 400,600,700 error`；`document.fonts.check('16px "Source Serif 4"') === false` |
| 字体 404 名单 | console：`/fonts/Inter-Regular.woff2`、`Inter-Medium`、`Inter-SemiBold`、`SourceSerif4-Regular`、`SourceSerif4-SemiBold`、`SourceSerif4-Bold` 全 404（`GET /public/fonts/Inter-Regular.woff2 → 200`，说明文件在、路径错） |
| 表面层级 | 实测 token 换算：base `#0D1117` → primary `#0F1419` = **1.02:1**；primary → card `#1A1F26` = **1.12:1**；border `#2A3038` vs card = **1.24:1** |
| 未定义变量 | 189 个自定义属性 / 126 处 `var()` 引用，3 个悬空：`--accent-teal-dim`、`--text-1`、`--text-2` |
| 证据缺口 | `shots2/landing.png`（4052px 长图）两次送 vision 均返回空 → landing 的可见性改用现场 DOM 断言（见 §1.1），并建议拆 3 段重拍 |

---

## 1. 逐页视觉诊断

严重度：**P0** = 内容缺失/误导，**P1** = 可感知的廉价或可读性受损，**P2** = 打磨项。

### 1.1 landing（`shots2/landing.png` 不可用，DOM 实测）

| 事实 | 证据 | 严重度 |
|---|---|---|
| 页内 11 个 `.reveal` 元素，**0 个带 `.visible`**，computed opacity 全为 0 | `.reveal{opacity:0;transform:translateY(30px)}` `styles/pages.css:99`；`.reveal.visible{opacity:1}` `pages.css:100`；全仓 `grep "visible"` 于 `src/**/*.js` **0 命中**，`IntersectionObserver` / `scroll` 监听 **0 命中**；`LandingPage.js:84,101,125,146,156,169` 只负责挂 class | **P0** |
| 不可见区域 ≥2,223px / 4,052px ≈ **55% 页面高度**：三块 feature（各 480px）+ 「核心能力」标题 69px + 卡片区 196px + 学科区 518px | 现场 `getBoundingClientRect` 实测 | **P0** |
| 截图里"Hero 之后的浅色带"= `.landing-cards` 容器（opacity 1，h=733），其子元素 `.landing-card.reveal` 全透明 | `pages.css:157`；DOM 实测 `.landing-cards op=1 h=733` | P0（同上根因） |
| Hero 主标题 72px / **weight 800**，但 800 无字体文件且 webfont 全 404 → 由系统字体合成加粗 | `pages.css:12` `clamp(2.5rem,6vw,4.5rem)` + `font-weight:800`；`base.css:1-46` 无 italic/800 | P1 |
| 主标题字号 72px 属阶梯外：`--text-display` 仅 48px | `variables.css:152` vs `pages.css:12` | P2 |
| `animation-delay: i*80ms` 内联在 reveal 卡片上，试图做交错入场，但 reveal 用 `transition` 而非 `animation` → 该属性恒无效 | `LandingPage.js:156` + `pages.css:99` | P2 |
| CTA 文案「产品使用」语义残缺（应为"开始使用/立即体验"） | 截图文案 + `LandingPage.js` 顶栏 | P2（转文案） |
| 造假评分环 **96 分**、`conic-gradient` 环 + `3.4rem/800` 数字 | `pages.css:110-127`（`.mockup-score-ring`）；`LandingPage.js:130-136` 硬编码 `'96'` | **P1**（可信度） |

### 1.2 homepage（`shots2/homepage.png`）

| 事实 | 证据 | 严重度 |
|---|---|---|
| Hero 引文《孟子》13px + `color: --text-tertiary` + **`opacity: .6`** → 有效对比 **≈2.9:1**（混色实测 `rgb(139,147,157)`@0.6 on `#0F1419`）| `pages.css:150-156` | **P1**（正文级文字不达 AA） |
| 工科图标**底色透明**：`--accent-teal-dim` 未定义，其声明在 computed-value 阶段失效，不回退到 `.discipline-icon` 的 `--accent-brand-dim`。实测 `engineering bg = rgba(0,0,0,0)`，其余学科 `0.1–0.12` 淡色 | `components.css:81`（另 `:92` 标签同病） | **P1** |
| 工科/计算标签药丸同样透明（`bg rgba(0,0,0,0)` + 12px teal 文字），药丸形状消失只剩彩字 | `components.css:86-93` | P1 |
| 5 个 48×48/radius-12 圆角方块图标位，语言完全统一 = 模板感最强的一处 | `components.css:72-78`；截图 `homepage.png` 四卡同构 | P1 |
| 卡片 `bg #1A1F26` / `border #2A3038`(1.24:1) / `shadow rgba(0,0,0,.3) 0 1px 2px` → 暗底黑影不可见，截图里"无描边无投影" | `components.css:59-65` + DOM 实测 | P1 |
| 三级字号跳变 48(700)→20→13px，中间层（24–32px）缺失；`.feature-card-desc` 13px 却指定 `--font-serif` → 中文系统宋体 13px | `components.css:1549-1553`；DOM: `family "Source Serif 4", 13px, lh 21.45px` | P1 |
| `document.title` = `ScholarMind · 工作台 · ScholarMind`（拼接重复） | DOM 实测 | P2 |
| 计算社会科学横幅用 3px 顶部渐变条 + 径向辉光独占视觉重量，与其"入口卡"信息层级不匹配 | `components.css:2122-2137`；`homepage.png` | P2 |

### 1.3 researcher / writing / computational / research（内页）

| 页面 | 事实 | 证据 | 严重度 |
|---|---|---|---|
| researcher | **自动弹"请研究什么议题"模态且无关闭按钮**，只能"跳过"；首屏工作区被遮 3 次复现（shots、shots2 均如此） | 截图 `shots2/researcher.png`；`AgentPage.js:1045-1060` 无 topic 时 `showTopicModal` | **P1** |
| researcher | 议题候选恒为 3 条硬编码传播学题（`算法推荐与信息茧房/AI生成内容的传播伦理/平台经济中的劳动控制`），工科/计算学科进入也是这三条；`getTopics` 404 时静默回落 | `AgentPage.js:1038` `FALLBACK_TOPICS`；`shots/report.json` 的 `fetchTopics ApiError 404` 警告 | **P1**（假数据） |
| researcher | 三栏 `216–248 / 1fr / 280–320`，两侧面板与中栏仅 `border-right` 1px 分隔、同 `--bg-primary`，无材质差 | `pages.css:278-303` | P1 |
| writing | 编辑器**无纸感**：深底纯文本框，无版心/页宽/A4/行号/字数，正文与 Markdown 语法示例同字号同色；上方工具栏按钮 8 个挤一行 | 截图 `shots2/writing.png` | **P1** |
| writing | 编辑区只是一块 `.ws-*` 容器，全站零位图零纸纹（`url()` 仅在 `base.css` 出现 7 次，全是字体） | `grep -c "url("` 结果；截图 | P1 |
| computational | 单屏 3 栏 + 4 卡 + 代码区 + 输出区，163 个文本节点、**98% ≤13px**，无 h1 级标题（左栏"计算社会科学"仅 20px 档） | `00-evidence.md:12` 字号分桶 + 截图 `shots2/computational.png` | **P1** |
| computational | 右栏输出区大面积空白，只有"点击运行"提示 = 未设计的空态 | 截图 `shots2/computational.png` | P2 |
| research | 未登录态是**整页登录拦截**（警示三角 + 标题 + 说明框 + 去登录），并非"堆空面板"；我读图与 `00-evidence.md:71`「仍渲染 4 个空面板标题」冲突，待代码侧复核 | 截图 `shots2/research.png` | P1（冲突待验） |
| research | 但拦截页仍挂"正在读取功能状态…"胶囊，与"不假装成功"的文案自相矛盾 | 截图 `shots2/research.png` 文本 | P2 |
| 全内页 | 空/错误态资产几乎为零：CSS 定义 `.skeleton*` `base.css:242-255`、`.panel-empty-state` `pages.css:738-746`，但 JS 里 skeleton **0 次**使用，empty-state 仅 1 处（`AgentPage.js:348` 资料面板） | `grep skeleton/empty-state` | **P1** |

### 1.4 pricing（`shots2/pricing.png` + `shots2/pricing-dark.png`）

| 事实 | 证据 | 严重度 |
|---|---|---|
| 4 档卡在桌面端 3+1 落位，第 4 张独占次行左侧、右侧留 2/3 空白 | `shots/pricing-dark.png`（布局与 shots2 一致） | P1 |
| 四张按钮全为同尺寸橙色实心"支付宝支付"，无主次；推荐档只靠描边+角标，不放大 | `pages.css:216-243` | P1 |
| 移动端单列堆叠正确、价格 40–44px 为焦点、按钮全宽 44px 达标——**这是全站移动端做得最好的一页** | 截图 `shots/pricing-mobile.png` 读图 | —（正面证据） |
| 功能列表 12–13px 灰字 + 淡勾选符，暗底上阅读吃力 | 截图 `pricing-mobile.png` | P2 |

### 1.5 about / auth / settings / readiness / engineering

| 页面 | 事实 | 证据 | 严重度 |
|---|---|---|---|
| about | 骨架 = Hero(双按钮) → 核心能力 4 卡 → 3 价卡(带"推荐"角标) → 特殊功能 3 条 → 版权页脚，标准 SaaS 模板 | 截图 `shots/about-dark.png`；`pages.css:200-243` | P1 |
| about | 卡片图标位是**纯色占位方块**（40×40，radius 12，`--accent-brand-dim`）——空壳最直接的物证 | `pages.css:790` `.about-card-icon-placeholder`；截图同位置模糊金块 | **P1** |
| about | 区块间距 120–150px，Hero 下单段留白过大；「特殊功能」说明整句 50–60 字单行不换行 | 截图 + `pages.css:239-243` | P2 |
| about/auth/pricing/landing | 主按钮统一 `border-radius:999px` + `--gradient-accent` 渐变填充，次按钮 1.5px 透明描边 → 胶囊+渐变=模板指纹 | `pages.css:18-25`、`:953-960` | P1 |
| auth | 表单卡靠左上，右侧与下方大片空；无插画无品牌符号 | 截图 `shots/auth-dark.png` | P2 |
| settings | 页标题居中而分区标题左对齐（两套轴心）；右栏行距偏紧；7 张主题卡拉成 3×2+跨三列一行，破坏网格 | 截图 + `00-evidence.md:80` | P1 |
| settings | 「禅意风」主题 `bg-base` 与 `bg-card` 同为 `#EFEEE5` → **卡片与背景完全同色**，层级为 0 | `variables.css:452,454` | **P1** |
| settings | 7 套主题里 `[data-theme]` 覆盖数量极不均衡：dark 3 / light 7 / pure 6 / warm 6 / **zen 1 / eye-care 1 / volcano 1** | `00-evidence.md:80` | P1 |
| readiness | 4 步条 + 2×2 卡 + 6 胶囊，内容收窄 ~680px，下半屏全空，重心偏上 | 截图 `shots/readiness-dark.png` | P2 |
| engineering | 4 等宽卡 + 圆形图标底座 + 步骤条，整页仅 h1 + 一行副标题 + 步骤条 = 信息量过低 | `00-evidence.md:72`；截图 `shots/engineering-dark.png` | P1 |
| 内页通用 | 「学科/研究类型/准备度」三步页面用三套卡组件（`.discipline-card`/`.level-card`/`.theme-card`），各自圆角 16/12/12、内距 24/20/20 | `components.css:59`、`pages.css:190-196`、`:186-191` | P2 |

**严重度统计**：P0 = 2（landing 55% 不可见、字体全 404 导致的字体设计归零，见 §1.1/§3.3）；P1 = 19；P2 = 12。

---

## 2. 「AI 味」来源清单（逐条定位）

| # | 味道来源 | 具体位置 | 为什么像 AI |
|---|---|---|---|
| 1 | **三段式模板骨架** | landing：Hero→3 feature→6 卡→4 学科→页脚（`LandingPage.js:57-232`）；about：Hero→4 卡→3 价卡→3 条（`pages.css:200-243`）；homepage：Hero→4 卡→6 格→2 工具条→版本页脚 | 任何 SaaS 可原样套用，零领域特征 |
| 2 | **48px 圆角方块图标**（同一模具 5 处） | `.card-icon` `components.css:15-20`；`.discipline-icon` `:72-78`；`.home-toolbar-btn-icon` `:1601-1604`(44px)；`.about-card-icon-placeholder` `pages.css:790`；`.settings-section-danger` 同构 `pages.css:262` | 图标必须有底板+淡色底+圆角，是"AI 生成 UI"最稳定的指纹 |
| 3 | **装饰性药丸标签** | `.discipline-tag` `components.css:86-91`（12px/3px 10px/9999px/淡色底）；`.landing-feature-tag` `pages.css:104-105`；`.about-pricing-badge` `pages.css:224-229`；`.poem-stage` `poetry.css:110-116` | 标签承载的信息≈0，纯视觉填充 |
| 4 | **渐变滥用** | 全站 91 处 gradient（variables 42 / components 31 / pages 11 / poetry 5）：`.global-nav-logo-icon` `pages.css:8`、`.landing-btn-primary` `:18`、`.modal` 顶部琥珀高光线、`.discipline-card-computational::before` `components.css:2128`、`.poem-card` 三层叠加 `poetry.css:18-40` | 渐变替代了材质与光影 |
| 5 | **无纹理平面** | `grep -E "noise|texture|grain"` 于 `styles/*.css` = **0**；`url()` 仅 7 次且全为字体 → 全站零位图、零纸张、零颗粒 | 纯色+圆角是"没有材质预算"的默认解 |
| 6 | **等距卡片 + 统一 hover 上浮** | `.card:hover{translateY(-1px)}` `components.css:1-13`；`.discipline-card:hover{-2px}` `:66-70`；`.feature-card:hover{-2px}` `:1536-1540`；`.home-toolbar-btn:hover{-2px}` `:1592-1597`；landing 卡 `-4/-6px` | 所有可点物同一套位移语言，像统一模板变量 |
| 7 | **假数据/假界面 mockup** | 96 分评分环 `pages.css:110-127`；`discipline-card-computational` 用"Python·ML"标签充当证据 `components.css:2115-2137`；about 图标占位方块 `pages.css:790` | 用数字与图表"示意"能力，而非展示真实界面 |
| 8 | **不可验证承诺当标题** | 「7–13 Agent 多轮循环精炼论文，直至达到 **CSSCI 顶刊发表水平**」`LandingPage.js:120-122`；「9 维度专业论文外审」`HomePage.js:104` | 学术用户对这类措辞最敏感，反而削弱可信 |
| 9 | **emoji/裸图标当插画** | `.feature-card-icon{font-size:2rem}` 无底板 `components.css:1541-1543`，与 #2 的圆角方块语言自相矛盾 | 同一页两套图标制度=拼接痕迹 |
| 10 | **英文排版习惯硬套中文** | `.landing-footer-col h4{text-transform:uppercase;letter-spacing:.05em}` `pages.css:174`；`h1..h6{letter-spacing:-.015em}` `components.css:2865-2871` 对中文字距应为正 | 说明模板由英文页改来 |

---

## 3. 玻璃/磨砂/呼吸/自然/动态的量化

### 3.1 计数（`styles/` 六个文件，含 `-webkit-` 去重口径）

| 信号 | 数量 | 落点与判断 |
|---|---|---|
| `backdrop-filter` | **13 处**（含 -webkit 26 行） | 全部是"浮层遮罩"语义：顶栏滚动态 `layout.css:11`、`pages.css:6`；状态栏 `layout.css:70`；聊天输入区 `layout.css:143`；议题弹窗 `components.css:1661`；移动端底 tab `pages.css:851`。**正文/卡片区 0 处** → 玻璃只用于"盖住内容"，从未作为"材质" |
| `filter: blur()` | **15 处** | 三个大半径装饰光：`.ambient-orb blur(80px)` `base.css:178`、`.landing-hero-aura blur(30px)` `pages.css:16`、`.about-hero-aura blur(40px)` `pages.css:951` |
| 噪点/纹理/颗粒 | **0** | 无 `noise`/`texture`/`grain` 关键词；唯一"伪纸纹"是 `poetry.css:22` 的 `repeating-linear-gradient(0deg,rgba(31,27,22,.028) 0 1px,transparent 1px 4px)` |
| `@keyframes` | **25** | base 10 / components 11 / pages 3（aura-breath、landingScrollBounce、flow）/ layout 1 |
| `transition` | **135 处**，duration 取值散乱（0.15/0.2/0.25/0.3/0.4/0.6/0.8s 并存） | `variables.css` 的 `--transition-*` 未被普遍使用 → 节奏不统一 |
| `prefers-reduced-motion` | **3 处**：`base.css:290`（**`*` 全局**，正确）、`pages.css:938`（仅 `.page-agent *`，冗余）、`poetry.css:238`（`no-preference` 反向包 hover，最佳实践） | ⚠️ 覆盖率其实**达标**，见 §6.2 误诊更正 |
| hover 规则 | **118 处**，其中 42 处是 `translateY/scale` 位移 | 位移语言重复（§2#6） |
| `focus-visible` | **8 处** | 键盘可达性偏薄（内页大量自定义 div 按钮无焦点态） |
| `box-shadow` | **89 处**，暗色底仍沿用黑色投影 | 黑影在 `#0F1419` 上等于不可见（§1.2） |
| 交错入场（stagger） | **0 有效** | 仅 `.typing-dot:nth-child` 与 mockup 的 rotate 定位；`.reveal` 的 80ms 交错因 bug 永不触发 |
| 位图/视频/canvas | **`<video>`/`<canvas>`/WebGL = 0**，`url()` 资产 = 0 | 无摄影、无胶片、无景深，视觉全由 CSS 生成 |

### 3.2 "呼吸感"其实过量但无效

- 呼吸光：`.landing-hero-aura` 8s `aura-breath`（scale 1→1.05 + opacity .8→1）`pages.css:15-17`；`base.css:178-186` 三个 orb 模糊 80px。
- 问题不在"没有"，在**运动不服务叙事**：光在动、内容不动（内容直接不显示）；orb 的漂移动画作用在 `top/left`（`00-evidence.md:59`），触发布局重排而非合成层动画。
- 真正的"呼吸"应作用在**内容层**（卡片材质、纸面明度、指针跟随的柔光），而非背景噪声。

### 3.3 字体是"零"，不是"缺中文"

| 事实 | 证据 |
|---|---|
| 6 个 woff2 请求**全 404**：`/fonts/Inter-Regular|Medium|SemiBold.woff2`、`/fonts/SourceSerif4-Regular|SemiBold|Bold.woff2` | console 实测；`base.css:3-46` 写 `url('/fonts/…')`，实际文件在 `src/frontend/public/fonts/`（`GET /public/fonts/… → 200`） |
| `document.fonts.check('16px "Source Serif 4"') === false`；`[...document.fonts]` 全部 `status: error/unloaded` | 现场 DOM |
| 中文宽度在 serif/sans/mono 三种栈下**完全相同**（`measureText('让学术研究')` 均 = 360px @72px）→ 中文只命中一个系统字体 | 现场 DOM canvas 实测 |
| `--font-serif` 被引用 **62 次**，其中中文正文也在用（`.feature-card-desc`、`blockquote`） | `grep -c "var(--font-serif)"` |
| `font-weight: 800` 出现 4 次（landing/about 大标题），无 800 字重文件 → 合成粗体 | `pages.css:12`、`:951` |
| 中文 `font-style: italic`（`.hero-motto`、`blockquote`）无 italic 字重 → 合成斜切 | `pages.css:151`、`components.css:2878` |

**结论**：产品最重要的四句字（landing 72px、about 56px、区块 41.6px、homepage 48px）当前由"操作系统默认宋体/雅黑 + 合成加粗"渲染，字形随用户机器变化。这是"AI 味"的第一因，不是配色。

---

## 4. 字号阶梯 / 行高 / 字重 / 中西混排

### 4.1 阶梯定义 vs 实际使用

| 项 | 定义（`variables.css`） | 实际使用 | 问题 |
|---|---|---|---|
| 正文阶梯 | `--text-xs .75rem(12)` / `sm .8125rem(13)` / `base .9375rem(15)` / `md 1.0625rem(17)` / `lg 1.25rem(20)` — `:140-149` | 引用次数：sm **86**、xs **60**、base 34、md 13、lg 8 | 基准 15px 只占 15%，**组件层系统性下探到 12–13px** |
| 标题阶梯 | `h4 18 / h3 22 / h2 28 / h1 36 / display 48` — `:146-152` | h2 仅 4 次、display 2 次；landing 用 clamp 到 72px、about 56px 绕过阶梯 | 阶梯只用了两头，中间层空缺 |
| 阶梯外硬编码 | — | px 字面值 39 处 / **10 个不同值**（9,10,11,12,13,14,15,16,17,22）；rem 字面值 **26 个不同值**（0.7→4.0）；clamp 8 处 | 阶梯被 36 个离散步长打散，"系统"名存实亡 |
| 行高 | `--line-height-tight 1.25 / normal 1.65 / loose 1.8`（`:155-157`）**外加** `--leading-tight 1.2 / normal 1.6 / relaxed 1.8`（`:158-160`） | 字面值 15 种（1,1.1,1.15,1.2,1.3,1.4,1.45,1.5,1.55,1.6,1.7,1.72,1.75,1.8,2） | 两套重复 token + 15 个手写值 → 行距不可预期 |
| 字重 | 400/500/600/700（4 个文件，实际全 404） | 使用 400×3、500×28、600×51、700×26、**800×4** | 600 独大，层次靠 600→800 合成硬拉 |
| 圆角 | `xs 4 / sm 8 / md 12 / lg 16 / xl 20 / full 9999`（`:184-190`） | 字面值 13 种：1,2,3,6,8,9,10,12,16,20,24,28,999px | **28px**（landing 卡 `pages.css:161`）越界；`poetry.css:48` 只敢用 6px |

### 4.2 中文排版的具体缺陷

1. **无中文 webfont** → 衬线意图（62 处）在中文下 100% 落空；`Noto Serif SC`/`Noto Sans SC` 既未打包也未 CDN 引入（`variables.css:136-137`）。
2. **中西混排无控制**：`--tracking-tight:-0.015em` 全局压给中文（`components.css:2865`），中文应正向字距（0.01–0.03em）；无 `text-spacing`/`font-feature-settings`。
3. **行高对中文偏紧**：13px 正文配 1.65 → 21.45px，中文字面占满，观感拥挤（`homepage.png` 描述"卡片说明灰字偏密"）；中文长文理想 1.75–1.9（`pages.css:437` 的 `.chat-bubble-ai 15px/1.72` 是全站唯一接近正确的一处）。
4. **标题气质靠"大+粗"**：每页标题只有两档（72/56/48 或 28/20），缺少 3 档降序的节奏，页面一进来就是最大声量。
5. **中文断行**：landing-mobile 把「思考」拆到两行（`shots/landing-mobile.png`）——无 `word-break: keep-all` / `line-break: strict` 控制，中文标点挤压未处理。

### 4.3 建议方案（具体字体名 + 子集化）

| 角色 | 字体 | 字重 | 加载策略 |
|---|---|---|---|
| 中文标题（衬线） | **Source Han Serif SC / Noto Serif CJK SC** | 600（Medium/SemiBold） | 子集化：GB2312 一级字 3,755 字 + 常用标点 → woff2 ≈ 1.1–1.6MB；按 `unicode-range` 切 20–24 片（每片 ≤80KB），首屏只加载标题用字集合（`&text=` 手工切 200–400 字，≤60KB） |
| 中文正文（无衬线） | **Source Han Sans SC / Noto Sans CJK SC** | 400 / 500 | 同上切分；正文与标题共用一套 CJK 家族可减半体积（推荐：标题走 Serif、正文走 Sans，共两家族） |
| 拉丁标题/引文 | **Source Serif 4**（已打包，修正路径即可） | 400/600/700 + **补充 800 或改回 700** | 保留 `font-display: swap`；删除 800 用法或补 `SourceSerif4-ExtraBold.woff2` |
| 拉丁 UI/数字 | **Inter**（已打包，修正路径） | 400/500/600 | `font-feature-settings:'tnum' 1` 给表格/分数；`font-variant-numeric: tabular-nums` |
| 数据/代码/图表标注 | **JetBrains Mono**（当前只声明不加载） | 400 | 子集化拉丁+数字，≤30KB |
| 竖排/古诗 | **Songti SC / Noto Serif CJK SC**（`poetry.css:14` 已有栈，需补 webfont） | 400 | 与中文标题同源，复用已加载片 |

> 落地校验门：`document.fonts.check()` 对 5 个家族全部返回 true，且 console 0 个 font 404。

---

## 5. 电影化 / 史诗化方向

### 5.1 三个互斥方向

| 维度 | A. **暗房胶片** Darkroom Film | B. **档案馆羊皮纸** Archive Parchment | C. **天文台星图** Observatory Chart |
|---|---|---|---|
| 色彩 | 近黑 `#08090A` + 卤素暖光 `#E8B457` + 安全灯红 `#8C2F26`(仅错误态) | 暖黑外壳 `#0B0A08` + 纸 `#F6F2E7` + 墨 `#1F1B16` + 朱砂 `#9E3B2E` + 金 `#B08A4F` + 玉 `#5C7A6B` | 深空蓝黑 `#060A14` + 星等青白 `#DCE8F5` + 极光青 `#3FA3A0` + 星等黄 `#E0B34C` |
| 材质 | 银盐颗粒、接触印相黑边、柔焦光晕、暗角 | 手造纸纤维纹、绫绢包边、印章朱砂、铅字压痕（inset 1px 高光） | 长曝光星轨、极细刻度弧线、坐标网格、发光点 |
| 光 | 单点卤素顶光 + 大面积暗场，明暗比 12:1 | 漫射阅览灯 + 纸面自发光（纸比外壳亮 9:1） | 点光源（星）+ 冷环境光，无面光 |
| 排版 | 极端大字号 + 极小图注（12→96px 跨度），全大写拉丁 + 细中文 | 中文衬线为主轴，行高 1.9，竖排/横排混用，页边注（sidenote） | 等宽数据字 + 细小标注，标题居中衬线 |
| 动效 | 快门：120ms 硬切 + 显影渐显（1800ms 慢入） | 翻页：`translateY(10px)`+opacity 420ms，纸张轻微卷曲阴影 | 描线：路径 1200ms 绘制 + 星点延迟闪烁（唯一允许无限动画） |
| 镜头语言 | 特写、浅景深、手持微抖（≤2px） | 平视、固定机位、翻页与推近细节 | 拉远（zoom-out reveal）、全景与局部切换 |
| 适合度 | 强氛围，但暗房红光与"理性学术"冲突，长阅读疲劳 | **与中文竖排/衬线/印章/注疏传统同源**，且已在代码里被验证（见下） | 视觉最"高级"，但暗蓝底 + 星图会与正文竞争注意力 |
| 风险 | 满屏光晕 → 可读性差；易做成"科技发布会" | 纸张白块多 → 暗色工作台割裂，需严格限定"纸只用于内容制品" | 装饰性 > 信息性，易滑向"数据可视化皮肤" |

### 5.2 推荐：**B. 档案馆羊皮纸**（外壳暖暗 + 内容纸张）

理由（四条，均可举证）：

1. **已有内部成功样本**：`styled/poetry.css` 是全站唯一做对材质的地方——纸纹 `repeating-linear-gradient`（`:22`）、绫绢细边 `::after inset:6px`（`:38-45`）、朱砂印章 `rotate(-1.2deg)`（`:82-97`）、`writing-mode: vertical-rl` 竖排（`:64-70`）、6px 小圆角（`:48`）、`prefers-reduced-motion: no-preference` 反向守卫（`:238`）。方向可行、团队已具备能力，改造成本是"推广"而非"摸索"。
2. **学术产品的可信度来自"文献感"而非"科技感"**：用户交付物是论文，纸张/印章/注疏是这一行的通用符号；胶片与星图是电影符号，转移的是情绪而非专业感。
3. **不牺牲可读性**：纸张只出现在"内容制品"（写作台版心、预览、导出、引文卡、诗笺），工作台外壳仍是暖暗色 → 15–17px 中文正文落在 `#F6F2E7` 上（对比 12.9:1），比现在暗底 13px 小字好一档。
4. **能一次性收拾现有混乱**：圆角收敛到 4/6/10（纸张 6px、外壳 10px），渐变降级为"光"而非"填充"，噪点补上唯一的材质缺口，主题从 7 套减到"暖暗/暖纸/高对比"3 套。

### 5.3 Token 级改造清单（只给值，不写实现）

| 类别 | 现状 | 目标 |
|---|---|---|
| 背景 | `#0D1117`(冷黑) / card `#1A1F26` / base→card 1.02–1.12:1 | 外壳 `#0B0A08` → `#12100D` → card `#191512` → elevated `#221C17`，**相邻层明度差 ≥3%（对比 ≥1.25:1）** |
| 纸 | 无 | `--paper #F6F2E7` / `--paper-2 #EFE9D8` / `--paper-edge #E3DAC4`；纸对比外壳 ≥9:1 |
| 墨/文字 | `#E8EEF4` 冷白 | `--ink-on-dark #E9E2D4`(暖白) / 次级 `#A79C8C` / 三级 `#7C7263`；纸面 `#1F1B16` / `#5B5348` |
| 强调 | 单一 `#F59E0B` 通吃 | 朱砂 `#9E3B2E`（主交互/选中）+ 金 `#B08A4F`（引文线/印章）+ 玉 `#5C7A6B`（成功）；**禁止白字压朱砂**（`#FFFFFF` on `#9E3B2E` = 7.6:1 可用，现有 `#FFF` on `#4D9168`=3.8 / on `#5D9A3E`=3.4 必须修） |
| 字体 | Inter+SourceSerif 全 404，中文系统字 | 中文标题 **Source Han Serif SC 600** / 正文 **Source Han Sans SC 400** / 拉丁 `Source Serif 4`（含 800 或降为 700）/ UI `Inter` / 数据 `JetBrains Mono`；行高 标题 1.2、正文 1.75–1.9、UI 1.5；中文字距 +0.01em，拉丁标题 -0.01em |
| 字阶 | 12/13/15/17/20 + 18/22/28/36/48 + 10 个 px / 26 个 rem 离散步 | 收敛为 **11 档**：12 / 13 / 15 / 17 / 20 / 24 / 30 / 38 / 48 / 60 / 76（rem 定义，禁止 px 字面值；`clamp` 只允许在 3 处 hero） |
| 间距 | 8pt 栅格齐全但区块级无节奏 | 保留 `--space-*`(4/8/12/16/24/32/48/64)；新增区块节奏 **64 / 96 / 128**；页边距 桌面 32、移动 20 |
| 圆角 | 1,2,3,6,8,9,10,12,16,20,24,28,999 | **4 / 6 / 10 / 999**：纸卡 6、外壳卡 10、控件 6、胶囊 999；删除 16/20/24/28 |
| 阴影 | 89 处黑色投影（暗底不可见） | 双层：`inset 0 1px 0 rgba(255,255,255,.06)`（铅字压痕）+ `0 18px 40px -18px rgba(40,26,14,.55)`（暖褐）；暗底禁止纯黑 |
| 模糊 | 13 处 backdrop + 15 处 filter blur（30/40/80px 装饰光） | 只留 3 处 backdrop：导航 12px、命令面板 20px、模态遮罩 8px；**删除所有 30px+ 装饰模糊**，改为噪点+纸纹 |
| 噪点 | 0 | 一层 SVG `feTurbulence`（baseFrequency 0.8）或 32×32 平铺 PNG，`opacity .025–.035`，`mix-blend-mode: overlay`，`body::before` 固定不滚动 |
| 层级 | 5 级全是 1.02–1.39 明度 | 5 级名分：base 0 / card 1 / paper 2 / overlay 3 / modal 4，每级 ≥1.25:1；纸面用"亮"破局，不靠描边 |
| 动效时长/缓动 | 0.15–0.8s 混用，`translateY` 上浮 118 处 | 三档：**160ms**(微交互, `cubic-bezier(.2,.7,.3,1)`) / **420ms**(入场/翻页, `cubic-bezier(.22,.61,.36,1)`) / **1200ms**(仅显影/描线)；`hover` 只改边框与纸面明度，**取消 translateY 上浮**（学术产品要"稳"，5px 位移=廉价） |
| 交错 | 无有效实现 | reveal 用 `IntersectionObserver`，`threshold .15`，`stagger 60ms`，`once`；`prefers-reduced-motion` 下直接 `opacity:1` |

---

## 6. 反思：用户断言「除首页外所有页面都有这些问题」

### 6.1 成立的部分（不要反驳）

| 断言 | 证据 | 判定 |
|---|---|---|
| 内页文字"被压缩、密度过大" | settings 91% / computational 98% / writing 81% / readiness 80% 文本节点 ≤13px（`00-evidence.md:11-19`） | **成立**，是系统性偏小 1–2 档 |
| 内页是"通用后台/模板" | writing 无版心、computational 三栏、settings 双栏，全部 `bg-card + 1px border + 12px radius` | **成立** |
| 缺乏质感/电影感 | `noise|texture|grain` = 0，位图 = 0，backdrop 只在遮罩上 | **成立** |

### 6.2 不成立 / 误诊 / 过度概括（5 条）

| # | 需要纠正的说法 | 依据 |
|---|---|---|
| 1 | **「首页没问题」是最不准的一条** | landing 55% 内容 `opacity:0` 永久不可见、字体全 404、假 96 分环、CSSCI 顶刊承诺都在首页；内页最差的 computational 只是"小字+挤"。首页问题更重，不是例外。 |
| 2 | 「缺动态/呼吸感」不成立，**过量且无效**才是事实 | 8s `aura-breath` + 80px orb 漂移 + 2s 弹跳箭头 + 3s 流动线 + 118 处 hover 位移（§3.1）；缺的是"服务内容的运动"，不是"运动量"。 |
| 3 | 「`prefers-reduced-motion` 覆盖不足」是误诊 | `base.css:290` 是 `*` 全局 `animation-duration:0.01ms` 降级，已覆盖全部页面；`pages.css:938` 只是冗余，`poetry.css:238` 是正确写法。3 处 = 正常，不是缺陷。 |
| 4 | 「内页都渲染空面板」过度概括 | research 未登录是**整页拦截页**（1 标题+1 按钮），不是 4 个空面板（`shots2/research.png`）；真正的空态缺陷在别处：`.skeleton` 定义齐全但 **0 使用**、`.panel-empty-state` 仅 1 处使用。 |
| 5 | 「对比度全面偏低」不成立 | 暗色主题 text-secondary 6.31 / tertiary 5.96 均过 AA；真失败点是 ① 浅色主题白字压品牌色 3.4–3.8 ② hero-motto `opacity .6` → 2.9 ③ 12–13px 小字贴在 1.02–1.12:1 表面差上（感知对比不足）。要修的是这 3 类，不是全站调色。 |

### 6.3 收益低 / 会伤害可用性的改造（明确不建议）

| 改造 | 为什么不建议 |
|---|---|
| **满屏视频 / 滚动视差背景** | 中文正文 15–17px 长阅读，动态背景使阅读速度与理解下降；`prefers-reduced-motion` 需暂停（WCAG 2.2.2）；landing 已有 4052px 且 55% 空，视频只会更空。收益≈0。 |
| **全站玻璃化（正文卡片也 backdrop-filter）** | 13 处模糊已在低端机吃 GPU；正文区磨砂会让 13px 文字在彩色背景上抖动，可读性净损失。玻璃只该用于"覆盖层"。 |
| **继续加大 hero 字号 / 更多渐变** | landing 已 72px / 已 91 处 gradient；移动端 72px 目标把「思考」拆成两行。加码等于放大现有的错。 |
| **再引入一套"科技感"插画/3D 素材** | 与"档案馆"方向冲突；且当前 0 位图意味着新增素材会立刻产生风格断层与体积成本。先补字体与材质，再谈插画。 |
| **7 套主题继续全量维护** | `zen/eye-care/volcano` 各只有 1 处 `[data-theme]` 覆盖，等于"半成品主题"；维护成本高、截图不一致。收敛到 3 套（暖暗/暖纸/高对比）再谈扩展。 |

---

## 7. 团队交接

### 7.1 给素材师（3 条材质需求）

1. **纸张基材（一张就够）**：1024×1024 无缝手造纸纹（纤维可见但对比 ≤8%），另出 512×512 轻量版；同时给 SVG `feTurbulence` 参数（`baseFrequency .75–.85`, `numOctaves 3–4`）作为"零请求"兜底，供 `body::before` 以 `opacity .03` 叠加。
2. **印章与装裱**：朱砂印章 2 版（34×44 竖、28×28 方，笔画留 1.5px 边），绫绢包边 1 版（可 9-slice 拉伸的 1px 双线 + 6px 内缩），全部给 **SVG**（不允许位图，需跟随主题换色 `currentColor`）。
3. **可选氛围层**：暗角/柔光遮罩 1 张（16:9 与 3:4 各一，PNG 带 alpha，中心完全透明保证不影响文字对比），以及 3 个"数据笺"微图表风格规范（网格虚线 `rgba(176,138,79,.24)`、轴线朱砂 `.55`、数据线 1.6px），与 `poetry.css:166-170` 现有 `note-grid/note-axis/note-line` 完全对齐，禁止另起一套。

### 7.2 给文案师（3 条排版-文案协同）

1. **标题字数配额**：Hero 主标题 **≤14 个汉字**（当前「让学术研究，回归思考本身」11 字合格，但 72px 下 390px 宽只容 5 字/行，需按 5 字/行设计换行位，禁止把「思考」拆行）；区块标题 ≤10 字；卡片标题 ≤8 字。超过就换行而非缩字号——字号阶梯不因文案妥协。
2. **禁用的"AI 宣言"句式**：`7–13 Agent…直至达到 CSSCI 顶刊发表水平`、`9 维度专业论文外审`、"…赋能/…化/一站式/全流程"这类不可验证承诺（`LandingPage.js:120-122`、`HomePage.js:104`）。改为可举证描述（做了什么、依据什么、产出什么格式），字数上限：一句话 ≤30 字，两行内讲完。
3. **文案层级与字号一一绑定**：一句话只能落在"标题 / 说明 / 注脚"三档之一，对应 30 / 15 / 13px；`12px` 只允许出现在图注、时间戳、版本号（`version-footer`），不得用于说明正文；每条说明 ≤2 行 × 24 字（中文 13px 在 320px 卡宽下的换行安全值）。另：`text-transform: uppercase` 类样式对中文无效，文案侧不要写"全大写强调"的需求。

### 7.3 给代码诊断师（3 个需验证的样式实现风险）

1. **`.reveal` 无触发器（P0，已复现，请以 DOM 复验并量化）**：`pages.css:99-100` 定义 `.reveal{opacity:0}` / `.reveal.visible{opacity:1}`，但 `src/**/*.js` 中 `visible` 0 命中、`IntersectionObserver` 0 命中。现场实测 landing 11 个 `.reveal` 全部 `opacity:0`、覆盖 ≥2,223px。**验证点**：所有路由下 `.reveal` 的 computed opacity 与"内容不可见高度占比"；确认修复后不影响 `pageIn`（`layout.css:199-204`）与 `pages.css` 的 `animation-delay` 内联（`LandingPage.js:156` 该属性对 transition 无效，应删）。
2. **字体 404 与路径**：`base.css:3-46` 写 `/fonts/xxx.woff2` → 实拍全 404（`/public/fonts/…` 才 200）。**验证点**：① dev 与 build 两种产物下 `document.fonts` 全为 `loaded`；② 中文字宽在 serif/sans 两栈下是否**不再相同**（相同=仍走系统字）；③ `font-weight:800`（4 处）与中文 `font-style:italic`（2 处）是否已有真实字重/斜体，否则仍是合成效果。
3. **未定义 CSS 变量的实际渲染后果**：`--accent-teal-dim`（`components.css:81,92`）实测使工科图标与标签底色为 `rgba(0,0,0,0)`；`--text-1/--text-2`（`poetry.css:152,166,189,200,203,217-218,227`）使诗笺正文/表头继承色。**验证点**：① 三处 `var()` 的 computed 结果与回退行为（custom property 替换失败时不回退到同元素其他规则，需确认）；② `.discipline-icon[data-discipline="engineering"]` 与 `.discipline-tag` 在 4 个学科下是否视觉一致；③ 顺手核 `research` 未登录是否真的不渲染面板（与 `00-evidence.md:71` 冲突，需以 DOM 判定），以及 `.skeleton*`（`base.css:242-255`）零使用是否属于被放弃的加载态。

---

### 附：正面清单（不要一起改掉）

- `poetry.css` 整套（纸纹/绫绢边/印章/竖排/6px 圆角/`no-preference` 守卫）：方向正确，作为"档案馆"改造的样板与令牌来源。
- `.chat-bubble-ai { font-size:15px; line-height:1.72 }`（`pages.css:437-440`）：全站最正确的中文长文排版，应作为正文基线。
- `settings` 的警示卡（`pages.css:262-267`）+ `auth` 的聚焦输入框，是"用一处强对比表达状态"的正确做法。
- 移动端 pricing（`shots/pricing-mobile.png`）：单列、价格优先、按钮 44px 全宽，是正确的响应式范本。
