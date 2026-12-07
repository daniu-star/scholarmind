# ScholarMind 前端 UI/UX 总诊断与电影化方向（lead 汇总）

日期：2026-12-04 · 范围：`src/frontend`（Vite SPA，22 路由，约 17.3k 行）
取证：`00-evidence.md`（lead 实测）＋ `design.md`（设计师）＋ `code.md`（代码诊断）＋ `materials.md`（素材）＋ `copy.md`（文案）
截图：`tmp/ui-audit/shots2/*.png`　素材板：`tmp/ui-audit/material-board.html`

---

## 0. 一句话结论

产品不缺功能，缺的是**一套关于"光"的语言**：全站没有摄影、没有纹理、没有光照层级，界面靠 91 处渐变、89 处阴影、228 处圆角硬撑观感，结果既不像电影，也不像严肃学术工具，而像**通用暗色 SaaS 模板**。而"用户不知道怎么用"的根因不在视觉，在**信息架构把一条研究流程拆成了 5 个页面**。

同时必须指出一处反转：**你认为"除首页外都是问题"，实际首页是全站最严重的地方**——11 个 section 因缺少触发逻辑永久 `opacity:0`，首页 55% 内容对任何用户都不可见（详见 §1.1 P0-1）。

---

## 1. 诊断：四层病因

### 1.1 P0 级缺陷（不是风格问题，是坏了）

| # | 缺陷 | 证据 | 影响 |
|---|---|---|---|
| P0-1 | landing 11 个 `.reveal` 区块永久不可见 | `styles/pages.css:99` `.reveal{opacity:0}`；全仓 `IntersectionObserver` **0 命中**、`visible` 字面量 **0 命中**（lead 复核 `grep -rn "visible" --include=*.js` 无输出） | 首页核心能力/学科/流程等整段空白，用户以为页面没加载完 |
| P0-2 | AgentPage 遮罩泄漏 | `AgentPage.js:86,88,161,167`，把遮罩挂 `document.body` 并锁 `overflow`，无 `_cleanup` | 切页后遮罩残留、新页无法滚动 |
| P0-3 | 论坛弹窗延迟弹出 | `AgentPage.js:1056-1059`，`setTimeout(async fetch)` 后弹窗 | 用户已离开，弹窗出现在别人页面上 |
| P0-4 | `--accent-teal-dim` 未定义 | `components.css:81,92`；设计师实测底色 `rgba(0,0,0,0)` | 工科图标/标签药丸只剩彩字，无底 |
| P0-5 | 表面层级几乎为零 | base→card **1.12:1**、border **1.24:1**；zen 主题 `bg-base` 与 `bg-card` 同为 `#EFEEE5`（`variables.css:452,454`） | 卡片"无描边无投影"不是设计克制，是层级没建起来 |

### 1.2 字体层（"字体不好看"的真正原因）

- `variables.css:136-137` 声明 `--font-serif: 'Source Serif 4','Noto Serif SC',…`；`--font-sans: 'Inter','Noto Sans SC',…`。**两个中文字族从未打包、从未引入**。
- `public/fonts/` 只有 7 个 woff2：Inter 400/500/600/700 + Source Serif 4 400/600/700，**全是拉丁字形**。
- 结果是：全站中文一律回退系统字体（Windows 微软雅黑 / macOS 苹方），跨平台字形不可控；产品最重要的文案（landing hero 72px、about 56px、区块 35–41px）在中文下既不是设定的衬线体，也不是设定的字重。
- `font-weight:800` 用了 4 次、`italic` 2 次，但对应字体只有 400/600/700 → **全部为浏览器合成**（撑宽、糊边）。
- 62 处 `font-family: var(--font-serif)` 在中文语境下等于无效声明。
- ⚠️ 更正：有成员报告"6 个 @font-face 全 404、全站零 webfont"。这是**我们的静态取证环境伪影**——用 `python -m http.server` 直服 `src/frontend` 时 `/fonts/` 落空；生产经 Vite 构建（`root:'.'`，`publicDir` 默认 `public/`）后 `/fonts/*.woff2` 正常。**拉丁字体在生产可用，中文无论如何不可用**（`materials.md` §字体）。

