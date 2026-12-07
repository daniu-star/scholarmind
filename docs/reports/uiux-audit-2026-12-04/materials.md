# ScholarMind 电影化素材库与实现配方（materials.md）

> 交付人：material-scout ｜ 日期：2026-12-04 ｜ 共享任务：task-3
> 配套评审页：[`tmp/ui-audit/material-board.html`](../../../tmp/ui-audit/material-board.html)（纯 CSS+内联 SVG，双击即可打开，无需联网）
> 范围：只做素材与配方，不改 `src/` 任何文件。

---

## 0. 结论先行（30 秒版）

| 项 | 结论 |
|---|---|
| **5 个最推荐素材** | ① Mixkit《Dust floating on black background》(#47285) ② Mixkit《Film grain close up》(#26657) ③ Mixkit《White and black ink underwater》(#508) ④ Mixkit《Abstract light leak reflection》(#30728) ⑤ Wikimedia Commons《Scanned image with paper texture》(Public Domain) |
| **一套字体组合** | 标题 **思源宋体 SC Bold/Heavy**（OFL）+ UI **Inter**（现有，OFL）+ 正文中文 **思源黑体 SC / Noto Sans SC**（OFL）+ 数字等宽 **JetBrains Mono**（OFL）；文学性页面额外挂 **霞鹜文楷 LXGW WenKai**（OFL） |
| **3 条不要做** | ① 全站满屏循环视频（尤其写作/对话/阅读页）② 每页各自的风格素材拼贴（10 个来源 = 10 种脏）③ 直接把 4K 原始 mp4 / 未子集的 12MB 中文字体扔进 `public/` |
| **核心判断** | ScholarMind 是**长时阅读型产品**，电影感应来自「光 + 颗粒 + 玻璃 + 极慢运动」，而不是「视频素材」。视频只在 **landing hero / 登录页 / 章节封面** 这三类"非阅读态"画面上出现，全站合计 **2 条**。 |

**关键实测数据（本机真实测量，非估算）**

- Mixkit #47285：1280×720 / 25fps / 10.36s / **3.41 MiB**；用 `ffmpeg -crf 33 -vf scale=960:-2,fps=20` 重编后 **210 KB**，720px/15fps/CRF35 **102 KB**（详细命令见 §4.0）。
- Noto Serif SC 700 通过 Google Fonts CSS API 返回 **101 个 `unicode-range` 切片**，CSS 体积 114,446 B，单片 **2–44 KB**，首屏通常只命中 3–8 片 ≈ **60–200 KB**（实测见 §2.5.4）。
- Wikimedia Commons 纸张纹理：1360×532 / **109 KB** / Public Domain。

---

## 1. 现状与约束（配方必须贴合的真实代码）

### 1.1 前端现状（读代码确认）

| 事实 | 证据 |
|---|---|
| 页面共 12 个：Landing / Home / Agent / Writing / Research / Pricing / Settings / Auth / About / Computational / ResearchType / Readiness | `src/frontend/src/pages/*.js` |
| 样式为手写 CSS 6 个文件，`variables.css` 26.7KB（≈693 行）；`components.css` 120KB（≈3726 行） | `src/frontend/src/styles/` |
| 无任何图片/纹理/视频资产，`public/` 下只有 7 个 woff2 | `src/frontend/public/fonts/` |
| 现有字体栈：`--font-serif: 'Source Serif 4','Noto Serif SC',Georgia`；`--font-sans: 'Inter','Noto Sans SC',...`；`--font-mono: 'JetBrains Mono',...` | `variables.css:136-138` |
| **拉丁字形已自托管（Inter 4 档 + Source Serif 4 3 档），但 `Noto Serif SC` / `Noto Sans SC` 没有落盘 → 中文实际走系统字体**，这才是"没有电影感"的根因之一 | 同上 + `public/fonts/` 无 CJK 文件 |
| 已有 `backdrop-filter: blur(8/12/16px)` 用法 3 处 + 导航 scrolled 态，说明玻璃语言已存在、只是没有噪点与边缘高光 | `components.css:1661,2505,3151`；`layout.css:11,70,143`；`pages.css:7` |
| Landing 已有 `.landing-hero-aura`（3 层 radial-gradient + `blur(30px)` + `aura-breath 8s`） | `pages.css:16` |
| **全站 CSS 中搜不到 `feTurbulence` / 噪点 / 颗粒** → 暗色面是"死的纯色"，这正是"没有材质"的直接原因 | `grep feTurbulence\|noise\|grain src/styles/*.css` 无命中 |

### 1.2 设计 token（配方要复用，不要新造）

```
--bg-base #0D1117   --bg-primary #0F1419   --bg-card #1A1F26   --bg-elevated #1E242C
--accent-brand #F59E0B   --accent-amber-hover #D97706   --accent-brand-glow rgba(245,158,11,.20)
--text-primary / --text-secondary / --text-tertiary   --gradient-accent
```

**电影化的正确做法不是换色，而是给这套琥珀 + 冷灰加"空气"**：颗粒（介质感）、光晕（光源感）、玻璃（景深）、极慢运动（呼吸感）。

### 1.3 预算口径（全文统一）

| 项 | 上限 | 说明 |
|---|---|---|
| 首屏（FCP 前）新增资产 | **≤ 300 KB** gzip 后 | 含字体切片、poster、CSS |
| 单条背景视频 | **≤ 2.5 MB**，目标 300–800 KB | 循环 ≤ 12s，无音轨，`faststart` |
| 单页总资产 | **≤ 4 MB** | 不含用户上传内容 |
| 并发 `backdrop-filter` 元素 | **≤ 3** | 移动端 ≤ 1 或直接关闭 |
| 同时运行的 rAF 动画 | **≤ 1** | 颗粒/粒子/视差只能三选一 |

---

## 2. 素材库

> 许可与链接说明：下表所有 URL 均为本次**实际抓取验证**过的地址（HTTP 状态见 §7 验证记录）。
> 状态码 `200` = 已取到内容；`403` = 站点反爬（Cloudflare）**页面真实存在但不建议硬编码直链**；`000` = 本机网络不可达。
> 视频直链采用 Mixkit CDN 的稳定模式 `https://assets.mixkit.co/videos/{id}/{id}-{720|360}.mp4`，**已用 HEAD 逐个验证 200 并读出 `Content-Length`**。

### 2.1 背景氛围视频循环（主源：Mixkit，免费商用、免署名）

**许可**：Mixkit Stock Video Free License（商品页原文："Free Download — Download this free stock video clip for commercial or personal use, under the Mixkit Stock Video Free License"）。可免费商用、无需署名；**不得把素材本身当作 stock 再分发/转售**。许可页：[mixkit.co/license](https://mixkit.co/license/)（页面为 SPA，本机只能确认 URL 可达，未能提取全文——**上线前请人工复核该页原文**）。

| 名称 | 直链 | 许可 | 格式与分辨率 | 体积（实测） | 适用页面/组件 | 明暗适配 | 降级方式 |
|---|---|---|---|---|---|---|---|
| Dust floating on black background #47285 ⭐ | [页面](https://mixkit.co/free-stock-video/dust-floating-on-black-background-47285/) ／ [720p](https://assets.mixkit.co/videos/47285/47285-720.mp4) ／ [360p](https://assets.mixkit.co/videos/47285/47285-360.mp4) | Mixkit Free | mp4 H.264 · 1280×720 · 25fps · 10.36s · 无音轨 | **3.41 MB** / 0.68 MB；重编 960px 后 **210 KB** | Landing hero、登录页、章节封面 | 仅深色（黑底正片叠底）；浅色需 `filter: invert(1)` 或改 CSS 尘埃 | poster 静态噪点图 → 再降级为 CSS `feTurbulence` 颗粒 |
| Film grain close up #26657 ⭐ | [页面](https://mixkit.co/free-stock-video/film-grain-close-up-26657/) ／ [720p](https://assets.mixkit.co/videos/26657/26657-720.mp4) ／ [360p](https://assets.mixkit.co/videos/26657/26657-360.mp4) | Mixkit Free | mp4 · 1280×720 · 无音轨 | **3.99 MB** / 0.87 MB | 全站"胶片介质"叠层（`mix-blend-mode: overlay`） | 深/浅均可（叠层模式相反：浅色用 `multiply`） | 直接用 §4.1 的 SVG `feTurbulence`（0 KB、更好控） |
| White and black ink underwater #508 ⭐ | [页面](https://mixkit.co/free-stock-video/white-and-black-ink-underwater-508/) ／ [720p](https://assets.mixkit.co/videos/508/508-720.mp4) ／ [360p](https://assets.mixkit.co/videos/508/508-360.mp4) | Mixkit Free | mp4 · 1080×720 与 1920×1080 两档可选 · 24fps · 16s | **4.81 MB** / 0.91 MB | Landing 第二屏"思想扩散"隐喻、About 章节左栏 | 深色（黑白墨在暗底需 `invert`+`screen`）；浅色原生好看 | 静态墨迹 poster（截图裁切）→ CSS 渐变模糊 |
| Abstract light leak reflection #30728 ⭐ | [页面](https://mixkit.co/free-stock-video/abstract-light-leak-reflection-30728/) ／ [360p](https://assets.mixkit.co/videos/30728/30728-360.mp4) | Mixkit Free | mp4 · 无音轨 | **1.50 MB**（360p，本机未挂 720p 变体） | 转场/章节之间的 0.6–1.2s 过场叠层 | 深色（`screen`）；浅色几乎不可见 → 改用 CSS light-leak | 无视频时用 §4.3 的双层 radial-gradient 光斑 |
| Abstract video of space covered by a nebula #30076 | [页面](https://mixkit.co/free-stock-video/abstract-video-of-space-covered-by-a-nebula-and-stars-30076/) ／ [720p](https://assets.mixkit.co/videos/30076/30076-720.mp4) ／ [360p](https://assets.mixkit.co/videos/30076/30076-360.mp4) | Mixkit Free | mp4 · 无音轨 | **2.90 MB** / 0.52 MB | 无。**仅作为"产品不走科幻"的反例对照**，或 About 页"宇宙尺度"单帧 | 深色 only | 单帧静态图 |
| Candle flame on black background #6925 | [页面](https://mixkit.co/free-stock-video/candle-flame-on-black-background-6925/) ／ [720p](https://assets.mixkit.co/videos/6925/6925-720.mp4) ／ [360p](https://assets.mixkit.co/videos/6925/6925-360.mp4) | Mixkit Free | mp4 · 无音轨 | **8.42 MB** / 1.77 MB | 只在"深夜专注模式"彩蛋，不做常驻 | 深色 only | CSS 烛光呼吸（§4.3 的单点暖光） |
| Book being leafed through #3819 | [页面](https://mixkit.co/free-stock-video/book-being-leafed-through-seen-in-detail-3819/) ／ [720p](https://assets.mixkit.co/videos/3819/3819-720.mp4) | Mixkit Free | mp4 · 无音轨 | **5.30 MB** / 1.08 MB | 导出/提交论文成功的 1.5s 仪式感过场 | 深/浅均可（偏低饱和） | 纸张纹理 + 上移动画 |
| Hand runs through book spines in library #50726 | [页面](https://mixkit.co/free-stock-video/a-hand-runs-through-the-book-spines-in-the-library-50726/) ／ [720p](https://assets.mixkit.co/videos/50726/50726-720.mp4) | Mixkit Free | mp4 · 无音轨 | **2.49 MB** / 0.50 MB | 综述阶段"文献扫描"进度页（唯一适合"内容相关"的视频） | 深色偏暖 | 静态书脊图 + 进度条 |
| 35 mm film and its reflection #47099 | [页面](https://mixkit.co/free-stock-video/35-mm-film-and-its-reflection-on-a-mirror-surface-47099/) ／ [720p](https://assets.mixkit.co/videos/47099/47099-720.mp4) | Mixkit Free | mp4 · 无音轨 | **6.50 MB** / 1.30 MB | 不建议（太"影视行业"） | — | — |

**其他站点（入口可达，但直链需站内获取，本机无法逐条验证）**

| 站点 | 已验证入口 | 许可 | 结论 |
|---|---|---|---|
| Coverr（雨夜/城市夜景质量好） | [coverr.co/stock-video-footage/rainy-night](https://coverr.co/stock-video-footage/rainy-night)（**200**）；[license 页](https://coverr.co/license)（**200**） | Coverr License：免费商用、免署名 | 可用，但页面为 JS 渲染，本机只抓到 CDN 模板片段（`cdn.coverr.co/videos/.../1080p.mp4` 模式），**不要在代码里硬编码 id**，必须人工从页面下载后自托管 |
| Pexels | 搜索页与许可页均 **403**（Cloudflare 反爬） | Pexels License：免费商用、免署名 | **不作为主源**。可取但需人工浏览下载；本文不提供任何 Pexels 硬编码直链（无法验证 = 不写） |
| NASA Image and Video Library | [images.nasa.gov](https://images.nasa.gov/)（**200**）、API `https://images-api.nasa.gov/search?q=...`（**200**，已实测返回 JSON） | NASA 素材一般不受版权保护（公共领域），官方要求不得暗示 NASA 背书 | **视频不适合做背景**：实测 `~small` 档 24 MB、`~medium` 36 MB、`~large` 78 MB。**只用静帧**，且必须在页面上做 `<picture>` + 压缩后再用 |
| Internet Archive | 未逐条验证 | 逐条不同（多为 PD / CC） | **不建议**：来源杂、画质不可控、许可能力需逐条查，性价比低于 Mixkit |

### 2.2 静态纹理

> 原则：**纹理优先级 = SVG 自生成 > 1 张公共领域扫描件 > 下载 PNG 包**。
> 理由在 §4.1 展开：颗粒用 PNG 是 200–800 KB 的固定成本且无法随主题调色；`feTurbulence` 是 1–2 KB、分辨率无关、可调 opacity/频率。

| 名称 | 直链 | 许可 | 格式与分辨率 | 体积 | 适用 | 明暗适配 | 降级 |
|---|---|---|---|---|---|---|---|
| 35mm 胶片颗粒（生成式，**推荐**） | 见 §4.1 的 inline SVG `feTurbulence`（无外部文件） | 自有（代码） | SVG filter，任意分辨率 | **≈1.2 KB** 内联 | 全站叠层 `::after`，opacity 0.035–0.06 | 深色 `overlay`；浅色 `multiply`（opacity 0.03–0.05） | 不支持 SVG filter 的环境 → `background: repeating-conic-gradient` 近似 |
| 纸张纤维（公共领域扫描件）⭐ | [文件页](https://commons.wikimedia.org/wiki/File:Scanned_image_with_paper_texture.jpg) ／ [直链](https://upload.wikimedia.org/wikipedia/commons/d/d7/Scanned_image_with_paper_texture.jpg) | **Public domain**（1876 年扫描书页，无署名要求） | JPEG · 1360×532 · 灰度 | **109 KB** | "论文纸"质感：写作工作台预览底、报告导出封面 | 深色：`opacity .06` + `mix-blend-mode: screen`；浅色：`opacity .35` + `multiply` | 不加载，退化为纯色 `--bg-elevated` |
| Marbled paper（大理石纹纸） | [文件页](https://commons.wikimedia.org/wiki/File:Marbled-Paper_Endless-Background_1200x1600px.jpg) | **CC BY-SA 3.0**（需署名 + 相同方式共享） | JPEG · 1600×1200 | 1.44 MB | ❌ **不推荐进产品**：ShareAlike 会传染到你的作品与品牌素材，且体积过大 | — | — |
| 暗角 vignette | 纯 CSS `radial-gradient`（§4.3） | 自有 | CSS | **0 KB** | 所有全屏背景的收边 | 深/浅通用（浅色 opacity 减半） | — |
| 光晕 / 光斑 bokeh | 纯 CSS 多层 radial-gradient（§4.3） | 自有 | CSS | **0 KB** | hero、空状态、加载态 | 深色为主 | — |
| 划痕 / 灰尘点 | SVG `feTurbulence` + 少量手绘 `line`（§4.1 变体 B） | 自有 | SVG | **< 2 KB** | 仅 About/年份回顾等叙事页 | 深色 | 去掉 |
| 渐变网格（mesh gradient） | 纯 CSS 多层 `radial-gradient` + `blur(60px)` | 自有 | CSS | 0 KB | 卡片底、定价档位底 | 双主题各一套值 | — |

### 2.3 光影叠层

| 名称 | 直链 | 许可 | 格式 | 体积 | 适用 | 明暗 | 降级 |
|---|---|---|---|---|---|---|---|
| light leak 视频 | [Mixkit #30728](https://mixkit.co/free-stock-video/abstract-light-leak-reflection-30728/) / [#48013](https://mixkit.co/free-stock-video/blue-lights-leaks-overlay-48013/)（[720p](https://assets.mixkit.co/videos/48013/48013-720.mp4) 7.82 MB / [360p](https://assets.mixkit.co/videos/48013/48013-360.mp4) 1.55 MB） | Mixkit Free | mp4 | 1.5–7.8 MB | 章节过场（一次性播放，不循环） | 深色 | CSS 光斑 |
| anamorphic 拉丝光晕 | **纯 CSS**（§4.3 的椭圆 + `filter: blur` + 横向 `scaleX(6)`） | 自有 | CSS | 0 KB | hero 标题后方、定价 "推荐" 档 | 深色最佳；浅色需降到 0.06 | 关掉 |
| 体积光（god rays） | **纯 CSS**：`repeating-linear-gradient(105deg, transparent 0 40px, rgba(255,255,255,.03) 40px 41px)` + `mask-image` 横向渐隐 | 自有 | CSS | 0 KB | 登录页左上、landing 背景 | 深色 | 关掉 |
| 渐变网格 | **纯 CSS**：4 层 radial-gradient（琥珀/青灰/深蓝/to transparent）+ `filter: blur(80px)` | 自有 | CSS | 0 KB | 卡片背景、空状态 | 双主题 | 单层渐变 |
| 胶片划痕/门闪（flicker） | **纯 CSS** `animation: opacity 0.06s steps(2)` 偶发一次 | 自有 | CSS | 0 KB | ❌ 不建议常驻：会触发晕动敏感与"廉价复古" | — | — |

### 2.4 调色与镜头语言参考（只做 mood reference，**不搬运任何画面**）

> 用法：把下表"可转成的 token"直接写进设计变量，而不是去找素材拼贴。这是"电影感"最便宜、最不侵权、也最统一的一条路。

| # | 作品 | 可查链接（本次已验证 200） | 可借鉴的**具体手法** | 转成 ScholarMind token |
|---|---|---|---|---|
| 1 | 《银翼杀手 2049》Blade Runner 2049 (2017) | [en](https://en.wikipedia.org/wiki/Blade_Runner_2049) ／ [zh](https://zh.wikipedia.org/wiki/%E9%93%B6%E7%BF%BC%E6%9D%80%E6%89%8B2049) | 琥珀暖光源 vs 青灰环境光的**互补对比**；大面积无信息暗部；雾中单光源硬边 | 已有 `#F59E0B` 就是琥珀；把冷灰 `#0F1419` 提到 `#121A20`（带一点青）；暗部再加 `rgba(90,130,150,.06)` 青雾 |
| 2 | 《降临》Arrival (2016) | [en](https://en.wikipedia.org/wiki/Arrival_(film)) | **雾面柔光 + 低饱和 + 无高光溢出**；大量留白；竖直构图；信息以"慢慢浮现"为主 | hero 光晕 `blur` 从 30px → 60–80px，`saturate(.85)`；标题出现用 1.2s 淡入而非弹跳 |
| 3 | 《沙丘》Dune (2021) | [en](https://en.wikipedia.org/wiki/Dune_(2021_film)) | **单色调（沙色）+ 巨大负空间 + 硬日光 + 极小人物** | 卡片间距从 16px 提到 24–32px；用"一个巨大的、几乎空的容器"做章节封面 |
| 4 | 《星际穿越》Interstellar (2014) | [en](https://en.wikipedia.org/wiki/Interstellar_(film)) | 冷白 + 尘埃颗粒 + 长焦压缩感 | 尘埃视频只做 8% 不透明度的"空气"，不做主体 |
| 5 | 《七宗罪》Se7en (1995) | [en](https://en.wikipedia.org/wiki/Se7en) | 高反差、雨、**湿表面反光**、几乎无中间调 | 玻璃卡片边缘 1px 高光 = "湿面"；暗部压到 `#080B0E`，中间调砍掉 |
| 6 | 《花样年华》(2000) | [en](https://en.wikipedia.org/wiki/In_the_Mood_for_Love) | 暖橙 + 深绿互补、**遮挡构图**（前景虚化框住主体）、慢门拖影 | 用"前景半透明色块 + blur"给弹窗做遮挡；转场用 240ms 拖影感 opacity |
| 7 | 《英雄》(2002) | [en](https://en.wikipedia.org/wiki/Hero_(2002_film)) | **按段落换主色**（红/蓝/白/绿），单段内极致单一 | 分阶段换 accent：选题=蓝、综述=绿、写作=琥珀、外审=红、润色=紫（正好对齐现有 5 个 `--accent-*`） |
| 8 | 《罗马》Roma (2018) | [en](https://en.wikipedia.org/wiki/Roma_(2018_film)) | 黑白 + 高动态范围 + 固定机位长镜 | 空状态/加载态用"固定机位"：画面完全静止，只有 1 个元素极慢移动 |
| 9 | 《奥本海默》Oppenheimer (2023) | [en](https://en.wikipedia.org/wiki/Oppenheimer_(film)) | 黑白与彩色双轨、脸部特写、**颗粒是叙事的一部分** | 颗粒 opacity 随"严肃模式"（外审/引用核对）提高 0.02 |
| 10 | 《月光男孩》Moonlight (2016) | [en](https://en.wikipedia.org/wiki/Moonlight_(2016_film)) | 青蓝 + 洋红的霓虹反射、肤色暖 | 夜间模式可让 accent 偏青蓝，但**必须保留琥珀作为唯一 CTA 色** |
| 11 | 《刺客聂隐娘》(2015) | [en](https://en.wikipedia.org/wiki/The_Assassin_(2015_film)) | 绢本青绿、**静止长镜 + 呼吸式微动**、雾 | 呼吸光周期 10s（本文件推荐值）就来自这种"几乎不动"的节奏 |
| 12 | 《布达佩斯大饭店》(2014) | [en](https://en.wikipedia.org/wiki/The_Grand_Budapest_Hotel) | 粉紫粉彩 + 绝对对称 —— **反向参考** | ❌ 明确不做：高饱和粉彩会让学术产品显得轻浮；仅取"对称"用于定价卡片 |

### 2.5 字体

#### 2.5.1 候选与许可

| 字体 | 官方下载（已验证） | 许可 | 是否需署名 | 体积（全量，估） | 评价 |
|---|---|---|---|---|---|
| **思源宋体 Source Han Serif SC** | [github.com/adobe-fonts/source-han-serif/releases](https://github.com/adobe-fonts/source-han-serif/releases/latest)（200）／[LICENSE](https://raw.githubusercontent.com/adobe-fonts/source-han-serif/master/LICENSE.txt)（200，SIL OFL 1.1） | **OFL 1.1** | 否 | 单字重 OTF ≈ 16–20 MB，woff2 ≈ 5–7 MB | ✅ **标题首选**（现有 `--font-serif` 已点名它，只是没落盘） |
| **思源黑体 Source Han Sans SC** | [github.com/adobe-fonts/source-han-sans/releases](https://github.com/adobe-fonts/source-han-sans/releases/latest)（200） | **OFL 1.1** | 否 | 单字重 OTF ≈ 12–16 MB（网络实测同类 TTF 12.3 MB） | ✅ 正文中文首选，与 Inter 同源（都是 Adobe/Google 系） |
| **霞鹜文楷 LXGW WenKai** | [github.com/lxgw/LxgwWenKai/releases](https://github.com/lxgw/LxgwWenKai/releases/latest)（200）／[屏幕阅读版](https://github.com/lxgw/LxgwWenKai-Screen)（200） | **OFL 1.1** | 否 | GB 版 ≈ 8–12 MB | ✅ 只用于引言/诗句/About 叙事，**不做 UI 正文** |
| **寒蝉活楷体 ChillHuoKai** | [github.com/Warren2060/ChillMovableType](https://github.com/Warren2060/ChillMovableType)（200） | **OFL 1.1**（[字体站说明](https://www.zishuai.com/freefonts/24387.html)） | 否 | ≈ 8–10 MB（GB2312 6763 字） | ⚠️ 只做"印刷斑驳"的装饰性大标题；**不可做正文**（作者自己说明不适合严肃阅读） |
| **MiSans（小米）** | [hyperos.mi.com/font/zh/download/](https://hyperos.mi.com/font/zh/download/)（200） | **自有免费商用许可（非 OFL）** | 否 | 多字重，全量很大 | ⚠️ 可用但**必须遵守其协议**（禁止单独售卖字体、禁止修改后再分发等，以官网为准）；建议只做 UI 备选 |
| **HarmonyOS Sans（华为）** | 官方开发者页：[developer.huawei.com/consumer/cn/doc/design-guides/font-0000001157868583](https://developer.huawei.com/consumer/cn/doc/design-guides/font-0000001157868583)（本机 **000 不可达**，需你在浏览器打开） | **专有字体，免费商用**（[维基条目](https://zh.wikipedia.org/wiki/HarmonyOS_Sans)载明"免费商用"） | 否 | 多字重 | ⚠️ **未在本文完成验证**：官方页本机不可达，许可为专有而非 OFL。**不建议作为主字体**，仅在你能亲自核对官方协议时使用 |
| **JetBrains Mono** | [jetbrains.com/lp/mono](https://www.jetbrains.com/lp/mono/) | OFL 1.1 | 否 | 单字重 ≈ 90–120 KB woff2 | ✅ 数字/代码/引用编号（现有 `--font-mono` 已点名） |
| **Inter** | 已自托管于 `public/fonts/`（4 档，每档 23–24 KB） | OFL 1.1 | 否 | 已有 | ✅ 拉丁与数字的默认 |

#### 2.5.2 三组中英搭配建议

| 组合 | 标题（中文） | UI 正文（中英混排） | 数字/代码 | 适用页面 | 气质 |
|---|---|---|---|---|---|
| **A. 学术正式（推荐为默认）** | 思源宋体 SC Bold/Heavy | Inter + 思源黑体 SC Regular/Medium | JetBrains Mono（`tabular-nums`） | 全站默认；写作工作台、定价、设置 | 论文/出版物，克制的权威感 |
| **B. 文学叙事** | 思源宋体 SC Bold（正文标题）/ 霞鹜文楷 GB（引言、诗行、加载文案） | Inter + 思源黑体 SC | Inter `font-feature-settings:"tnum"` | Landing hero 副标题、About、空状态、加载语 | 人文、手稿、温度 |
| **C. 现代产品** | 思源宋体 SC SemiBold（仅 H1） | MiSans / HarmonyOS Sans（如已核对协议）+ Inter | JetBrains Mono | Agent 对话、研究工作区、面板类 | 干净、屏幕优化、信息密度高 |

**落地建议（务实版）**：先做 **A**。现有代码已经在 `--font-serif` / `--font-sans` 里点名了正确的家族 ——**只差把 CJK 子集字体文件放进去**，不需要改任何组件代码。

#### 2.5.3 具体改法（3 行 CSS，不动组件）

```css
/* src/frontend/src/styles/base.css 顶部（新增 @font-face 后） */
@font-face{
  font-family:'Source Han Serif SC';
  src:url('/fonts/SourceHanSerifSC-Bold.subset.woff2') format('woff2');
  font-weight:700; font-display:swap;
  unicode-range:U+3400-4DBF,U+4E00-9FFF,U+3000-303F,U+FF00-FFEF; /* 只接管 CJK */
}
/* variables.css:136 把 'Noto Serif SC' 前面插入自托管家族 */
--font-serif: 'Source Serif 4','Source Han Serif SC','Noto Serif SC',Georgia,serif;
```

#### 2.5.4 子集化（体积从 5–7 MB 降到可用区间）

```bash
# 1) 安装（含 woff2 所需 brotli）
pip install "fonttools[woff]" brotli

# 2) 语料：把站点真实用到的字收敛出来（不要只扫 HTML，要合并渲染后的文本）
#    推荐做法：构建时对 dist 跑一遍，或用 Playwright 抓 document.body.innerText 去重
python - <<'PY'
import re,pathlib
chars=set()
for p in pathlib.Path("src/frontend/src").rglob("*.js"):
    chars |= set(re.findall(r"[\u3000-\u9fff\uff00-\uffef]", p.read_text(encoding="utf-8")))
chars |= set("，。、；：？！“”‘’（）《》〈〉—…·")
pathlib.Path("tmp/corpus.txt").write_text("".join(sorted(chars)), encoding="utf-8")
print("唯一汉字数:", len(chars))
PY

# 3) 子集化（一次一条命令，产出 woff2）
pyftsubset SourceHanSerifSC-Bold.otf \
  --text-file=tmp/corpus.txt \
  --unicodes="U+0020-007E,U+00A0-00FF,U+2000-206F,U+3000-303F,U+FF00-FFEF" \
  --layout-features='*' --flavor=woff2 --with-zopfli \
  --output-file=src/frontend/public/fonts/SourceHanSerifSC-Bold.subset.woff2
```

**真实体积基准（本机实测，非估算）**：Google Fonts 的 `Noto Serif SC 700` CSS 返回 **101 个 `unicode-range` 切片**，CSS 共 114,446 B，切片单片 **2–44 KB**；中文页面首屏通常只命中 **3–8 片 ≈ 60–200 KB**。
→ **结论：自托管时照抄这个策略最稳** —— 不要做成"一个 1.2 MB 的大 woff2"，而是按 `unicode-range` 切成 8–20 个文件（用 `pyftsubset --unicodes=U+4E00-4EFF` 之类逐段产出，或直接用 [font-range](https://www.npmjs.com/package/font-range) 工具按 Google 的切片规则生成）。这样首屏只付 60–200 KB。

**字体预算表**

| 场景 | 允许加载 | 目标体积 |
|---|---|---|
| 首屏（Landing/Login） | 拉丁 Inter Regular/Medium（已有）+ 宋体标题切片 | ≤ 120 KB |
| 阅读页（写作/研究） | 宋体标题 + 黑体正文切片 + Mono | ≤ 260 KB |
| 移动端 | 关闭装饰字体（霞鹜文楷/寒蝉），只留 2 个切片 | ≤ 90 KB |

---

## 3. 页面映射（材质 / 光 / 动效 / 强度）

**强度分级**：`0` = 不加；`1` = 只有静态纹理或一次性光；`2` = 静态纹理 + 呼吸光（无视频）；`3` = 视频/重光效（仅限非阅读态）。

| 页面 | 文件 | 材质 | 光 | 动效 | 强度 | 为什么 |
|---|---|---|---|---|---|---|
| **Landing hero** | `LandingPage.js` | 胶片颗粒 0.05 + 尘埃视频（唯一允许的满屏视频） | 三层：琥珀 aura（现有，blur 提到 60px）+ 青灰补光 + 底部 vignette | 尘埃循环（视频）；标题 1.2s 淡入上移 8px；呼吸光 10s | **3** | 唯一的"海报位"，用户在这里只做一件事：决定要不要往下滚。可以奢侈 |
| **Homepage 学科入口** | `HomePage.js` | 只保留纸张/颗粒 0.03；学科卡 = 玻璃 1 档 | 卡片 hover 时卡片自身 1 道边缘高光（不叠全屏光） | 卡片 hover `translateY(-2px)` 200ms；无持续动画 | **2** | 这是"选择"，不是"观赏"；这里的电影感来自**克制的间距**（Dune 式负空间），不是光 |
| **Agent 对话** | `AgentPage.js` | **噪点 0.02（几乎不可见）+ 无玻璃** | 无全屏光；只有打字指示器一点呼吸 | 只有"思考中"的 3 点呼吸（1.6s）；**禁止**背景视频 | **1** | 阅读 + 输入的长时停留页。任何背景运动都会和流式输出抢注意力 |
| **写作工作台** | `WritingWorkspace.js` | 纸张纹理（Commons #1，opacity 0.06 screen）只铺在"预览/正文"区 | 无。正文区必须接近纯色 | **零**：正文区域不允许任何循环动画 | **1**（仅静态） | 这是产品的核心价值区：用户在这里读自己写的 8000 字。**零动效是特性不是缺陷** |
| **研究工作区** | `ResearchWorkspace.js` | 颗粒 0.03 + 面板玻璃（1 层） | 侧栏顶部 1 道柔光（静态） | 唯一的动效给"进度/时间线"；不用装饰动画 | **2** | 信息密度最高，玻璃只用于**层级区分**（浮动面板 vs 底图），不是装饰 |
| **定价** | `PricingPage.js` | 无纹理（保持干净）；推荐档卡片 = 玻璃 2 档 + 1px 琥珀边 | 推荐档后方 1 团低强度呼吸光（12s） | 呼吸光 12s（全页唯一） | **2** | 定价要"确定感"，颗粒和视频会削弱信任；只给"这一个方案"打光 |
| **设置** | `SettingsPage.js` | 无 | 无 | 无 | **0** | 设置页的美德是无聊与可预期 |
| **登录** | `AuthPage.js` | 颗粒 0.05 + 半幅光斑（左侧） | 左侧 1 团 8s 呼吸 + 1 道体积光 | 呼吸光 8–10s；登录成功一次性 light leak（0.8s） | **3** | 用户只停留 5 秒，且不在阅读；这是第二个可以"奢侈"的页面 |
| （补充）About / Computational / Readiness | 其他 | 颗粒 0.04 | 章节封面可用 1 帧 nebula/ink 静图 | 滚动视差（仅 desktop） | **2** | 叙事页可略高，但**不要**再上第二条视频 |

**全站合计**：视频 **2 条**（Landing hero + 登录/章节过场复用同一条），Canvas 粒子 **1 处**（Landing），玻璃 **≤ 3 处**。

---

## 4. 可复制实现配方

> 每条都给出「性能边界」和「降级」。所有片段可直接粘进现有 CSS，不需要新依赖。

### 4.0 先决条件：素材再编码（真实命令，实测有效）

```bash
# 目标：960×540、20fps、无音轨、faststart，用于"被 60% 黑色蒙版压住"的背景
ffmpeg -i input-720.mp4 \
  -an -vf "scale=960:-2,fps=20" \
  -c:v libx264 -profile:v main -crf 33 -preset slow \
  -movflags +faststart -pix_fmt yuv420p \
  bg-960.mp4
# 实测：3.41 MiB 的 1280×720/25fps/10.36s → 210 KB（960×540/20fps/CRF33）
#       再降一档 720px/15fps/CRF35 → 102 KB

# poster（首帧，JPEG q=40，宽 1280）
ffmpeg -i input-720.mp4 -frames:v 1 -q:v 8 -vf "scale=1280:-2" poster.jpg
# 通常 40–90 KB

# 顺手产出 WebM（VP9）给支持者，通常比 H.264 小 30%
ffmpeg -i bg-960.mp4 -c:v libvpx-vp9 -b:v 0 -crf 40 -an bg-960.webm
```

**为什么背景视频可以这么狠地压**：它始终被 `filter: blur(0px)` + 55–70% 黑色蒙版 + `opacity: .35` 压在文字后面，**观众看到的其实是灰度噪声的运动**，细节本来就会被吃掉。210 KB 和 3.4 MB 在成品里几乎无法区分，但首屏时间差 10 倍以上。

### 4.1 CSS 胶片颗粒（`feTurbulence`，**不要用大 PNG**）

```css
/* 全站颗粒：加在 body 的一个固定伪元素上，只有 1 个绘制层 */
.grain-overlay{
  position:fixed; inset:0; z-index:2; pointer-events:none;
  opacity:.045;                      /* 深色主题 0.035–0.06；浅色 0.02–0.035 */
  mix-blend-mode:overlay;            /* 深色 overlay；浅色用 multiply */
  background-image:url("data:image/svg+xml;utf8,\
<svg xmlns='http://www.w3.org/2000/svg' width='200' height='200'>\
<filter id='n'><feTurbulence type='fractalNoise' baseFrequency='0.82' numOctaves='3' stitchTiles='stitch'/>\
<feColorMatrix type='saturate' values='0'/></filter>\
<rect width='200' height='200' filter='url(%23n)'/></svg>");
  background-repeat:repeat;          /* 关键：平铺 200×200，而不是让 filter 铺满 4K */
  background-size:200px 200px;
}
@media (prefers-reduced-motion: no-preference){
  /* 可选：颗粒"沸腾"。只做 transform，且用 steps 降帧到 ~8fps，不重绘噪声本身 */
  .grain-overlay{ animation: grain-boil 1.2s steps(6) infinite; }
}
@keyframes grain-boil{
  0%{transform:translate3d(0,0,0)}      16%{transform:translate3d(-2%,1%,0)}
  33%{transform:translate3d(1%,-1%,0)}  50%{transform:translate3d(-1%,2%,0)}
  66%{transform:translate3d(2%,0,0)}    83%{transform:translate3d(0,-2%,0)}
  100%{transform:translate3d(0,0,0)}
}
@media (prefers-reduced-motion: reduce){ .grain-overlay{animation:none} }
```

**为什么不用大 PNG**

| 维度 | 512–1024px 颗粒 PNG | `feTurbulence` inline SVG |
|---|---|---|
| 体积 | 200–800 KB（透明通道更难压） | **≈1.2 KB** |
| 分辨率 | 放大后颗粒变糊、变小屏变"沙粒" | 矢量，任意 DPR 都正确 |
| 调色 | 只能整体 `opacity`，会带色偏 | `feColorMatrix` 去色，可随主题改 `opacity`/频率 |
| 平铺接缝 | 需手工做无缝图，容易出网格 | `stitchTiles='stitch'` 自动无缝 |
| 动效 | 需要多帧 → 体积 ×N | 平移整层即可"沸腾" |
| 缓存/内存 | 解码后 1024×1024×4 ≈ 4 MB 位图 | filter 结果按 200×200 缓存，≈160 KB |

**性能红线**：① 一定要 `background-size:200px` + `repeat`，否则浏览器会为视口面积重新跑一遍 filter；② **不要** 把 `baseFrequency` 放进关键帧（每帧重算 filter = 掉帧）；③ 颗粒层 `z-index` 要低于弹窗和焦点环，`pointer-events:none`；④ 打印样式里 `display:none`。

### 4.2 玻璃磨砂卡片（深色 / 浅色两套参数）

```css
/* ── 深色主题（默认） ── */
.glass{
  position:relative; isolation:isolate;
  background:linear-gradient(180deg, rgba(255,255,255,.055), rgba(255,255,255,.02));
  backdrop-filter:blur(16px) saturate(1.35) brightness(1.06);
  -webkit-backdrop-filter:blur(16px) saturate(1.35) brightness(1.06);
  border:1px solid rgba(255,255,255,.09);
  border-radius:16px;
  box-shadow:
    0 1px 0 rgba(255,255,255,.14) inset,      /* 顶部 1px 高光 = "湿面反光" */
    0 -20px 40px rgba(0,0,0,.28) inset,        /* 底部内阴影，制造厚度 */
    0 24px 60px -24px rgba(0,0,0,.65);         /* 投影，制造离地感 */
}
.glass::after{                                  /* 玻璃自身的颗粒，避免"塑料感" */
  content:''; position:absolute; inset:0; border-radius:inherit;
  pointer-events:none; opacity:.06; mix-blend-mode:overlay;
  background-image:url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120'><filter id='m'><feTurbulence type='fractalNoise' baseFrequency='0.9' numOctaves='2' stitchTiles='stitch'/><feColorMatrix type='saturate' values='0'/></filter><rect width='120' height='120' filter='url(%23m)'/></svg>");
  background-size:120px;
}

/* ── 浅色主题（[data-theme="light"]） ── */
[data-theme="light"] .glass{
  background:linear-gradient(180deg, rgba(255,255,255,.72), rgba(255,255,255,.5));
  backdrop-filter:blur(20px) saturate(1.12) brightness(1.02);
  -webkit-backdrop-filter:blur(20px) saturate(1.12) brightness(1.02);
  border:1px solid rgba(15,23,32,.07);
  box-shadow:
    0 1px 0 rgba(255,255,255,.9) inset,
    0 -14px 30px rgba(15,23,32,.05) inset,
    0 18px 40px -22px rgba(15,23,32,.22);
}
[data-theme="light"] .glass::after{ opacity:.04; mix-blend-mode:multiply; }

/* 不支持 backdrop-filter 的浏览器（Safari 老版本、部分安卓 WebView） */
@supports not ((backdrop-filter:blur(1px)) or (-webkit-backdrop-filter:blur(1px))){
  .glass{ background:rgba(26,31,38,.92); }
  [data-theme="light"] .glass{ background:rgba(255,255,255,.94); }
}
```

**参数区间（调参用）**

| 参数 | 深色 | 浅色 | 说明 |
|---|---|---|---|
| `blur` | 12–20px | 16–24px | >24px 在滚动时明显掉帧 |
| `saturate` | 1.2–1.5 | 1.05–1.15 | 深色需要"透出彩色光"补偿 |
| `brightness` | 1.04–1.10 | 1.0–1.03 | 表现玻璃"提亮" |
| 边框 α | .06–.12 | .05–.09 | 越亮越淡 |
| 内阴影 | `inset 0 1px 0 rgba(255,255,255,.12–.16)` | `.8–.95` | 这 1px 是"廉价感"的分水岭 |
| 噪点 | .05–.07 `overlay` | .03–.05 `multiply` | 玻璃必须有颗粒，否则像塑料 |

**性能边界**：`backdrop-filter` 会强制创建 backdrop root，代价 ≈ 面积 × blur 半径；同一屏**≤ 3 个**；**不要** 给 `overflow:auto` 的滚动列表逐项加；**不要** 在 `transform` 动画的元素上用（会重复采样）。降级：`@supports not` + 移动端 `@media (max-width:768px){ .glass{backdrop-filter:none;background:rgba(...)} }`。

### 4.3 呼吸环境光（8–14s，只动 `transform` / `opacity`）

```css
.ambient{
  position:absolute; inset:-20% -10%; pointer-events:none; z-index:0;
  background:
    radial-gradient(38% 32% at 28% 34%, rgba(245,158,11,.20) 0%, transparent 62%),
    radial-gradient(34% 30% at 72% 46%, rgba(74,138,212,.10) 0%, transparent 60%),
    radial-gradient(55% 45% at 50% 88%, rgba(90,130,150,.06) 0%, transparent 70%);
  filter:blur(60px) saturate(.9);
  animation:breathe 10s ease-in-out infinite;   /* 8–14s，10s 是"几乎不动"的甜点 */
  will-change:transform, opacity;               /* 仅动画期间；见下方边界 */
}
@keyframes breathe{
  0%,100%{ transform:scale(1)    translate3d(0,0,0);   opacity:.82; }
  50%    { transform:scale(1.06) translate3d(0,-1.2%,0); opacity:1;   }
}
@media (prefers-reduced-motion: reduce){
  .ambient{ animation:none; opacity:.9; will-change:auto; }
}
@media (max-width:768px){ .ambient{ filter:blur(36px); animation-duration:14s; } }
```

**单点暖光（烛光/台灯质感）——只动 opacity，最省**

```css
.warm-glow{
  position:absolute; width:520px; height:520px; border-radius:50%;
  background:radial-gradient(circle, rgba(245,158,11,.22) 0%, transparent 65%);
  filter:blur(40px); pointer-events:none;
  animation:warm 9s ease-in-out infinite;
}
@keyframes warm{ 0%,100%{opacity:.55} 45%{opacity:.85} 70%{opacity:.65} }
```

**`will-change` 的使用边界（重要）**

- ✅ 只加在**正在做动画**的元素上，且元素数量 ≤ 2；`animationend` 后移除（纯 CSS 场景下用 `animation` 存在即长期占用图层）。
- ❌ 不要给"可能 hover"的大量卡片加 `will-change` → 每张卡都会常驻一个合成层，显存暴涨（100 张卡 = 100 层）。
- ❌ 不要同时 `will-change: filter`（滤镜动画无法合成，会逐帧重绘）。
- 手机端建议直接不写 `will-change`：现代浏览器的 `transform` 动画本来就自动提层。

### 4.4 缓慢镜头推移 / 视差（禁 layout 属性）

**方案 A（首选，零 JS，Chrome 115+/Safari 26+）：CSS 滚动驱动动画**

```css
.hero-shot{
  position:relative; overflow:hidden;
  view-timeline-name:--hero;            /* 声明时间线 */
  view-timeline-axis:block;
}
.hero-shot > .hero-plate{
  transform-origin:50% 60%;
  animation:push-in linear both;
  animation-timeline:--hero;
  animation-range:entry 0% exit 100%;
}
@keyframes push-in{
  from{ transform:scale(1.02) translate3d(0,0,0); }
  to  { transform:scale(1.12) translate3d(0,-2%,0); }
}
@supports not (animation-timeline:view()){
  .hero-shot > .hero-plate{ animation:none; transform:scale(1.04); }
}
@media (prefers-reduced-motion: reduce){
  .hero-shot > .hero-plate{ animation:none; transform:none; }
}
```

**方案 B（兼容兜底，rAF + transform）**

```js
export function initParallax(root, { maxShift = 24, disabled = false } = {}) {
  if (disabled || matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};
  if (matchMedia('(max-width: 768px)').matches) return () => {};   // 移动端不做视差
  const layers = [...root.querySelectorAll('[data-parallax]')];
  if (!layers.length) return () => {};
  let raf = 0, ticking = false, visible = true;

  const frame = () => {
    ticking = false;
    if (!visible) return;
    const y = window.scrollY;                    // 唯一读取，且不在循环里读多个 layout 值
    for (const el of layers) {
      const k = Number(el.dataset.parallax) || 0.1;
      el.style.transform = `translate3d(0,${(y * k).toFixed(2)}px,0)`;
    }
  };
  const onScroll = () => { if (!ticking) { ticking = true; raf = requestAnimationFrame(frame); } };

  const io = new IntersectionObserver(([e]) => { visible = e.isIntersecting; }, { rootMargin: '200px' });
  layers.forEach(el => io.observe(el));
  const onVis = () => { if (document.hidden) cancelAnimationFrame(raf); };
  window.addEventListener('scroll', onScroll, { passive: true });
  document.addEventListener('visibilitychange', onVis);
  return () => {
    window.removeEventListener('scroll', onScroll);
    document.removeEventListener('visibilitychange', onVis);
    cancelAnimationFrame(raf); io.disconnect();
  };
}
```

**红线**：动画属性只允许 `transform` / `opacity` / `filter`（filter 慎用）。**绝不**动 `top/left/width/height/margin/padding`（触发 layout，1 帧就可能 >16ms）。
**注意**：现有 `.landing-hero-aura` 已经在做 `aura-breath 8s` ——**不要在同一元素上再叠加视差**，会与 `transform` 撞车（后者覆盖前者），把光晕和视差分层到不同节点上。

### 4.5 章节转场（mask / clip-path / opacity，禁 height）

```css
/* 揭示式进入：clip-path 从下往上，永远不动 height */
.reveal{
  clip-path:inset(0 0 100% 0);
  opacity:0; transform:translate3d(0,12px,0);
  transition:clip-path .9s cubic-bezier(.22,.61,.36,1),
             opacity .7s ease-out,
             transform .7s cubic-bezier(.22,.61,.36,1);
  will-change:clip-path, opacity, transform;
}
.reveal.is-in{ clip-path:inset(0 0 0 0); opacity:1; transform:none; }

/* 卷轴式边缘渐隐（mask-image）：适合长文段落渐入视口 */
.scroll-fade{
  mask-image:linear-gradient(to bottom, transparent 0, #000 12%, #000 88%, transparent 100%);
  -webkit-mask-image:linear-gradient(to bottom, transparent 0, #000 12%, #000 88%, transparent 100%);
}

/* 一次性 light-leak 过场（用 opacity 闪一下，不做位移） */
@keyframes leak{
  0%{opacity:0} 12%{opacity:.55} 40%{opacity:.18} 100%{opacity:0}
}
.leak-once{ animation:leak .9s ease-out 1 both; }
@media (prefers-reduced-motion: reduce){ .leak-once{animation:none;opacity:0} }
```

**JS（IntersectionObserver，一次触发即断开）**

```js
const io = new IntersectionObserver((entries, obs) => {
  for (const e of entries) if (e.isIntersecting) { e.target.classList.add('is-in'); obs.unobserve(e.target); }
}, { threshold: 0.15, rootMargin: '0px 0px -8% 0px' });
document.querySelectorAll('.reveal').forEach(el => io.observe(el));
```

**为什么禁用 height 动画**：`height/max-height` 每帧触发 layout + paint，长文区块动一次可能 30–80ms；而且会把下方所有元素一起重排（滚动锚点抖动）。用 `clip-path` 或 `mask` 只影响合成/绘制，不参与布局。

### 4.6 背景视频的正确写法（含"不该加载时绝不加载"）

```html
<section class="hero-video" aria-hidden="true">
  <video class="hero-video__media"
         poster="/media/hero-poster.jpg"
         autoplay muted playsinline loop
         preload="none"
         disablepictureinpicture
         tabindex="-1">
    <source src="/media/hero-960.webm" type="video/webm">
    <source src="/media/hero-960.mp4"  type="video/mp4">
  </video>
  <div class="hero-video__scrim"></div>
</section>
```

```css
.hero-video{ position:absolute; inset:0; overflow:hidden; z-index:0; }
.hero-video__media{
  position:absolute; inset:0; width:100%; height:100%;
  object-fit:cover; object-position:center;
  opacity:.35;                                  /* 视频永远不是主体，只是"空气" */
  filter:blur(0.4px) saturate(.9) contrast(1.05); /* 轻微的镜头脏感 */
}
.hero-video__scrim{                             /* 保证文字对比度 ≥ 4.5:1 */
  position:absolute; inset:0;
  background:
    linear-gradient(180deg, rgba(13,17,23,.72) 0%, rgba(13,17,23,.55) 42%, rgba(13,17,23,.92) 100%),
    radial-gradient(60% 50% at 50% 30%, transparent 0%, rgba(13,17,23,.5) 100%);
}
```

```js
/* 加载门禁：任一条件不满足 → 不设 src，只留 poster（0 请求） */
export function maybeLoadHeroVideo(videoEl, { maxWidthOk = 900 } = {}) {
  if (!videoEl) return;
  const rm = matchMedia('(prefers-reduced-motion: reduce)');
  const conn = navigator.connection || {};
  const saveData = conn.saveData === true;
  const slow = /^(slow-2g|2g|3g)$/.test(conn.effectiveType || '');
  const small = innerWidth < maxWidthOk;
  const load = () => {
    if (rm.matches || saveData || slow || small) return;          // 不加载
    videoEl.querySelectorAll('source[data-src]').forEach(s => { s.src = s.dataset.src; });
    videoEl.load();
    videoEl.play?.().catch(() => {});                              // 自动播放被拒则静默
  };
  if (document.readyState === 'complete') setTimeout(load, 300);   // 让首屏文字先出
  else addEventListener('load', () => setTimeout(load, 300), { once: true });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) videoEl.pause(); else videoEl.play?.().catch(() => {});
  });
  rm.addEventListener('change', e => { if (e.matches) { videoEl.pause(); videoEl.removeAttribute('src'); } });
}
```

**必须遵守的 8 条**：① `muted` + `playsinline` + `autoplay` 三者缺一，iOS 就不播；② `preload="none"` + poster，否则进页面就抢带宽；③ 只在 `window.load` 后 300ms 起播；④ `prefers-reduced-motion` → 完全加载 **0 字节**；⑤ `saveData` / `2g|3g` / 宽 < 900px → 不加载；⑥ `document.hidden` 暂停；⑦ 视频元素 `aria-hidden="true"` + `tabindex="-1"`（装饰物不进无障碍树）；⑧ 用 `opacity ≤ .4` + scrim，**并且**在视频上放文字前实测对比度（见 §5.3 验收项）。

### 4.7 轻量粒子 / 尘埃（Canvas 2D，≤200 粒子，页面隐藏即暂停）

```js
export function initDust(canvas, {
  count = 120,          // ≤200；120 是这个视觉密度的合理值
  maxDpr = 1.5,         // 关键：DPR 封顶，4K 屏别画 3 倍像素
  color = '245,158,11', // 复用琥珀
} = {}) {
  const ctx = canvas.getContext('2d', { alpha: true, desynchronized: true });
  if (!ctx) return () => {};
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return () => {};

  let W = 0, H = 0, raf = 0, running = true;
  const dpr = Math.min(devicePixelRatio || 1, maxDpr);
  const parts = Array.from({ length: count }, () => ({
    x: Math.random(), y: Math.random(),
    r: 0.4 + Math.random() * 1.4,           // 半径
    vx: (Math.random() - 0.5) * 0.00018,    // 归一化速度（与分辨率无关）
    vy: -0.00006 - Math.random() * 0.00012, // 缓慢上升
    a: 0.08 + Math.random() * 0.22,         // 透明度
    ph: Math.random() * Math.PI * 2,        // 闪烁相位
  }));

  const resize = () => {
    const rect = canvas.getBoundingClientRect();
    W = rect.width; H = rect.height;
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  let t = 0;
  const frame = () => {
    if (!running) return;
    t += 0.016;
    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';   // 加法混合 = 光尘
    for (const p of parts) {
      p.x += p.vx; p.y += p.vy;
      if (p.y < -0.05) { p.y = 1.05; p.x = Math.random(); }
      if (p.x < -0.05) p.x = 1.05; if (p.x > 1.05) p.x = -0.05;
      const tw = 0.6 + 0.4 * Math.sin(t * 0.9 + p.ph);   // 闪烁
      const x = p.x * W, y = p.y * H, r = p.r;
      const g = ctx.createRadialGradient(x, y, 0, x, y, r * 3.2);
      g.addColorStop(0, `rgba(${color},${p.a * tw})`);
      g.addColorStop(1, `rgba(${color},0)`);
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r * 3.2, 0, Math.PI * 2); ctx.fill();
    }
    raf = requestAnimationFrame(frame);
  };

  const io = new IntersectionObserver(([e]) => {
    const should = e.isIntersecting && !document.hidden;
    if (should && !running) { running = true; frame(); }
    if (!should) { running = false; cancelAnimationFrame(raf); }
  }, { threshold: 0 });
  io.observe(canvas);

  const onVis = () => {
    if (document.hidden) { running = false; cancelAnimationFrame(raf); }
    else if (canvas.getBoundingClientRect().top < innerHeight) { running = true; frame(); }
  };
  document.addEventListener('visibilitychange', onVis);
  addEventListener('resize', resize, { passive: true });
  resize(); frame();
  return () => { running = false; cancelAnimationFrame(raf); io.disconnect();
                 document.removeEventListener('visibilitychange', onVis);
                 removeEventListener('resize', resize); };
}
```

**性能要点**：① 每帧新建 `createRadialGradient` 有 GC 压力 → 若粒子 >150，改用**预渲染 sprite**（离屏 canvas 画一次径向光点，`drawImage` 反复贴）；② 只用 `lighter` 混合，不用 `shadowBlur`（最贵的 canvas 属性）；③ DPR 封顶 1.5；④ `IntersectionObserver` + `visibilitychange` 双保险暂停；⑤ 一屏只允许 **1 个** Canvas 动画。

---

## 5. 引入决策清单

### 5.1 该用什么，不该用什么

| 页面/组件 | 视频 | 静态纹理 | 玻璃 | 呼吸光 | 粒子 | 视差 | 决策 |
|---|---|---|---|---|---|---|---|
| Landing hero | ✅ 唯一 | ✅ | ❌ | ✅ | ✅（唯一） | ✅ | 全副武装，因为这是海报 |
| Landing 第二屏（价值主张） | ❌ | ✅ | ✅ | ✅ | ❌ | ✅ | 只留光与玻璃 |
| Homepage 学科卡 | ❌ | ✅ 0.03 | ✅ 1 档 | ❌ | ❌ | ❌ | 靠间距与 hover 高光 |
| Agent 对话 | ❌ | ✅ 0.02 | ❌ | ❌ | ❌ | ❌ | 长时阅读，**背景必须静止** |
| 写作工作台 | ❌ | ✅ 纸张 1 张 | ❌ | ❌ | ❌ | ❌ | 核心价值区，零动效 |
| 研究工作区 | ❌ | ✅ | ✅ 1 档 | ❌ | ❌ | ❌ | 玻璃用于层级，不装饰 |
| 定价 | ❌ | ❌ | ✅ 推荐档 | ✅ 1 处 | ❌ | ❌ | 确定感优先 |
| 设置 | ❌ | ❌ | ❌ | ❌ | ❌ | ❌ | 什么都不加 |
| 登录 | ✅ 可复用 hero 同一条 | ✅ | ✅ | ✅ | ❌ | ❌ | 5 秒停留，可以奢侈 |
| About / 叙事页 | ⚠️ 只用 1 帧静图 | ✅ | ⚠️ | ✅ | ❌ | ✅ desktop | 视频在叙事页也容易变 PPT |

### 5.2 单页资产预算（直接当验收门槛）

| 页面 | 首屏新增 | 视频 | 纹理图 | 字体 | 合计预算 | 硬门槛 |
|---|---|---|---|---|---|---|
| Landing | ≤ 300 KB | ≤ **800 KB**（960px/CRF33，实测 210 KB 可达） | 0 | ≤ 120 KB | **≤ 2 MB** | LCP < 2.5s（4G） |
| 登录 | ≤ 300 KB | 复用缓存（0 新增） | 0 | ≤ 90 KB | **≤ 1 MB** | LCP < 2s |
| 写作/研究 | ≤ 120 KB | 0 | ≤ 110 KB | ≤ 260 KB | **≤ 1.2 MB** | 输入延迟 p95 < 50ms |
| 全站 | — | 总计 ≤ 2 条 | ≤ 1 张 | ≤ 4 个 CJK 切片组 | **≤ 4 MB** | — |

### 5.3 验收项（可逐条勾）

- [ ] **Lighthouse 移动端**：Performance ≥ 90，CLS = 0（视频/poster 必须预留尺寸），LCP < 2.5s。
- [ ] **对比度**：视频/光晕/玻璃上的正文实测 ≥ 4.5:1，大字号 ≥ 3:1（用 DevTools 取色验证，不靠眼睛）。
- [ ] **`prefers-reduced-motion: reduce`**：Network 面板确认视频与粒子 **0 请求**；所有循环动画停止。
- [ ] **省流**：DevTools 勾选 "Save-Data" + Slow 3G → 视频不加载，页面完整可用。
- [ ] **移动端**：320px 宽下无横向滚动；`backdrop-filter` 已降级为实色；视频不加载。
- [ ] **滚动手感**：写作工作台连续输入 30 秒，DevTools Performance 无 >32ms 的长任务；`Frames` 无持续掉帧。
- [ ] **内存**：Landing 停留 5 分钟，`performance.memory` 无单调增长（Canvas/粒子/视频 loop 无泄漏）。
- [ ] **降级可读**：断网刷新，页面仍有完整信息层级（poster + CSS 底图）。
- [ ] **版权台账**：`docs/reports/uiux-audit-2026-12-04/credits.md` 记录每条素材的来源 URL、许可、下载日期、是否署名（当前 mixkit 免署名，仍建议记账）。
- [ ] **字体**：`document.fonts.check()` 对关键切片返回 true；中文不出现"宋体回退闪动"（`font-display:swap` + 尺寸近似的 fallback 栈）。

---

## 6. 反思：为什么"多加视频/图片"很可能让产品更廉价

用户的诉求是"用更多电影片段/视频/图片丰富背景"。这个方向**动机正确、执行极易翻车**。逐条说清风险与替代：

### 6.1 六种会适得其反的做法

| # | 做法 | 为什么适得其反 | 替代方案 |
|---|---|---|---|
| 1 | **全站满屏循环视频**（对话页、写作页也上） | ① 与流式输出抢注意力，用户读不下去；② 长时停留页的 GPU 常驻，笔记本风扇起飞、手机发热掉电；③ 视频的"运动"会和光标/文字竞争，视觉疲劳 3 分钟即出现。**阅读型界面的第一美德是静止。** | 只在 2 个非阅读态页面（Landing / 登录）用；其余用**颗粒 + 呼吸光**（都是低频、无信息量、不会被"看"的运动） |
| 2 | **素材风格不统一**（雨夜 + 星云 + 墨迹 + 烛光全上） | 每种素材自带一套色温、颗粒、镜头；拼在一起 = 10 个来源 10 种"脏"。用户不会觉得"电影感"，只会觉得"模板感/廉价感"。**风格统一的平庸，胜过风格混乱的精致。** | **一个母题**：这套产品只用一个隐喻——"**光穿过旧纸**"。素材只允许「尘埃 + 颗粒 + 纸张」，其余一律不用 |
| 3 | **为背景买/找"电影片段"**（影视剧截图、名场面） | ① **版权高危**：影视截图/片段几乎全部受版权保护，商用即侵权，且平台投诉成本极高；② 用户认得出《银翼杀手》，会立刻把产品与那部电影绑定，反而削弱自身品牌；③ 与"学术严谨"调性冲突。 | **只取调色与镜头语言**（§2.4 的 12 部参考就是为此），把手法转成 token；画面全部自己生成（CSS/SVG/Canvas） |
| 4 | **亮色主题下直接复用深色素材** | 深色素材在浅底上要么变成一团脏灰（`screen` 混合失效），要么完全不显示；玻璃卡片在浅色下 `blur` 会让文字发灰、对比度跌破 3:1。**一整套素材只服务一个主题 = 另一个主题必然破相。** | 双主题**双配方**（§4.2 已给两套）；纹理量在浅色下减半；视频在浅色主题直接**禁用**（浅底 + 运动视频 = 视觉噪音最大化） |
| 5 | **用 GIF 代替视频** | GIF 无硬件解码、体积 5–10×、256 色带严重；一段 3 秒尘埃 GIF 轻松 3–8 MB，且必然出现色带。 | mp4/webm + poster（§4.0/4.6），体积可压到 200 KB 级 |
| 6 | **动画"炫技"堆叠**（视差 + 粒子 + 呼吸 + 颗粒沸腾 + 滚动揭示全开） | 每条动画单独看都轻，叠起来就是持续重绘；更糟的是**语义互相矛盾**：呼吸光说"安静"，视差说"运动"，颗粒沸腾说"复古胶片"—— 用户感到"晃"但说不出原因。 | **一屏一条主运动**。Landing 只有"尘埃（视频）"+"呼吸（光）"，且两者周期错开（10s / 12s）形成不重复的呼吸感 |

### 6.2 "少即是多"的三条取舍原则

1. **先加"空气"，再加"物体"**。颗粒（介质）、光晕（光源）、玻璃（景深）这三样是**看不见的**，它们只让画面"有厚度"，不增加任何可被注视的元素——这是电影感性价比最高的 90%。视频是最后 10%，且只在两个页面。
2. **每加一样东西，必须删掉另一样**。给 hero 加视频 → 就要删掉现有的第三层 aura；给卡片加玻璃 → 就要把边框和阴影减半。否则必然"糊"。
3. **用"停留时长"决定强度**。停留 < 10s 的页面（Landing/登录）可以到强度 3；停留 > 60s 的页面（写作/研究/对话）**上限是 1**，且强度 1 里只允许"静态纹理"。这条规则比任何审美判断都可靠。

### 6.3 如果只能做三件事（最小可行电影化）

1. **全站加 SVG 颗粒**（1.2 KB，opacity 0.04）→ 立刻消除"死黑"与渐变带。
2. **把现有 `.landing-hero-aura` 的 `blur` 从 30px 提到 60px，周期从 8s 改到 10s，透明度曲线改 `ease-in-out`** → 零成本获得"雾面柔光"（《降临》手法）。
3. **给中文字体落盘思源宋体切片**（`--font-serif` 已经点名了）→ 标题从"系统宋体"变成"出版物宋体"，这是气质变化最大的一步，且**没有一张图片**。

---

## 7. 验证记录（可复现）

### 7.1 URL 实测状态（2026-12-04，本机 curl）

| 资源 | 状态 | 说明 |
|---|---|---|
| `mixkit.co/free-stock-video/{tag}/`（dust/candle/paper/nebula/rain/light/light-leak/old-film/book/overlay/window…） | **200** | 标签页均可用，每页 24 条 |
| `assets.mixkit.co/videos/{id}/{id}-720.mp4` / `-360.mp4` | **200** + `Content-Length` | §2.1 体积均为 HEAD 实测，非估算 |
| `mixkit.co/free-stock-video/white-and-black-ink-underwater-508/` | **200** | 页面载明 "4.81 MB / 24 fps / 0:16 / 1920×1080 与 1080×720" |
| `mixkit.co/license/` | 200（首次）/ 000（后续，疑似限流） | SPA，未能提取全文 → **上线前人工复核** |
| `coverr.co/stock-video-footage/rainy-night` | **200** | 条目为 JS 渲染，直链未硬编码 |
| `coverr.co/license` | **200** | — |
| `pexels.com/*`（搜索页、许可页、视频页） | **403** | Cloudflare 反爬 → 本文不提供 Pexels 直链 |
| `images.nasa.gov` | **200** | — |
| `images-api.nasa.gov/search?...` | **200** | 返回 JSON；实测视频档位 24–78 MB → 不宜做背景 |
| `commons.wikimedia.org/wiki/File:Scanned_image_with_paper_texture.jpg` | **200** | 1360×532 / 109 KB / **Public domain** |
| `commons.wikimedia.org/wiki/File:Marbled-Paper_Endless-Background_1200x1600px.jpg` | **200** | **CC BY-SA 3.0**（需署名 + 传染）→ 不推荐 |
| `github.com/adobe-fonts/source-han-serif/releases/latest` + `LICENSE.txt` | **200** | OFL 1.1 原文可取 |
| `github.com/adobe-fonts/source-han-sans/releases/latest` | **200** | — |
| `github.com/lxgw/LxgwWenKai/releases/latest`、`LxgwWenKai-Screen` | **200** | — |
| `github.com/Warren2060/ChillMovableType`（寒蝉活楷） | **200** | OFL 1.1 |
| `hyperos.mi.com/font/zh/download/`（MiSans） | **200** | 自有许可 |
| `developer.huawei.com/.../font-0000001157868583`（HarmonyOS Sans） | **000** | **本机不可达，未验证** |
| `fonts.googleapis.com/css2?family=Noto+Serif+SC:wght@700`（Chrome UA） | **200** | 101 个 unicode-range 切片，CSS 114,446 B |
| 12 部参考影片 Wikipedia 条目 | 全部 **200** | 见 §2.4 |

### 7.2 本机实测的编码数据（可复现）

```
源：Mixkit #47285 1280×720 / 25fps / 10.36s → 3,570,542 B
ffmpeg -an -vf "scale=960:-2,fps=20" -c:v libx264 -crf 33 -preset slow -movflags +faststart
→ 214,739 B（210 KB，压缩率 94%）
ffmpeg -an -vf "scale=720:-2,fps=15" -c:v libx264 -crf 35 -preset slow -movflags +faststart
→ 104,929 B（102 KB）
```

### 7.3 尚未验证 / 需要人复核的项

1. **Mixkit License 全文**（SPA 未取到正文）：仅能确认条目页措辞"free ... for commercial or personal use, under the Mixkit Stock Video Free License"。**商用前请人工读一遍 license 页**，尤其"不得再分发素材本身"这一条。
2. **Pexels / Coverr 的具体条目**：站点反爬/JS 渲染，本工具无法逐条确认；若要使用必须人工下载后自托管，并记录来源。
3. **HarmonyOS Sans 官方许可**：本机不可达。若要用，务必自行核对官方协议（它是**专有免费商用**，不是 OFL，不可修改分发）。
4. **MiSans 许可细则**：官网可达但条款需人工阅读（禁止单独售卖字体等）。
5. 字体**子集后体积**：本文给出的是策略与实测的 Google 切片基准（2–44 KB/片）；自建切片的最终体积需跑一次 `pyftsubset` 实测。

---

## 8. 落地工单（给实现方，按优先级）

| # | 工单 | 涉及文件 | 预估工作量 | 依赖 |
|---|---|---|---|---|
| 1 | 全站颗粒层（§4.1）：`body::after` 或 `.grain-overlay` | `base.css` | 30 min | 无 |
| 2 | 呼吸光改参（blur 60px / 10s / ease-in-out） | `pages.css:16` | 15 min | 无 |
| 3 | 玻璃配方统一（§4.2，深/浅两套）替换 3 处散装 `backdrop-filter` | `components.css:1661,2505,3151`、`layout.css:11,70` | 2 h | 无 |
| 4 | 中文宋体/黑体切片落盘 + `@font-face` + 兜底栈（§2.5.3） | `base.css`、`public/fonts/` | 3 h（含子集脚本） | 语料提取 |
| 5 | Landing 尘埃视频（#47285 重编 → 210 KB）+ 门禁 JS（§4.6） | `LandingPage.js`、`public/media/` | 3 h | 需先跑 ffmpeg |
| 6 | 纸张纹理（Commons PD，109 KB）只用于写作预览底 | `WritingWorkspace.js`、`pages.css` | 1 h | 下载 + 记账 |
| 7 | Canvas 尘埃粒子（§4.7）作视频的低端兜底 | `LandingPage.js` | 2 h | 工单 5 |
| 8 | 章节揭示转场（§4.5）接入 About/Readiness | `pages.css`、两个页面 JS | 2 h | 无 |
| 9 | 性能与降级验收（§5.3 全部勾选） | — | 2 h | 1–8 |

**给 Lead 的一句话总结**：真正解决"没有电影感/呼吸感/材质"的，是 §6.3 那三件事（颗粒 + 柔光 + 中文宋体），它们加起来 **< 2 KB 下载量、0 张图片、0 条视频**；视频只在 Landing 与登录页各出现一次，且必须压到 200–800 KB。素材不是越多越好——**这套产品需要的是"空气"，不是"画面"。**
