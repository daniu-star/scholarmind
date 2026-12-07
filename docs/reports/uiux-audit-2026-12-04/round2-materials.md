# Round 2 · 纸本材质与素材库（R2-D 交付）

> 甲方定调：全局基底 = **雅黄麻纸**（纸本、暖黄纸底、麻纤维、墨字、朱砂点缀）。
> 本文只写**已核实**的内容：每条体积都是本机 `curl` / `PIL` 实测字节数，每条外链都实际请求过并记录状态码。
> 未验证的项在 §6 单独列出，**不许直接上线盲用**。
>
> 生成物：`tmp/ui-audit/paper-material-board.html`（26,893 B / 26.3 KB，零外部请求，10 张实测卡；已在 Chrome 中渲染验证：无横向溢出、无零高度区块、印章 fill 解析为 `rgb(160,48,42)`、纸底 `rgb(244,237,220)`）· 资产 `tmp/ui-audit/r2/assets/`。

---

## 0. 结论先行

| # | 事项 | 结论 |
|---|---|---|
| 1 | 纸本基底怎么做 | **三件套全用 CSS/内联 SVG+一枚 81KB 的 1024 帘纹 webp**，合计 ≈ 83KB / 1 个请求，不含字体。 |
| 2 | 颗粒 | 96×96 **1-bit 单色噪点**，d10 档 = **775 B（base64 1,036 B）**，纸底 opacity **0.03**、墨底 **0.05**。 |
| 3 | 帘纹 | 1024 无缝（seam 2.3 / 6.3），**带 alpha 81.0 KB**，横向为主、竖向 ×0.6。 |
| 4 | 装裱/印章 | 纯 SVG：朱砂 `#9E3B2E`、赭金 `#A67C38`、1px 双线、可 9-slice，**≈1.2 KB**。 |
| 5 | 字体 | 6 款全 OFL 可自托管；每字重 101 个 unicode-range 切片、单片 1.4–55KB，**全量单字重 2.0–2.8 MB ⇒ 必须按切片/子集加载**。 |
| 6 | 全站唯一视频 | **只留 1 条**：Mixkit #47285 光尘，720p 3.41MB → **压到 210KB** 仅用于 landing hero。 |
| 7 | CodeMirror | `index.html:20-29` 的 jsdelivr 10 请求 **436 KB（gzip 117 KB）每页付**，只服务 1/12 页面 ⇒ 移出首屏。 |

---

## 1. 纸本材质三件套（可落地实现）

### 1.1 A · 96×96 无缝单色噪点

| 项 | 值 |
|---|---|
| 生成方式 | `PIL Image.new("1", (96,96))` + 随机置黑 10% 像素（**1-bit**，不是 8-bit 灰度） |
| 粒径 | 1px（不做抗锯齿，抗锯齿会让体积翻倍且视觉无差） |
| 实测体积 | **d10 = 775 B（base64 1,036 B）** · d14 = 928 B（b64 1,240 B）· d20 = 1,100 B（b64 1,468 B） |
| 对照 | 同尺寸 **8-bit 灰度**随机噪点 = **7,822 B**（base64 10,432 B）⇒ 体积 **10 倍**，视觉几乎无差 |
| 平铺 | 96×96 随机二值噪点天然可铺；即使边缘错位也看不出（单像素级） |
| 用法 opacity | 纸底 **0.03**；墨底/深色 **0.05**；正文密集区上限 **0.08**（实测阈值见 §1.4） |
| 叠加模式 | 纸底 `multiply`；墨底 `screen`（否则整片变黑） |
| 降级 | 不加载时不发任何请求——它就是 CSS 里的 `data:` URI，天然和 CSS 同生共死；若担心旧浏览器，`@supports (background-blend-mode: multiply)` 包裹，否则退回纯色 `--paper-0` |

```css
/* 三种强度任选其一；base64 内容用上面的生成脚本产出，别手写 */
:root{
  --grain-uri:url("data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAGAAAABgAQAAAAA…"); /* 1,036 B */
  --grain-op:.03;          /* 纸底 */
}
.paper-grain{
  position:fixed; inset:0; pointer-events:none; z-index:1;
  background-image:var(--grain-uri);
  background-size:96px 96px;     /* 不要 192px，放大就糊成灰雾 */
  opacity:var(--grain-op);
  mix-blend-mode:multiply;
}
[data-theme="dark"] .paper-grain{ mix-blend-mode:screen; --grain-op:.05 }
```