### 1.3 材质与电影语言层

| 信号 | 现状 | 电影化要求 |
|---|---|---|
| 位图 / 视频 / canvas | **1 张 img、0 视频、0 WebGL** | 至少有一层"被拍摄过的现实" |
| 噪点 / 纹理 | `noise|texture|grain` **0 命中** | 胶片颗粒是电影感的第一性材料 |
| `backdrop-filter` | 13 处，**全部在遮罩/顶栏滚动态**，正文区 0 | 玻璃应出现在"两层空间之间"，不是满屏 |
| 光照 | 3 个 orb `blur(80px)`，动画跑在 `top/left`（触发重排），深色 orb 用绿/蓝/绿 `rgba` 与品牌琥珀 `#F59E0B` 不同源 | 单一光源 + 明确方向 + 光衰减 |
| 表面 | 228 处圆角、几乎统一 12px；13 种圆角值（含越界 28px）；15 种行高 | 圆角要有层级，08/12 只用于小元件 |
| 动效 | 25 个 keyframes、135 处 transition、118 处 `translateY(-2px)` hover、2s 弹跳箭头、8–12s 光球漂移 | 少而准：3 档时长 + 2 条曲线 + 服务内容的运动 |

反向证据：`styles/poetry.css` 是全站唯一"已经对"的地方——暖纸 `#f6f2e7`、墨 `#1f1b16`、朱砂 `#9e3b2e`、纸纹、印章、竖排、6px 圆角、零位图请求。**这个语言已经在团队手里，只是没被推广。**

### 1.4 结构层（"不知道怎么用"的真因）

- 22 条路由：4 个学科入口（engineering/science/humanities/interdisciplinary 共用 `ResearchTypePage.js`）、8 个 Agent 路由（共用 `AgentPage.js`，1115 行）、外加 research/writing/computational/readiness/settings/auth/pricing/about/landing/homepage。
- 一条研究流程被拆散：议题（AgentPage 模态）→ 学科（ResearchTypePage）→ 类型 → 准备度（ReadinessPage）→ 工作区（ResearchWorkspace）。每步都是整页跳转，没有全局进度锚点。
- 顶栏 **8 个可点元素**：新建(主色)、任务、搜索、主题、帮助、设置、登录(**主色**)、注册 —— 同一屏两个等权重主按钮；登录态再加"升级 Pro"。
- 标题重复：`document.title` 拼出「ScholarMind · 工作台 · ScholarMind」（`router.js:117` + `:66`）；面包屑「首页 › 工科」与页面 h1「工科」再重复一次。
- 主题 7 套（`variables.css` 6 个 `[data-theme]` 块 + 默认 dark），覆盖极度不均衡：dark 3 处、light 7、pure 6、warm 6、**zen 1、eye-care 1、volcano 1**；三处 UI 暴露 7 套、`Onboarding.js` 写"4 种主题"。
- 认证/持久化：登出不删 `sm_refresh_token`，401 刷新会把 `state.auth` 置回已登录（`TopNav.js:299-306`、`api.js:85-89`）；`uploadedFiles` 从不持久化而对话持久化（`store.js:46,68-75`）。
- 外链单点：`index.html:20-29` 从 jsdelivr 拉 CodeMirror 9 个资源，`<head>` 内无 defer。

---

## 2. 反思：把你的 8 条判断逐条校准

