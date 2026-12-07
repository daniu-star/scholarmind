# 第 2 届产品研讨会 · 问题清单

**84 条，P0 27 / P1 44 / P2 13。** 数字来自 `reviews/01–09` 九份评审的结构化抽取（`tmp/council/issues.json`），再经红队交叉质询（`reviews/10-redteam.md`：复核 16 条、推翻 7 条）修正口径。

## 一句话结论

真正让产品「看起来不行」的不是缺功能，而是三层：**纸面不是纸**（`--bg-card` 与页面同色、界线 1.00:1、纸纹是 300 条规则横线）；**系统不是系统**（175KB 单行 CSS 里 433 条自定义属性、209 个名字、124 个跨块冲突，字阶 17 种字面量、解析后 44 种）；**入口不是入口**（agent 路由零入边、着陆页与首页是两个网站、错误链接整页纯白）。功能侧最伤的是素材收集师在 HEAD 上确为断头（运行态 400），这直接把「素材收集师 Agent」这一条产品承诺打空。

## 分级口径

| 级别 | 定义 | 条数 | 处理 |
|---|---|---|---|
| P0 | 用户能看见的错误、承诺落空、数据或信任受损 | 27 | 本批次内必做，未修不得发布 |
| P1 | 明显降低效率或观感，但有绕过路径 | 44 | 排进 B2/B3 |
| P2 | 一致性、维护性、边角 | 13 | 进 backlog，不阻塞发布 |

## 红队推翻的 7 条（已从整改范围剔除）

| 原结论 | 裁决 | 复核方式 | 处置 |
|---|---|---|---|
| 04「`.page` 白屏，六路由全不可见」 | 证伪 | Playwright 读 `getComputedStyle`，六路由 `opacity:"1"`、`display:"block"`、`textLen>0` | 不修；但顺带查出 404 路由真缺陷，已修 |
| 06「素材收集师已修复，待提交」 | 证伪 | `curl /agent/stream` 传 `asset_collector` → 400 `AGENT_NOT_FOUND` | 整改改为「先提交再验收」，不按已完成计入 |
| 02「字阶 17 种」 | 夸大 | 去重声明并解析 `--text-*` 变量 | 口径改为「字面量 17、解析值 44」，按 44→6 整改 |
| 02「圆角 15 种」 | 夸大 | `border-radius` 写法去重 | 口径改为 29 种写法 |
| 01「六条渐变退化成同色」 | 夸大 | 正则统计 `linear-gradient(...)` | 实为 5 组 ×2 条，并修正所在文件 |
| 05「research 页 9px 中文看不清」 | 夸大 | 读 leaf 文本节点并做中文正则过滤 | 9px 是数字「1」；缺陷成立但降为 P1 |
| 00「五张分表零引用 ⇒ 设计系统没加载」 | 结论不受损、因果错 | `grep -c "@import"` = 0；`index.html` 仅一条 link | 分表确为零引用，但规则已内联进 components.css；降为 P2 维护性问题 |

## 本轮新发现并已修复的 1 条

- **404 路由整页纯白**（红队发现、我复核确认）：`.not-found-page` 带 `active` 类，`display` 为 `block`，但 `opacity` 停在 `0` —— `.page{opacity:0}` 只有 `.page.active{display:block}` 与入场动画 `pageIn` 兜底，404 无动画补偿即永久透明。已追加 `.page.active{opacity:1}`，实测 404 `opacity` 由 `0` → `1`，正常页仍为 `1`。这条直接影响「页面呈现不完整」的用户投诉。

## A · 视觉与材质（8 条，P0 3）

> 纸不是纸、光是散的、层次是平的