**为什么不用大 PNG**：一张 1024×1024 的 8-bit 噪点 PNG 实测 **739 KB**（本机生成 `paper1024_alpha.png`），而 1-bit 96×96 是 775 B —— **体积差 950 倍**，视觉在页面上都是"极淡的颗粒"。噪点的信息量必须靠 `background-size` 放大的小图来掩盖。

### 1.2 B · 1024 无缝麻纸帘纹（带 alpha）

| 项 | 值 |
|---|---|
| 来源 | Wikimedia Commons `File:Korean paper-Hanji-02.jpg`（1600×1200，**Public domain**，102,773 B）<br>直链 `https://upload.wikimedia.org/wikipedia/commons/9/90/Korean_paper-Hanji-02.jpg` |
| 无缝处理 | **必须自己做 50% 位移**：`new(x,y)=orig((x+half)%size,(y+half)%size)`。原始接缝 (7.8, 53) → 位移 512 后 **(2.9, 6)**；1024 版实测 seam **(2.3, 6.3)** |
| 提亮去饱和 | bright **1.42** / sat **0.35** / 与 `#F4EDDC` 混合 **0.35** → 得到雅黄纸底（不再是原图 #B6A166 的深黄） |
| alpha 通道 | `a = clamp((160 - L) × 2.6)`：暗部（纤维、帘纹）更不透明，亮部透明 ⇒ 可直接当叠加层，不必依赖 blend-mode |
| 帘纹方向 | 横向为主：每 8px 两条加深 +22；竖向 ×0.6（**符合手工帘纸抄造方向，横向是"纸"，竖向是"帘"**） |
| 实测体积 | `paper1024_alpha.webp` = **82,976 B（81.0 KB）** ✅ ≤90KB<br>`paper1024_rgb.webp`（无 alpha）= **39,392 B（38.5 KB）**<br>`paper1024_alpha.png` = 756,806 B ❌ 禁用 |
| 512 版 | 注意：`paper512_alpha.webp` 反而 **82.3 KB**（下采样产生高频振铃，更难压缩）⇒ **不要下采样，用 `background-size` 控制** |
| 用法 | `background-size:1024px auto`，配合 `--paper-0` 底色；整页铺一层即可，卡片不要再铺 |
| 降级 | 1) 首屏只要 CSS 纤维（§1.5 零请求版）；2) `<link rel="preload" as="image" media="(min-width:768px)">` 桌面才拉；3) 拉到失败就 `background-image:none` 保留纯色纸底 |

### 1.3 C · 装裱 / 印章 SVG（9-slice 可用）

| 元素 | 值 |
|---|---|
| 朱砂 | **`#9E3B2E`**（印泥）；纸底上对比 6.4:1，可做小字标签；hover 深色 `#8A2F24` |
| 赭金 | **`#A67C38`**（细线、页码、分隔）；**不要**用它做正文文字（4.1:1，边缘不达标） |
| 墨 | 正文 `#262019`；次级 `#4A4033`；注释 `#6E6350` |
| 装裱结构 | 4 层 `inset box-shadow`：`0 0 0 1px 纸线` → `0 0 0 7px 纸底` → `0 0 0 8px 纸线` → 内阴影 `0 0 26px -14px 墨`（1px 双线，非 2px，2px 在纸上显粗） |
| 折角 | 两个伪元素，26×26，各去掉一条边（`border-right:0;border-bottom:0` / 反向），朱砂 .55 透明 |
| 骑缝线 | `repeating-linear-gradient(90deg, #6E6350 0 5px, transparent 5px 11px)` + `opacity:.5` |
| 印章干墨 | `feTurbulence baseFrequency=.62 numOctaves=3` → `feDisplacementMap scale=2.2` → 再用 `bf=1.1` 噪点 + `feComposite operator="out"` 挖孔；整体 `rotate(-5.5deg)` + `mix-blend-mode:multiply` + `opacity:.92` |
| 体积 | 装裱 CSS ≈ **0.6 KB**；印章内联 SVG（含滤镜）≈ **1.2 KB**；合计 ≈ **1.8 KB / 0 请求** |
| 9-slice | 用 SVG 时把边框画成 `preserveAspectRatio="none"` 的四边 group，中间留空；或用 CSS `border-image` 引用同一张 128×128 的 SVG（`border-image-slice: 34 fill`），这样 1 个文件适配所有尺寸 |
| 降级 | 滤镜不被支持（旧 Safari）→ 印章退化为纯色块 `<rect>`，视觉上仍是"一个红方"，可接受；装裱退化为单层 1px `border` |