| 你的判断 | 成立度 | 我修正后的根因 | 更优解（不是加特效） |
|---|---|---|---|
| 过于 AI 化 | **成立** | 不是"AI 生成感"，而是**模板指纹**：48px 圆角图标方块模板 5 处、999px 胶囊渐变按钮全站统一、等距卡片 + `translateY(-2px)`、91 处渐变、`text-transform:uppercase` 硬套中文（`pages.css:174`）、无一张实拍/真实界面 | 去模板化靠**具体性**：真实产品截图、学科题图、作者签名式细节、印刷级排版规则；不是换配色 |
| 字体不够好看 | **成立**（但根因不同） | 中文零 webfont + 800/italic 合成 + 字阶失守（13px 用 86 次、12px 60 次、15px 仅 34 次） | 自托管思源宋（标题）+ 思源黑（正文）+ Inter（拉丁数字）+ JetBrains Mono（代码），中文按常用 3500 字子集化，单片 60–200KB（`materials.md` §8） |
| 缺玻璃感/磨砂感 | **部分成立，方向要反** | 你要的是"有材质的空间感"，而 glassmorphism 是 2021 年 AI 模板的标志性符号，2026 再刷一层毛玻璃只会更"AI" | 玻璃只保留在**层与层之间**（模态、抽屉、悬浮播放条）；其余用**光 + 颗粒 + 边缘高光 + 暗角**建立纵深。分级见 §3 |
| 缺呼吸感/自然感 | **部分成立** | 不是没有动效，是**动效多而无效**：8s 呼吸光晕 + 80px 光球 + 2s 弹跳箭头 + 118 处位移 hover，全部与内容无关 | 用节奏 token 收敛（120/260/620/1600ms + 2 条曲线 + 40ms stagger），把动效预算花在"内容显影"上（文本渐显、图表绘制、章节推进、光标呼吸） |
| 前端一团糟、不知如何使用 | **成立**（代码诊断师有异议，见 §4） | 不是"设计糟糕"，是**信息架构失序**：22 路由 / 8 顶栏控件 / 一条流程散在 5 页 | 收敛为 4 个空间：Front（landing/about/pricing/auth）· Desk（工作台）· Studio（研究工作区，6 步向导常驻侧栏）· Settings；顶栏 3 控件 + 头像菜单 |
| 逻辑冲突 | **成立** | 数字自相矛盾：学科 3 vs 4、图表 11 vs 12、主题 4 vs 7；标题三重后缀；双主按钮；登出不彻底 | 建立**单一事实源**（`constants.js` 导出计数，UI 只引用）+ 每屏一个 `btn-primary` |
| 页面呈现不完整 | **成立** | P0-1 reveal 永久隐藏；未登录态整页拦截而无空状态设计；接口 404 静默回落假数据（`AgentPage.js:1038`） | 内容不依赖 JS 才可见（`@media (scripting: none)` 兜底）；三态设计（空/加载/错误）成为组件强制项 |
| 除首页外都有问题 | **不成立，需反转** | 首页最严重（55% 不显示 + 假 96 分评分环 `pages.css:110-127` + "达到 CSSCI 顶刊发表水平" `LandingPage.js:130`） | 先修首页 P0，再谈内页 |
| 信息密度过大 | **成立，但表述要改** | 不是内容多，是**没有层级**：computational 单屏 163 个文本节点、98% ≤13px、仅 2 个 ≥18px；settings 91%；writing 81% | 密度问题用**字阶 + 留白节奏**解决（正文 16px 起、三档层级差 ≥1.6×、单屏 ≤5 个焦点），不是删内容 |
| 文字被压缩 | **成立且有硬证据** | landing 5 处文本被裁切（含 72px h1）；13px 是内页默认 | 见 §3 字阶 |

**两条"不要做"**（避免把问题改得更糟）：
1. **不要全站铺循环视频**。写作台/Agent 对话/研究区与流式输出抢注意力，长停留烤机。视频上限 2 条，且只放 landing hero 与登录页（`materials.md` §6）。
2. **不要为每页配一种风格素材**（雨夜+星云+墨迹+烛光）。10 个来源 = 10 种脏，读到的仍是模板感。

---

## 3. 方向：一套系统，两种基底

电影感不是"更黑 + 更大渐变"，而是**光是唯一的方向性 + 颗粒是唯一的时间性 + 排版承担全部叙事**。学术产品的特殊性在于长阅读，所以做成**后期流程的两个空间**：

### 基底 A · 暗房 Darkroom（默认工作态：工作台 / 研究区 / Agent / 计算）