| 编号 | 级 | 问题 | 证据 | 建议动作 |
|---|---|---|---|---|
| 01 | P0 ⚠ | 光源无统一方向，三套「光」各指一处 | 六个渐变全改成 `linear-gradient(180deg,X,X)`（`variables.css:270-275`），方向性为零；`pages.css:16` 三个 `radial-gradient` 分别落在 30%40%／70%60%／50%30%；`base.css:175-239` 三个 `blur(80px)` 光球以 8/10/12s 漂移（`App.js:10-14`）。像素动态范围仅 133–242（p5/p95） | 删 `ambient-orb` 与 `hero-aura`；全站只留一个 135° 主光，渐变按 135° 重写 |
| 02 | P0 | 纸纹是 1px/3px 规则横格，不是纤维 | `base.css:327-338` 两条 `repeating-linear-gradient`（0deg 1px/3px、90deg 1px/96px）叠在 `body::after`，`opacity:.55`；实算有效 alpha 0.02475，每条暗线只暗 5.02 阶，1440×900 得 300 条横线＋15 条竖线。真扫描件 `paper-fiber-real.webp` 仅被 `AssetGallery.js:8` 当素材种子图，零条 CSS 引用 | 纤维换 `paper-fiber-real.webp` 平铺 `background-size:512px`＋`multiply`，删两层 repeating-gradient，颗粒降到单层 `.12` |
| 03 | P0 | 卡片、导航、分隔线与纸同色或近同色 | `--bg-card`＝`--bg-elevated`＝paper-3（`variables.css:316/319`），paper-3/paper-2＝1.53:1；`--border-subtle`/paper-2＝**1.00:1**；`--nav-bg`＝`--bg-primary`（`:322/:315`）；`--shadow-sm` 与 `--shadow-md` 同值、`--shadow-lg` 与 `--shadow-xl` 同值（`:402-405`） | 卡片升纸一档；导航加 1px `--rule`（1.35:1）＋4px 暖影；四档阴影重写为 2/8/20/40 |
| 04 | P1 | 首屏焦点被两颗装饰色点抢走 | `LandingPage.js:9-12` 墨纸色点 `#0E0C09` 对纸 12.13:1，比正文 `ink-0` 的 10.25:1 更暗；`LandingPage.js:72-82` 首屏内并列两颗 44px 圆；`pages.css:15` hero 居中，可点目标 6 个 | 主题开关移出首屏收进 nav 单控件；色点降到 `--rule` 级或改文字 |
| 05 | P1 | 四档纸只上屏两档，桌面层死链 | `var(--bg-desk)` 消费数 **0**（声明于 `variables.css:314/444`）；`--paper-1` 仅 `variables.css:382` 滚动条 | 让 `--bg-desk` 落到 workspace 外壳，三列之间露出 paper-0 |
| 06 | P1 | 模板指纹：三列卡片阵＋越档圆角＋伪粗体标题 | `pages.css:69` `repeat(3,1fr)`、`:78` `repeat(4,1fr)`；`:70` 28px、`:79` 24px（纸本只允许 4/6/10，`variables.css:262-266`），landing 实测 7 种圆角；`pages.css:19` `font-weight:800` 而 `base.css:30-50` 只供 400/600/700 | 圆角归到 4/6/10；卡片改 2+1 错位；标题用 700 真字重 |
| 07 | P1 | 首屏下缘 384px 全空，是死区不是留白 | `pixel-landing.json` band 10–15（y=640–960）filled 连续 0.0，coverage 40.2%；hero 内容压在 y≈256–576 一条 320px 横带 | hero 上移，下缘加纸边／页码作「页面下沿」，把死区变版心 |
| 08 | P2 | 三处无意义无限循环＋阴影双色温 | `base.css:220-239` orbDrift 8/10/12s；`pages.css:17` aura-breath 8s；`pages.css:26` 箭头 2s。`.poem-card` 用 `#00000038` 纯黑影，与 token `rgba(72,52,28,.18)` 冲突；`.hero-logo` 用朱砂光晕，违 `variables.css:386`「不用发光」 | 只保留滚动提示一次入场；orb/aura 删；投影统一暖影禁纯黑 |

## B · 设计系统与一致性（11 条，P0 3）

> token 重复、字阶圆角间距失控、组件解剖各异