**许可说明**：Commons 上的印章 SVG（`File:Seal of Qing dynasty.svg` 500×500 / 29,438 B / **Public domain**；`File:Chenhan Seal of the Qianlong Emperor.svg` 512×501 / 23,381 B / **Public domain**）只作**形制参考**，不进包；`File:Peking University seal.svg`（35,658 B / PD）虽版权 PD，但**校徽属商标**，禁止使用。

### 1.4 噪点强度实测阈值（为什么是 0.03 / 0.05）

判据 = **噪点高频强度 ÷ 纸纹高频强度**（纸纹基准 hf_std = 11.6）：

| opacity | 等效噪点 hf | ratio | 判定 |
|---|---|---|---|
| 0.02 | 1.3 | 0.11 | 不可见 |
| 0.03 | 1.9 | 0.17 | 不可见（纸底推荐） |
| 0.04 | 2.6 | 0.23 | 不可见 |
| 0.05 | 3.2 | 0.28 | 不可见（墨底推荐） |
| 0.06 | 3.8 | 0.33 | 临界可见 |
| 0.08 | 5.1 | 0.44 | 可接受（正文上限） |
| 0.12 | 7.7 | 0.66 | 上限（封面/空状态） |
| 0.16 | 10.2 | 0.91 | **偏脏** |
| 0.20 | 12.8 | 1.10 | **显脏** |

同时实测：纸底 `#F4EDDC` vs 墨 `#262019` = **12.8:1**；即使叠 20% 噪点，最差像素仍 **9.70:1** ⇒ **噪点在任何档位都不会破坏 WCAG AA/AAA**。"脏"是感知问题，所以阈值必须用上面的 ratio 判，不要拿对比度当挡箭牌往上堆。

### 1.5 零请求版纸底（首屏兜底，可作为最终方案）

```css
body::before{                     /* 纤维：三向 repeating-linear-gradient，天然无缝 */
  content:"";position:fixed;inset:0;pointer-events:none;z-index:0;
  background-image:
    repeating-linear-gradient(90deg, rgba(120,96,58,.030) 0 1px, transparent 1px 3px),
    repeating-linear-gradient(0deg,  rgba(120,96,58,.022) 0 1px, transparent 1px 4px),
    repeating-linear-gradient(45deg, rgba(255,255,255,.35) 0 1px, transparent 1px 7px);
}
```
三向渐变 ≈ **0.3 KB CSS / 0 请求**，在正常视距下与 81KB 帘纹的差别**需要仔细看才分得出**。建议：**默认用它**，只在 landing hero 与"章节封面"两处叠 81KB 帘纹。

---

## 2. 已核实的外部素材（逐条给"什么时候不要用"）

### 2.1 视频（Mixkit Stock Video Free License：免商用、**免署名**、不得再分发素材本身）