| Token | 值 | 用途 |
|---|---|---|
| `--bg-base` | `#0A0906` | 暖中性黑（现为偏蓝黑，与琥珀品牌不同源） |
| `--bg-raised` | `#12100C` | 抬升面 |
| `--bg-panel` | `#17140F` | 面板 |
| `--edge` | `1px rgba(255,241,220,0.08)` 内高光 + `0` 外阴影 | 用光建边，不用阴影 |
| `--key-light` | 顶部 `radial-gradient(120% 60% at 50% -10%, rgba(255,238,214,0.06), transparent 70%)` | 单一光源，方向一致 |
| `--vignette` | `radial-gradient(120% 90% at 50% 40%, transparent 55%, rgba(0,0,0,0.45))` | 光学暗角 |
| `--grain` | 内联 SVG `feTurbulence baseFrequency=0.8`，`opacity:.045`，`fixed`，`mix-blend-mode:overlay` | 胶片颗粒，0 请求 |
| `--accent-light` | `#E8A33D` 暖钨丝 | 主光/强调 |
| `--accent-seal` | `#9E3B2E` 朱砂 | 印章式强调（"重要"只用它） |
| `--accent-data` | `#5C7A6B` 灰青 | 数据/链接 |
| 文本 | `#F2EDE4` / `#B5AC9C` / `#7E7565` | 三档，正文对比 ≥7:1 |

### 基底 B · 纸本 Proof（阅读/成稿/设置/定价/关于）

沿用已存在的 `poetry.css` 语言：`--paper #F6F2E7`、`--paper-2 #EFE9D8`、`--ink #1F1B16`、`--ink-soft #5B5348`、朱砂 `#9E3B2E`、玉 `#5C7A6B`；纸纹噪点 `opacity:.025`，无投影，仅单侧 1px 边。纸面正文对比 12.9:1，长阅读优于暗底。

> 为什么不是"7 套主题"：主题是 AI 味的放大器。**7 → 2**（暗房 / 纸本），切换语义从"选一种颜色"变成"选一种工作状态"。其余 5 套先下线，不再承诺维护。

### 排版

- 家族：**思源宋体 SC**（标题 600/900）＋ **思源黑体 SC / Noto Sans SC**（正文 400/500）＋ **Inter**（拉丁与数字，tabular-nums）＋ **JetBrains Mono**（代码/数据）；文学页可挂 **霞鹜文楷**。
- 字阶（1.5 比例）：`12 / 14 / 16 / 20 / 30 / 44 / 66`；**正文 16px 起，中文最小 14px**。
- 行高：正文 1.7，标题 1.15；中文标题 `letter-spacing:-0.01em`；全大写拉丁 `+0.08em`。
- 每屏三档必须有差：标题 ≥ 正文 ×1.6、正文 ≥ 说明 ×1.3；不足即视为层级失败。
- 遮幅：landing 与章节封面用 `aspect-ratio: 2.39/1` 容器（上下各 24px 黑边）；内页不用，避免拥挤。

### 节奏（motion tokens）

```
--dur-1: 120ms   // 反馈（hover/press）
--dur-2: 260ms   // 状态切换（展开/切页）
--dur-3: 620ms   // 场景进入（区块/面板）
--dur-cinema: 1600ms // 显影（仅首屏与章节，且只用 opacity/filter）
--ease-standard: cubic-bezier(.2,0,0,1)
--ease-expo:     cubic-bezier(.16,1,.3,1)
stagger: 40ms
```
只动 `opacity / transform / filter`；**移除 `top/left` 动画**（现有 orb）；`prefers-reduced-motion` 全量降到 0ms。

### 密度与结构

- 内页从"单屏塞满"改为**纵向三段**：场景（我在哪/下一步）→ 证据（数据/文档/对话）→ 动作（唯一 CTA）。左栏 sticky 承担导航，右栏 8 列正文 + 4 列证据。
- 单屏焦点 ≤5；每屏 `btn-primary` 恰好 1 个。
- 内页允许滚动，且必须有一个"滚动才出现"的叙事段（对应现存 `reveal`，但需真正接线）。

### 素材层（三档预算）