| 编号 | 级 | 问题 | 证据 | 建议动作 |
|---|---|---|---|---|
| 09 | P0 | 设计系统写在不会被加载的文件里 | `index.html:13` 是唯一样式引用，只链 components.css；variables.css 18,771 B、base.css 9,704 B、layout.css 10,118 B、pages.css 41,943 B、poetry.css 6,814 B 零引用，JS 侧无 import | 5 个文件移入 styles/legacy/，components.css 为唯一入口 |
| 10 | P0 | 同一 token 被四套调色板加一套诗笺板重复声明 | components.css:7 内 433 条自定义属性声明、209 个名字，124 个名字跨块取值冲突；`--accent-green-dim` 出现 3 次（rgba(63,185,80,.1)、84,112,95、143,175,152）；同文件另起 `:root{--poem-paper:#f6f2e7…}` 7 个私有 token | 只留 paper/ink 两套；删 dark/light/pure/warm/zen/eye-care/volcano 七个 swatch 与 poem 私有板 |
| 11 | P0 ⚠ | 字阶 17 种，渲染每屏 6–18 种，9px 真实存在 | probe：components.css 17 种、最小 9px、<13px 占 43.4%；dom：landing-desk 18 种、writing-desk 6 种、research 页 9px 元素 `.poem-seal-no`、13.3333px 在 5 个页面各 23 次 | 收成 6 档（下表）；删 9/10/11/13.3333/15/17/19/21/22/29/38/40/72 与 16 个 rem/vw 小数 |
| 12 | P1 ⚠ | 圆角 15 种，渲染 11–16 种 | probe radius_count 15；dom research 页 11 种（0/2/3/4/6/7/8/10/12/50%/999/9999px）；variables.css:262-266 虽写死 4/6/10，但 `--radius-lg` 与 `--radius-xl` 同为 10px | 4 档 4/6/8/12；圆形 50% 与胶囊 9999px 作为形状不计档 |
| 13 | P1 | 间距不是 8 的倍数，间距 token 事实上未启用 | components.css:7 的 629 条 padding/margin 含 799 个裸 px，8 的倍数 316 个（39.5%）；gap 186 条全裸写；高频值是 8×101、12×94、16×94、24×79、**10×71**、4×60、**14×58**、**6×50**；`--space-*` 八个 token 合计只被引用 8 次 | 只允许 4/8/16/24/32/48；控件高度只允许 32/40/48；token 引用率拉满 |
| 14 | P1 | 界线看不见，桌面文字对比不足 | `--rule` #C0AE86 在 #DCCB98 上 **1.35:1**（`--rule-strong` #8B7B55 仅 2.58:1）；ink-0 #241E15 在 `--paper-0` #85784F 上 3.77:1；dom researcher-desk primaryContrast 6.03，其余 5 页 10.25 | `--rule` 改 #7A6A47（3.28:1 / 5.02:1），`--rule-strong` 改 #5C4E2B |
| 15 | P1 | 138 个 hex 里 47 个是裸值，状态色用 5 个外来色相 | 236 次 hex / 138 unique；剔除 token 声明后仍剩 53 次裸 hex（47 unique）；纯黑阴影 4 处（#0000004d、#00000038、#00000047、#0006）；research 页渲出 rgba(245,158,11,.1)、rgba(63,185,80,.1)、rgba(208,90,82,.1)、rgba(74,138,212,.1)、rgba(142,152,162,.1) 五个 Tailwind 色相，对比 2.04–3.79 | 47 个裸值全引 token；状态只用苔/赭/朱/靛四色相 |
| 16 | P1 | 按钮解剖不一致 | `.btn` 90 条基础规则：padding 41 条 20+ 种取值、高度 5 档（44/40/38/36/34px）、圆角 5 种（radius-sm 21、md 9、xs 4、4px 1、lg 1）、字号 8 种；同一主操作内边距是 11px 24px（对话框）、10px 16px（工具条）、14px 32px（落地页） | 每组件 1 条基础规则 + sm/md/lg 三档尺寸修饰，尺寸由 token 计算 |
| 17 | P1 | 卡片解剖不一致 | 卡片类规则 128 条：圆角 8 种（md 25、lg 6、sm 2、xl 2、20px 2、16px 1、28px 1、`var(--radius-sm, 6px)` 1）、padding 20+ 种、背景 8 种、阴影 6 种 | 卡片只 1 种解剖：`radius-md + shadow-sm + 1px rule`，变体只允许色与密度 |
| 18 | P1 | 输入框解剖不一致，键盘焦点缺失 | input 类 58 条：圆角 4 种、padding 12+ 种（10px 14px 出现 6 次、12px 16px 4 次、14px 18px 8 次…）、背景 7 种（`--accent-amber-dim` 7 次多于 `--bg-input` 6 次）、边框 1px 与 1.5px 并存；`:focus-visible` 12 条，少于 `outline:none` 的 15 条 | 输入框 1 条基础规则，高度 40px，边框 1px，焦点只用 `--focus-ring` |
| 19 | P2 | 交互态各自为政 | `transition:all` 76 处；hover 位移 5 档（-1px×11、-2px×10、-3px×1、-4px×3、-6px×2）；`--focus-ring` 声明于 variables.css:373 但被引用 0 次 | 动效四档 token，只允许 transform/opacity；焦点环单一来源 |