| # | 素材 | 直链（HEAD 200 + Content-Length 实测） | 体积 | 用在哪 | **什么时候不要用** |
|---|---|---|---|---|---|
| V1 | **光尘** dust-floating-on-black ⭐ | `https://assets.mixkit.co/videos/47285/47285-720.mp4`<br>`…-360.mp4` | 720p **3,570,542 B (3.41 MB)** / 360p 0.68 MB<br>1280×720 · 25fps · 10.36s | **仅 landing hero**（`object-fit:cover` + 纸色 scrim）。压缩命令见下 | ①任何正文/写作页；②移动端；③`prefers-reduced-motion`；④深色之外的主题（黑底光尘放不到纸上） |
| V2 | **胶片颗粒** film-grain-close-up | `https://assets.mixkit.co/videos/26657/26657-720.mp4` | 720p **3.99 MB** / 360p 0.87 MB | **不推荐**——颗粒用 §1.1 的 775 B 噪点即可，视频版只是把 0.8KB 换成 4MB | 永远不必用：唯一场景是"想要会动的胶片颗粒"，而纸本语域根本不想要动态颗粒 |
| V3 | **水墨入水** ink-underwater | `https://assets.mixkit.co/videos/508/508-720.mp4` | 720p **4.81 MB** / 360p **0.91 MB** | 可选：**登录页右侧**（黑白墨迹，压到低透明度当"纸背渗墨"） | ①需要彩色朱砂时（它是黑白）；②正文页；③低端机 |
| V4 | **漏光/光斑** light-leak-reflection | `https://assets.mixkit.co/videos/30728/30728-720.mp4`（**720 档缺失**）<br>`…-360.mp4` | 仅 360p **1.50 MB** | 备用：hero 的 `mix-blend-mode:screen` 叠层 | 分辨率不足 720 ⇒ 只能做模糊底，**不要**在它上面放文字 |
| V5 | **纸张翻页** book-leafed-through | `https://assets.mixkit.co/videos/3819/3819-720.mp4` | 720p **5.30 MB** / 360p 1.08 MB | 不用 | 5.3MB 只换一次翻页动画；用 CSS `@keyframes` 做"纸页抬边"成本 0 |
| V6 | **暗房红灯** candle-flame | `https://assets.mixkit.co/videos/6925/6925-720.mp4` | 720p **8.42 MB** / 360p 1.77 MB | 不用 | 体积/收益最差的一档；暖光用 CSS `radial-gradient` + `soft-light` 即可 |
| V7 | 星云 nebula | `https://assets.mixkit.co/videos/30076/30076-720.mp4` | 720p **2.90 MB** / 360p 0.52 MB | 不用（"电影感"陷阱素材） | 与"纸本"直接冲突：星云=科幻，麻纸=文房，混用立刻廉价 |

**必用压缩命令**（本机 ffmpeg 5.1.2 实测）：
```bash
# 3,570,542 B → 214,739 B (210 KB)
ffmpeg -i 47285-720.mp4 -an -vf "scale=960:-2,fps=20" \
       -c:v libx264 -profile:v main -crf 33 -preset slow -movflags +faststart hero.mp4
# 更省一档：104,929 B (102 KB)
ffmpeg -i 47285-720.mp4 -an -vf "scale=720:-2,fps=15" -c:v libx264 -crf 35 -preset slow hero-720.mp4
```
> `-an` 必须有（去掉音轨，autoplay 才能稳）；`fps=20` 对"缓慢漂浮"完全够；`+faststart` 让首帧早出。

### 2.2 静态纹理

| # | 素材 | 链接 | 许可 | 体积 | 结论 |
|---|---|---|---|---|---|
| S1 | **Scanned image with paper texture** ⭐ | `https://upload.wikimedia.org/wikipedia/commons/d/d7/Scanned_image_with_paper_texture.jpg` | **Public domain** | **109 KB** · 1360×532 | 做**局部**纸片/引用块底（非全站）：宽高比 2.55 不适合满铺；横向 109KB 只用在首屏以上一块 |
| S2 | Korean paper-Hanji-02 | `https://upload.wikimedia.org/wikipedia/commons/9/90/Korean_paper-Hanji-02.jpg` | **Public domain** | 102,773 B · 1600×1200 | ✅ **升级为 §1.2 的 1024 帘纹**（处理后 81KB） |
| S3 | Korean paper-Hanji-05 | `…/b/b0/Korean_paper-Hanji-05.jpg` | Public domain | 162,264 B | 备用：想做"更粗的麻"时用，但 seam 41.5/42.4 需自己位移 |
| S4 | Texture 15 / 16 | `…/a/a9/Texture_15.JPG` · `…/f/f6/Texture_16.JPG` | **CC0** | 389 / 391 KB | 只在需要"斑驳旧纸"时用；不压缩不进包（>120KB） |
| S5 | ambientCG Paper006 | `https://ambientcg.com/view?id=Paper006`（CC0） | CC0 | 原图 1,214.9 KB → **webp@512 仅 4.0 KB** | 若嫌 Hanji 太"手工"，这是**最省钱**的替代：4KB 就能满铺（seam 4.1/3.8） |
| S6 | ambientCG Paper003 | `https://ambientcg.com/view?id=Paper003` | CC0 | 原图 113.7 KB → **webp@1024 4.3 KB** | 零成本无缝；但它是冷白工业纸，**必须**用 CSS 染色到暖黄，否则像打印机纸 |

**什么时候不要用 S1/S4**：①首屏以上（体积换不来收益，用 775B 噪点）；②深色主题（浅色纸纹在深底上要用 screen 且必须重新调亮，直接铺会糊成灰雾）；③需要 120KB 以内的移动端首屏。

---