| 档 | 内容 | 体积 | 落点 |
|---|---|---|---|
| L0 程序化 | 颗粒、暗角、key light、遮幅、纸纹 | **<2KB** | 全站 |
| L1 静帧（CC0/PD） | 每学科 1 张题图、about 团队、写作台纸纤维 | ≤120KB/张（WebP） | 学科页、about、写作台 |
| L2 影片（免商用许可） | Mixkit #47285 光尘（3.41MB→**210KB**，`-crf 33 -vf scale=960:-2,fps=20`）、#508 墨迹 | ≤600KB/条，9s 循环、poster 首帧、`prefers-reduced-motion` 换静帧 | landing hero、登录页（共用缓存） |

---

## 4. 团队交叉校验：谁纠正了谁

| 结论 | 谁提出 | 复核结果 |
|---|---|---|
| 学科路由 7 个 | lead 初判 | ❌ 实为 **4 个**（`router.js:42-45`），Agent 路由 8 个。以 `code.md` 为准 |
| "全站零 webfont" | designer | ❌ 静态取证伪影；生产 Vite 会复制 `public/`。真缺陷是**中文零 webfont + 800 合成** |
| "文字压缩/密度过大" | lead（用户判断） | ✅ lead 用 91%/98%/81% 实测坐实；`code.md` 声明"代码无法判定，只能给约束"——分工正确，不该由代码报告下结论 |
| "prefers-reduced-motion 覆盖不足（3 处）" | lead 初判 | ❌ `base.css:290` 已有 `*` 全局降级；真实问题在"动效无效"而非"未降级" |
| "research 页有 4 个空面板" | lead 初判 | ⚠️ 部分是 `<summary>项目与功能状态` 折叠区，整页是登录拦截页；表述已修正 |
| "landing 55% 不可见" | designer | ✅ lead 独立复核：`grep -rn "visible" --include=*.js` 无输出，成立 |

---

## 5. 落地路线（先不写业务代码，按此顺序）

| 阶段 | 内容 | 验收 |
|---|---|---|
| **S0 止血**（0.5d） | 修 P0-1 reveal（接 IntersectionObserver 或改纯 CSS 滚动动画）、P0-2 遮罩 cleanup、P0-4 补 `--accent-teal-dim`；移除首页硬编码 96 分环与"顶刊"承诺文案 | 首页 11 个区块可见；切页无残留遮罩；无 JS 时内容仍可见 |
| **S1 字与光**（2d） | 子集化思源宋/黑并自托管；改写 `variables.css` 字体与字阶层；建 `--key-light / --grain / --vignette / --edge` 四个材质层；表面层级提到 ≥1.25:1 | 中文在所有平台字形一致；正文 16px 覆盖 ≥85% 文本；≤13px 占比 ≤15% |
| **S2 空间与节奏**（2d） | 4 空间收敛、顶栏 3 控件、主题 7→2、motion token、上下三档层级、单屏单 CTA | 顶栏可点元素 ≤4；每页 `btn-primary` = 1；减动效后 reduced-motion 全绿 |
| **S3 素材与文案**（1.5d） | 2 条影片 + 5 张静帧 + 程序化纹理；按 `copy.md` Top-10 改写；统一计数事实源 | 首屏 ≤350KB；无问句式标题；学科/图表/主题数字三处一致 |
| **S4 结构重构**（后续） | Studio 6 步向导常驻、章节式滚动叙事、空/加载/错误三态组件化 | 新用户 3 分钟内走完 议题→工作区；无整页空白态 |

---

## 6. 附：证据与复现

```
# 起静态取证服务（仅取证用；生产请用 npm run build:frontend）
python -m http.server 5173 --bind 127.0.0.1   # cwd = src/frontend
node tmp/ui-audit/recapture.mjs   # 12 页截图 + 指标 → tmp/ui-audit/shots2/
node tmp/ui-audit/metrics.mjs     # 字号分桶 / 裁切统计
```

成员报告：`design.md`（296 行）· `code.md`（278 行）· `materials.md`（770 行）· `copy.md`（446 行）· `material-board.html`（8 张可预览素材卡，0 外部请求）。