## C · 工程与性能（12 条，P0 5）

> 输入法误发、逐 token 重绘、样式表单点

| 编号 | 级 | 问题 | 证据 | 建议动作 |
|---|---|---|---|---|
| 20 | P0 | 中文输入法回车确认候选词即触发发送 | AgentPage.js:970-979；全文件无 isComposing/compositionstart | keydown 加 isComposing 守卫与 compositionend 标记 |
| 21 | P0 | 每个 token 整段重设 innerHTML 并强制取 scrollHeight | AgentPage.js:866-876、675-679 | 增量追加文本节点，滚动合入 rAF |
| 22 | P0 ⚠ | .page 默认 opacity:0，.page.active 只给 display:block | components.css:7（偏移 21543）；router.js:155-198 | .page.active 补 opacity:1，保留 0.3s 过渡 |
| 23 | P0 | body::after 全屏 fixed、z-index:60、multiply、opacity .55 | base.css:327-338；components.css:7（偏移 21229） | 降为静态背景图，或限定在落地页 |
| 24 | P0 | 175KB 单行 CSS 承载全部样式，六份分表 87KB 未发布 | index.html:13；dist 仅 1 个 174KB css | 依据文件头 A/B 脚本按首屏拆分 |
| 25 | P1 | 第二处 prompt-card 只挂 click，无键盘处理与 aria-label | AgentPage.js:997 | 与 AgentPage.js:488-504 统一为 button |
| 26 | P1 | Tabs 缺 aria-controls、方向键与 roving tabindex | AgentPage.js:301-334 | 补 id 关联与左右键切换 |
| 27 | P1 | 弹窗 Esc 仅输入框内响应，关闭后焦点不归还 | AgentPage.js:96-105、175-182 | Esc 挂到 dialog 根，关闭时回填焦点 |
| 28 | P1 | 76 处 transition:all，下拉用 max-height 动画 | components.css:7（偏移 25684） | 收口为 transform/opacity 白名单 |
| 29 | P2 | 五态不均：对话页齐备，历史/导出/议题拉取无加载与失败态 | AgentPage.js:804-966 齐备；1047、1104、1123 缺失 | 三处补骨架与失败重试 |
| 30 | P2 | live region 无 role=log，模型开关无 aria-pressed，关闭按钮无 aria-label | AgentPage.js:544、559-570、1050 | 补 role=log + aria-atomic 与状态属性 |
| 31 | P2 | reduced-motion 只有通配 !important 兜底，管不住 rAF | components.css:7（偏移 20631）；LandingPage.js:300-323 | 每个 JS 动效先读 matchMedia 再决定注册 |

## D · 交互与可访问性（11 条，P0 2）

> 入口、焦点、键盘、错误态