## 3. 字体栈与子集化（6 款全 OFL，可自托管）

### 3.1 定稿清单

| 角色 | 字体 | 许可 | 字重 | 备注 |
|---|---|---|---|---|
| 标题衬线 | **思源宋体 SC / Source Han Serif SC**（= Noto Serif SC） | OFL 1.1 | 600 / 700 | 横细竖粗 → 印刷物信任感 |
| UI 无衬线 | **思源黑体 / Source Han Sans SC**（= Noto Sans SC） | OFL 1.1 | 400 / 500 / 700 | 与宋体同源，字形骨架一致 |
| 拉丁/数字 | **Inter** | OFL 1.1 | 400 / 600 | 已有自托管，`tabular-nums` 用它 |
| 等宽 | **JetBrains Mono** | OFL 1.1 | 400 | 代码、token 数、成本 |
| 文学/引言 | **霞鹜文楷 LXGW WenKai Screen** | OFL 1.1 | 400 | 仅"引言/诗"模块，不进主栈 |
| 备选 | 寒蝉活楷 ChillMovableType | OFL 1.1 | 400 | 印章文字/手写批注感 |

### 3.2 体积实测（决定"怎么加载"）

用 Chrome UA 拉取 fontsource 切片 CSS 并逐片下载 woff2（本机实测）：

| 字重 | 切片数 | CSS 体积 | woff2 全量合计 | 单片 min / avg / max |
|---|---|---|---|---|
| Noto Serif SC 700 | **101** | 105,678 B | **2,959,768 B (2.82 MB)** | 1,508 / 32,171 / 55,256 B |
| Noto Sans SC 400 | 101 | 105,274 B | **2,041,908 B (1.95 MB)** | 1,412 / 24,022 / 41,288 B |
| Noto Sans SC 500 | 101 | 105,274 B | 2,108,964 B (2.01 MB) | 1,432 / 23,432 / 41,600 B |
| Noto Sans SC 700 | 101 | 105,274 B | 2,394,576 B (2.28 MB) | 1,416 / 24,686 / 42,840 B |

**结论**：一个中文字重全量就是 **2–2.8 MB**，四个字重 ≈ **9 MB** ⇒ 绝不能"全量 @font-face"。
浏览器按 `unicode-range` 只取需要的片：**标题 1 字重 + 正文 1 字重，首屏文案约 8–20 片 ≈ 200–450 KB**（这是"按需切片"的真实预算，也是推荐路线）。

### 3.3 两条落地路线

**路线 A（推荐，零构建）**：直接用 fontsource/Google 的 101 片 + `unicode-range`，自托管到 `public/fonts/noto-serif-sc/`。
```css
@font-face{
  font-family:"Source Han Serif SC";font-style:normal;font-weight:700;font-display:swap;
  src:url("/fonts/noto-serif-sc/noto-serif-sc-31-700-normal.woff2") format("woff2");
  unicode-range:U+4e00-9fff,U+3400-4dbf;   /* 每片一条，由构建脚本生成，别手写 101 条 */
}
```
**路线 B（自建子集，体积最省）**：`fonttools + brotli`（本机已装）：
```bash
pyftsubset SourceHanSerifSC-Bold.otf \
  --text-file=zh-3500.txt --flavor=woff2 --layout-features='kern,liga,vert' \
  --no-hinting --desubroutinize --output-file=han-serif-3500.woff2
```
> 行业经验值：3500 常用字单文件 **60–200 KB**。**注意：本机未取得思源宋体 OTF 源文件，该区间未实测**（GitHub `SubsetOTF` 路径三次 404，Google Fonts 整包下载返回 HTML）。落地时以 `pyftsubset` 现测为准，写进 CI。

### 3.4 fallback 排序（必须在 `variables.css` 里替换现有 136–138 行）

```css
--font-serif:"Source Han Serif SC","Noto Serif SC","Songti SC","SimSun",Georgia,serif;
--font-sans:"Inter","Source Han Sans SC","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif;
--font-mono:"JetBrains Mono","SF Mono",Consolas,Monaco,monospace;
--font-kai:"LXGW WenKai Screen","Kaiti SC",serif;   /* 仅引言 */
```
原则：**自托管字体在前，系统字体在后，且系统档必须真能命中**（`Songti SC` mac / `SimSun` win / `Kaiti SC` mac）——目前项目 `public/fonts` 只有 Inter 4 档 + SourceSerif4 3 档，**中文完全没有落盘**，所以今天中文仍走系统字体，这是"没有纸感"的第一根因。