| 编号 | 级 | 问题 | 证据 | 建议动作 |
|---|---|---|---|---|
| 32 | P0 | 窄屏「下一步」点了无反应 | ResearchWorkspace.js:2453（<1081px details 默认折叠）、:1422 只 scrollIntoView、:1426 第 0 步不聚焦、:2425 只 focus 被隐藏的输入框 | 点击前先展开 details 再滚动与聚焦 |
| 33 | P0 | agent 零入边，且与 researcher 同页同参 | router.js:78 与 :73 props 全同；全仓 navigateTo('agent') 命中 0；TopNav.js:29 面包屑名单不含 agent；其余 22 条均有入边（动态 6 条由 ReadinessPage.js:82-98 补齐） | 删键与 loader，或补唯一入口与面包屑 |
| 34 | P1 | 学科卡是 div + click，鼠标专属 | HomePage.js:42-53、LandingPage.js:218-231 均 createElement('div')；两页 role/tabIndex/keydown 命中 0 | 改 button，或补 role=button + tabIndex + Enter/Space |
| 35 | P1 | homepage 16 条入边、5 种文案 | 入边 16 处（TopNav.js:145、LandingPage.js:27,50,61,270,279）；文案为产品使用/开始使用/Agent 对话/快速开始/新建 | 统一为「开始研究」，其余降级为页脚 |
| 36 | P1 | homepage 首屏答不出「这是什么」 | HomePage.js:13-14 只有 ScholarMind 与「让学术研究更从容」；产品句在 :75，docH 1852 | 副标改一句功能陈述，slogan 移页脚 |
| 37 | P1 | homepage 首屏两个互斥下一步 | :15 hint「选择学科开始」 vs :22-24「新建一个课题」直达 research（:30） | 未选学科时 CTA 文案改「选择学科」 |
| 38 | P1 | landing 首屏两个主按钮同目的地 | LandingPage.js:27「产品使用」与 :61「开始使用」同→homepage（:50、:94） | 删 nav CTA，入口留在 hero |
| 39 | P1 | 错误提示 3–5 秒自动消失 | ConfirmDialog.js:119 duration 默认 3000；32 处 'error' 中 17 处用默认值、15 处传 4000/5000（ResearchWorkspace.js:1011,1019,1066,1171,1214,1258） | error 常驻直至手动关闭，并留「最近错误」 |
| 40 | P1 ⚠ | research 页字号跌到 9px/10px | poetry.css:98 .poem-seal-no{font-size:9px}；dom-metrics research 两尺寸 minFont=9、10px 节点各 9 个，是全站唯一低于 12px 的真实字号 | 并入 14px 行内文本 |
| 41 | P2 | 等待与失败态齐备，缺时间感 | WorkspaceStates.js:60-66 role=status；:99-131 断网 8s 自动重试；空态 ProjectList.js:89-90 明说不伪造数据 | LoadingState 加已等时长 |
| 42 | P2 | 搜索图标承诺了功能 | TopNav.js:169-178 点击仅 toast「即将上线」 | 移除此按钮 |

## E · 产品与功能完整性（12 条，P0 4）

> 承诺与实现不符、接口没有入口

| 编号 | 级 | 问题 | 证据 | 建议动作 |
|---|---|---|---|---|
| 43 | P0 ⚠ | 素材收集师在 HEAD 上确为断头，工作区修复未提交、未验收 | `git show HEAD:services/agent/prompt_builder.py:116` 的 VALID_AGENTS 不含它；工作区已改至 `:124` 并增 `prompt_templates/asset_collector.j2`、`tests/test_services/test_asset_collector_agent.py`（`git status` 均为未提交） | 提交并纳入 CI，00-facts 第 8 节第 1 条改标「修复在途」 |
| 44 | P0 | 旧双管线仍在线，首页与选型页各挂「一键生成」入口 | `app.py:313-314`；`components/PaperWorkbenchDialog.js:58`；`pages/HomePage.js:127`、`pages/ResearchTypePage.js:110` | 下线两个 router 与该对话框入口 |
| 45 | P0 | `/api/v1/agent/agents` 只列 6 个，前端有封装无消费方 | `services/agent_service.py:993-1032`（缺 custom、external_reviewer、computational）；`services/agentApi.js:91` 零调用 | 改由 `VALID_AGENTS` 派生，准备度页改读接口 |
| 46 | P0 | 计算社会科学页以 `custom` 身份对话 | `pages/ComputationalPage.js:311` | 改传 `computational` |
| 47 | P1 | 任务徽标读技能数组 | `components/TopNav.js:153` | 改读任务计数 |
| 48 | P1 | 导出失败不分类，生产仍回异常文本 | `pages/WritingWorkspace.js:423-435`；`routers/export.py:50` | 三态文案；500 只回 request_id 与错误码 |
| 49 | P1 | 六个后端接口前端零入口 | `routers/writing.py:75`、`routers/research.py:586`、`:489`、`:1153`、`routers/upload.py:253`、`:327` | 标 internal 或删除 |
| 50 | P1 | 能力开关未下发代码执行 | `research/capabilities.py:761-769` 无该项；`pages/ComputationalPage.js:391-404` 靠 403/404/501/503 反推 | capabilities 增 code_execution 项 |
| 51 | P1 | 主题 UI 两套，CSS 仍五套选择器 | `pages/SettingsPage.js:48-51`；`styles/base.css:87-214`（dark/light/pure/warm）；`styles/variables.css:288,412` | 删残留四套选择器 |
| 52 | P1 | 价格双源 | `pages/AboutPage.js:61-64` 硬编码；`config/catalog.js:17-20` 为单一源 | About 页引用 catalog |
| 53 | P2 | `supplement_revision` 代码零命中，未从验收矩阵删 | `docs/prd/ScholarMind_PRD_v2.0.md:127`；`docs/reports/R1_VERIFICATION.md:92` | 从 AT-051 移除该子项 |
| 54 | P2 | `skill_ids` 前端恒传，store 仍存技能键 | `pages/ResearchWorkspace.js:983`；`app/store.js:50`、`:76` | 删字段与本地键 |

## F · 服务端与接口（12 条，P0 4）

> 注册表漂移、错误码、素材链路缺后端

| 编号 | 级 | 问题 | 证据 | 建议动作 |
|---|---|---|---|---|
| 55 | P0 | 素材收集师未注册，路由层直接拒绝 | `src/backend/routers/agent.py:136-137` | `VALID_AGENTS` 增补 `asset_collector` |
| 56 | P0 | 拒绝呈裸文案「无效的Agent类型」 | `src/backend/core/exceptions.py:71`、`:73` → `src/frontend/src/pages/AgentPage.js:930-960` | 注册后回归该文案路径 |
| 62 | P0 | 无任何素材检索路由 | `src/frontend/src/components/research/AssetGallery.js:50`；`routers/` 下无 assets | 新增 `GET /api/v1/assets/search` |
| 64 | P0 | 许可与出处只存前端字符串 | `AssetGallery.js:61-72`、`:159-168` | 新表落三列 |
| 57 | P1 | 未注册时 LLM 配置静默回落研究员 | `src/backend/services/agent/prompt_builder.py:42` | 补 0.4/2048 |
| 58 | P1 | 阶段名与问候语同样缺失 | `prompt_builder.py:46-55`、`:112` | 同补两表 |
| 59 | P1 | 模板缺失时降级到 custom 文案 | `prompt_builder.py:240-251`、`:253-266` | 随 j2 模板入库 |
| 60 | P1 | `/agents` 硬编码 5 个，与 chat 的 8 个不一致 | `src/backend/services/agent_service.py:993-1027` | 改由注册表派生 |
| 61 | P1 | 未知 agent 返 400 而非 404 | `src/backend/core/exceptions.py:73` | 改 404 |
| 63 | P1 | 超时、限流、乱码全被吞成种子数据 | `AssetGallery.js:188-202`、`:122-129` | 后端区分 503/429/422 |
| 65 | P1 | `research_artifacts` 无二进制列 | `src/backend/research/models.py:320-338` | 新增素材表 |
| 66 | P2 | 测试未钉住注册表成员 | `src/backend/tests/test_routers/test_agent.py:12-38` | 加成员集断言 |

## G · 模型与可靠性（10 条，P0 4）

> 凭证混搭、provider 不生效、失败分类与预算