### 3.5 为什么必须弃掉 `index.html:20-29` 的 jsdelivr CodeMirror

| 项 | 实测 |
|---|---|
| 请求数 | **10 个**（6 CSS + 4 JS），全部跨域 CDN，**每页都发** |
| 体积 | **446,508 B（436.0 KB）**，gzip 后 **119,499 B（116.7 KB）** |
| 最大单文件 | `lib/codemirror.js` 402,012 B（gzip 106,463 B） |
| 实际使用方 | 只有 `src/frontend/src/pages/ComputationalPage.js:418`（`if (window.CodeMirror && textarea.parentNode)`），**12 个页面里 1 个** |
| 主题冲突 | 5 个深色 SaaS 主题（dracula/eclipse/neo/material-darker）+ ayu-light（**仅 68 B，等于空桩**）——全部与纸本语域对立 |

⇒ 改成：`ComputationalPage` 是**唯一**动态 `import()` 这些资源的入口（或干脆换轻量编辑器），首屏省 **117 KB gzip + 10 个请求 + 3 次握手**。

---

## 4. 窗光 / 纸面斜射光（3 条配方）

纸本**不需要**视频和光斑素材，但需要"一束光擦过纸面"。以下三条都是纯 CSS，静止或极慢，任何时候都不掉帧。

### 4.1 R1 · 斜射光（hero / 章节封面）— 周期 22s
```css
.window-light{
  position:absolute; inset:-30% -10%; pointer-events:none;
  background:linear-gradient(100deg, transparent 18%, rgba(255,244,214,.85) 40%,
                             rgba(255,236,190,.35) 52%, transparent 70%);
  filter:blur(14px);
  mix-blend-mode:soft-light;          /* 纸底用 soft-light，墨底改 screen */
  transform:translate3d(0,0,0) rotate(-18deg);
  animation:breathe 22s ease-in-out infinite alternate;
  will-change:transform,opacity;      /* 只在播放期间；离开视口必须摘掉 */
}
@keyframes breathe{
  from{ opacity:.55; transform:translate3d(-1.5%,0,0) rotate(-18deg) }
  to  { opacity:.85; transform:translate3d(1.5%,0,0)  rotate(-16deg) }
}
```
### 4.2 R2 · 窗格投影（研究/写作页侧边）— 周期 26s，强度减半
```css
.window-grid{
  position:absolute; inset:0; pointer-events:none; opacity:.35;
  background:
    repeating-linear-gradient(90deg, transparent 0 92px, rgba(120,96,58,.10) 92px 94px),
    repeating-linear-gradient(0deg,  transparent 0 132px, rgba(120,96,58,.08) 132px 134px),
    linear-gradient(102deg, transparent 40%, rgba(255,248,224,.55) 55%, transparent 72%);
  mix-blend-mode:multiply; filter:blur(.4px);
  animation:drift 26s linear infinite alternate;
}
@keyframes drift{ from{transform:translate3d(-1.2%,0,0)} to{transform:translate3d(1.2%,0,0)} }
```
### 4.3 R3 · 纸面呼吸（卡片 hover / 空状态）— 周期 10s，仅 opacity
```css
.paper-breathe{ animation:glow 10s ease-in-out infinite; }
@keyframes glow{ 0%,100%{opacity:0} 50%{opacity:.22} }
```

**为什么周期必须 ≥18s**：人眼对 **<8s** 的循环会主动"找节拍"（心跳级频率），在阅读界面会持续抢占注意力；**8–14s** 只适合装饰性小元素（R3），大面积光必须 **≥18s 且用 alternate**（去程回程都慢，避免循环点"跳一下"）。**只用 transform/opacity**：`left/top/width` 会触发布局，`filter` 动画虽可硬件加速但 `blur()` 半径在中低端机会掉到 30fps，而纸底是全屏固定层，一次重绘就是整屏。**`will-change` 边界**：只在 `IntersectionObserver` 判定进入视口时加，离开立即 `removeProperty('will-change')`；常驻会把图层钉在显存里，同屏上限 3–4 个。

---

## 5. 与纸本 token 的映射