| 编号 | 级 | 问题 | 证据 | 建议动作 |
|---|---|---|---|---|
| 67 | P0 | 库内只存 base_url 不存 key 时，key 取环境基线、base_url 取库值 | `src/backend/services/llm_config_service.py:270-271` | 保存前校验 provider、base_url 域名、模型前缀三者匹配，probe 未通过不落库 |
| 68 | P0 | 库内 provider 只回显不生效，运行时标识恒为 deepseek | `src/backend/services/llm_config_service.py:138-143`、`src/backend/research/runtime.py:151` | `_apply_to_runtime` 同步写 `LLM_PROVIDER`，runtime 读同一字段 |
| 69 | P0 | 清空配置回退到 360，注释声称回退官方 | `src/backend/services/llm_config_service.py:43-59`、`src/backend/services/llm_config_service.py:247-254`、`src/backend/config.py:432-438` | 基线在模块导入、未被覆盖前冻结 |
| 70 | P0 | 思考未关时只回 reasoning_content，正文为空且不报错 | `src/backend/config.py:84`、`src/backend/utils/llm_client.py:283`、`src/backend/utils/llm_client.py:227`、`src/backend/utils/llm_client.py:368` | 非官方底座强制关思考，空内容转可读错误 |
| 71 | P1 | 多轮流式不校验 finish_reason，截断当成功 | `src/backend/utils/llm_client.py:344-355`、对照 `src/backend/utils/llm_client.py:290-291` | 流式结束校验 finish_reason，length 转错 |
| 72 | P1 | DB 会话读全量历史入 prompt，40 条上限只回写内存缓存 | `src/backend/services/agent_service.py:162-164`、`src/backend/services/agent_service.py:182`、`src/backend/services/agent_service.py:302-305`、`src/backend/config.py:308` | 按 token 预算从新到旧裁剪后再拼 messages |
| 73 | P1 | 失败分类只有七类，无上下文超长、内容审核、模型名不存在 | `src/backend/research/model_failures.py:43-46`、`src/backend/research/model_failures.py:113-127` | 补 context_length、moderation、model_not_found 三类并给对应建议 |
| 74 | P1 | 预算预留 1024，实际单次 max_tokens 8192；160 次上限不可达 | `src/backend/research/pipelines/review/pipeline.py:243`、`src/backend/research/runtime.py:109-111`、`src/backend/config.py:128` | 预留值与 max_tokens 对齐，调用上限按 token 折算 |
| 75 | P1 | 截断后翻倍重试，单窗口最坏 49152 输出 token | `src/backend/research/runtime.py:314-317` | 截断先缩窗口与提示词，最后才翻倍 |
| 76 | P2 | 素材检索只有关键词、许可、页大小参数，无语言与长宽比过滤，无相关度排序；乱码标题只改名不剔除，采纳的是缩略图 | `src/frontend/src/components/research/AssetGallery.js:97`、`src/frontend/src/components/research/AssetGallery.js:102`、`src/frontend/src/components/research/AssetGallery.js:47-53`、`src/frontend/src/components/research/AssetGallery.js:110`、`src/frontend/src/components/research/AssetGallery.js:299-301` | 语言与长宽比硬过滤、相关度重排、标题不合格即丢，见下节 |

## H · 真实用户体感（8 条，P0 2）

> 投刊场景下的 10 步走查

| 编号 | 级 | 问题 | 证据 | 建议动作 |
|---|---|---|---|---|
| 77 | P0 | 对话来源只有作者、来源、年份、被引数 | `AgentPage.js:888-897` | 来源卡加页码与原文摘录 |
| 78 | P0 | 选《新闻与传播研究》只改页边距 | `routers/export.py` 中 `XwycbyjFormatter` 仅 `Cm(3)`，`body_font_size=12` | 按刊落字号、行距、页下注、三线表 |
| 79 | P1 | 检测只认 GB/T 7714 尾注 | `writingChecker.js:167-171` | 规则随所选期刊切换 |
| 80 | P1 | 免费额度只在顶栏一行小字 | `TopNav.js:275-282`、`auth_service.py:123-134` | 进入即显示剩余次数 |
| 81 | P1 | 首页两个入口重叠 | `LandingPage.js:57,61`、`HomePage.js:16,21-24` | 合并为一个主入口 |
| 82 | P1 | 九步流程实为长页 | `ResearchWorkspace.js:1614,2409` | 显示第几步与耗时 |
| 83 | P2 | 诊断等待无预期时长 | `ResearchWorkspace.js:2590-2595` | 给阶段名与剩余时间 |
| 84 | P2 | 装饰诗文占住最常停留处 | `poetry.css:98` 9px、`ResearchWorkspace.js:2464` | 移除诗文，正文下限 14px |

## 标注说明

| 标记 | 含义 |
|---|---|
| ⚠ | 红队修正过口径或状态，详见上文「推翻的 7 条」 |