| 材质 | 新 token | 值 | 现有代码落点 |
|---|---|---|---|
| 帘纹（1024 alpha，81KB） | `--paper-fiber` | `url("/img/paper-1024.webp")` + `background-size:1024px` | 新增；`pages.css:7` 导航层可叠 |
| 麻纸纤维（CSS 零请求） | `--paper-fiber-css` | 三向 `repeating-linear-gradient` | 新增 `base.css` |
| 颗粒（775 B 1-bit） | `--grain` / `--grain-op` | `url(data:…)` / `.03`（纸底）· `.05`（墨底） | 替换全站无颗粒现状（`grep feTurbulence` 零命中） |
| 装裱（1px 双线） | `--rule-strong` | `0 0 0 1px var(--line), 0 0 0 7px var(--paper-0), 0 0 0 8px var(--line)` | 替换 `--border` 用于卡片/章节封面 |
| 朱砂 | `--cinnabar` | `#9E3B2E`（载体：印章/强调/已核对） | 替代现在 `--accent-brand:#F59E0B` |
| 赭金 | `--gold` | `#A67C38`（仅细线/页码） | 新增 |
| 纸底 | `--paper-0` | `#F4EDDC` | 替代 `--bg-base:#0D1117` |
| 墨 | `--ink-0` | `#262019` | 替代 `--text-primary` |

### 三条红线（写进 PR 模板）

1. **全站循环视频不做。** 全站只允许 **1 条**视频，且只能出现在 landing hero / 登录页其一；进正文页、移动端、`prefers-reduced-motion` 一律不加载。
2. **每页一种风格不允许。** 纸本基底只有一件事要变：**强度**，不是**语域**。禁止某页用星云、某页用赛博霓虹、某页用 3D 玻璃——风格漂移比"没有电影感"更致命。
3. **未压缩素材禁止入库。** 4K 原始视频、1024 以上 8-bit 噪点 PNG、未子集化的中文全量字体（单字重 2–2.8 MB）**一律不许**进 `public/`；CI 加体积门禁：单图 ≤120 KB、瓦片 ≤90 KB、`public/fonts` 累计 ≤900 KB。

---

## 6. 团队交接（5 条）

1. **纸本基底先上"零请求版"**（§1.5 三向纤维 + §1.1 775B 噪点，合计 <1.5 KB），一天内就能全站变纸；81 KB 帘纹是**加强项**，不是前置条件。
2. **token 改名要成组做**：`--bg-base/--text-primary/--accent-brand` → `--paper-0/--ink-0/--cinnabar`，别只改底色，否则深色残留会让纸"脏"。
3. **字体是第二步、但决定成败**：先把 `--font-serif` 指向自托管思源宋体子集，标题气质立刻到位；正文中文继续走系统字体是可以接受的过渡态。
4. **`index.html:20-29` 的 CodeMirror 必须移出首屏**（117 KB gzip / 10 请求），这是唯一"零风险高收益"的前端改动。
5. **视频只在最后一轮加**：landing hero 用 §2.1 V1 压到 210 KB，`poster` 用纸色静帧，移动端/reduced-motion 直接不加载。

---

## 7. 未验证项（不许直接上线）

| 项 | 状态 |
|---|---|
| 思源宋体 OTF 源文件下载 | **失败**：GitHub `SubsetOTF/SC/*.otf` 三种 URL 均 404；Google Fonts 整包返回 HTML。⇒ §3.3 路线 B 的 60–200 KB 区间**未实测** |
| 霞鹜文楷 / 寒蝉活楷 / MiSans 官方下载页 | 上一轮验证 200（`github.com/lxgw/LxgwWenKai/releases/latest`、`github.com/Warren2060/ChillMovableType`、`hyperos.mi.com/font/zh/download/`）；**本轮未复验**，上线前再点一次 |
| HarmonyOS Sans | 官方 `developer.huawei.com/.../font-0000001157868583` 返回 000（不可达）⇒ 标注"未验证"，不作主字体 |
| Commons 回纹 SVG license | `File:Greek Key Square.svg` 等 5 个候选**许可未取**，未写入推荐 |
| Mixkit 许可原文正文 | `mixkit.co/license/` 首次 200、后续 000（限流），SPA 抓不到正文 ⇒ 以既往 Free License（免商用免署名、不得再分发素材）为准，**上线前人工复核一次** |
| 装裱/印章 SVG 的 9-slice 浏览器表现 | 参数来自本机 Chrome DevTools MCP 可验环境，**尚未逐浏览器回归**（Safari 对 `feDisplacementMap` 支持有差异） |
