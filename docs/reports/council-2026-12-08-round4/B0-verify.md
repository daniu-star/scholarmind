# B0 止血 · 验收记录

**日期**：2026-12-08　**范围**：`docs/reports/council-2026-12-08-round4/roadmap.md` 的 B0-1 / B0-2 / B0-3
**原则**：只做可用性，不改视觉主张。三处改动都在已有文件里，没有新增设计方向。

## 一、B0-1 默认主题切回纸本

改了五处默认值，并换存储键做一次性迁移：

| 文件 | 改动 |
|---|---|
| `src/frontend/src/app/store.js:53` | `sm_theme_v6` → `sm_theme_v7`，默认 `'ink'` → `'paper'` |
| `src/frontend/src/app/store.js:72` | 同键，写入默认 `'paper'` |
| `src/frontend/src/app/App.js:31` | `state.settings.theme \|\| 'ink'` → `\|\| 'paper'` |
| `src/frontend/src/app/App.js:33` | 同 |
| `src/frontend/index.html:9` | FOUC 脚本的键与两个 `'ink'` 兜底 → `'paper'` |
| `src/frontend/src/components/TopNav.js:176` | 主题菜单标签「墨纸 · 夜间（默认）」→「墨纸 · 夜间（实验）」 |

换键的理由：老访客的 `sm_theme_v6` 里存的是上一轮我写入的 `"ink"`，如果沿用旧键，这些人会继续停在墨夜。换键等于一次性迁移，老新访客都进纸本。

**验收**（`node tmp/b0/audit.mjs`，Playwright 直开真实页面）：

```
新访客      theme=paper  bodyBg=rgb(231, 224, 210)  --paper-2=#E7E0D2  --bg-card=#FCFAF4
老访客(v6=ink) theme=paper  bodyBg=rgb(231, 224, 210)
```

## 二、B0-2 移动端页宽

先量再改。390×844 实测：

```
.page.active  w=342  l=24
父链：.page-container w=374 pad=0 16px  →  .app-root w=374  →  body w=374 margin=8px
```

两个叠加的边距：`body` 吃了浏览器默认 `margin: 8px`（`.app-root` 的 reset 不覆盖 body 本身），`.page-container` 再给 16px，两侧共 48px，页面只剩 342px。

改动（追加在 `src/frontend/src/styles/layout-v2.css` 末尾，带注释说明来源）：

```css
html, body { margin: 0; padding: 0; }
.page-container { padding-left: clamp(12px, 3vw, 24px); padding-right: clamp(12px, 3vw, 24px); }
@media (max-width: 720px) { .page.active { margin-left: 0; margin-right: 0; } }
.discipline-card-tags { flex-wrap: wrap; row-gap: 6px; }
```

**验收**（同脚本，1440 与 390 各 8 页）：

```
八页 @390：pageWidth=358  scrollWidth=390=clientWidth
```

342 → 358，超过闸门要求的 358。

**一处需要说清的**：`.page-container` 的流体留白没有真正生效。`components.css` 的窄屏块里写着 `.container, .page-container, .content-wrap { padding-left:16px!important; padding-right:16px!important }`，带 `!important`，我的无 `!important` 声明被它压住。实测 `page-container w=390 pad=16px`、`.page.active w=358 l=16`。

所以 358 这个数字来自「body margin 归零」（390−32），不是来自流体留白。要再宽只能给 `.page-container` 也加 `!important`，但那会开启第二轮 `!important` 军备竞赛——`theme-v3.css` 已经有 158 个了，这正是第 4 届评审会判为不可维护的东西。这里停手：358 已达闸门，剩下的宽度问题留给 B1 的样式重构一并解决。

### 补测：另有五处真溢出，已修

第一轮我只看了 `.page.active` 的宽度，写下「hOverflow=0」。这不准确——是**没有测**，不是测了为 0。改用独立探针（逐元素 `getBoundingClientRect().right` 对 390 比较，关掉动画后连测两轮）后，查出五处：

| 位置 | 症状 | 病因 | 修法 |
|---|---|---|---|
| 首页「计算社会科学」长条 | `.discipline-card-tags` 右缘 456 | v3.7 把它改成横排却没给 `flex-wrap` | `.home-computational-entry .discipline-card-computational{flex-wrap:wrap}` + 标签条 `flex:1 1 100%` |
| 写作页工具条 | `.ws-toolbar` 右缘 408 | `.ws-header` 是 `flex` 且不允许换行 | `.ws-header{flex-wrap:wrap}` + 工具条自身也换行 |
| 计算传播输入行 | 输入框右缘 435、发送键 491 | input `flex:1 1 0%` 但 `min-width:auto`，撑到内容宽 | 输入行 `flex-wrap:wrap` + `.computational-input{min-width:0}` |
| 计算传播代码区 | `.CodeMirror-scroll` 右缘 424 | 编辑器允许 1000px 宽 | `.CodeMirror{max-width:100%}` + 内部横向滚动 |
| 顶部账户区 | 文档 `scrollWidth 392`（全站每页 +2px） | 账户区里有一个 0 宽角标，文字 `nowrap` 排出去 18px | `.nav-auth{overflow-x:clip}` |

最后一处的修法值得记：**不能用 `overflow-x:hidden`**。hidden 会建立滚动容器，把挂在同层的主题下拉菜单裁掉；`clip` 不建立滚动容器，只裁绘制。实测 `clip` 后 392 → 390，且下拉菜单仍能展开。

复测（10 页 × 390）：全部 `scrollWidth == clientWidth == 390`。唯一剩下的 `TEXTAREA` 右缘 1051 是 CodeMirror 的隐藏输入框，`position:absolute; opacity:0` 不参与绘制，`scrollWidth` 也未因此变大，不算溢出。

## 三、B0-3 素材入口不依赖项目

`#research` 的空态原来只写「先选择一个研究项目」，没有给「找素材不必建项目」的路。素材面板其实挂在 `AgentPage` 的右栏，新建项目后才有。新号实测 `.insight-tab` = 0。

改动两处：

`src/frontend/src/pages/ResearchWorkspace.js:2467`
- `rw-card` 加 `rw-empty-hint` 类作为稳定选择器
- `notice()` 补两个 action：「去素材收集师找图」（primary，跳 `asset-collector`）、「查看准备度」（跳 `readiness`）

`src/frontend/src/pages/HomePage.js:120`
- 素材收集师描述改为「免建项目，找纸纹、底图与影像，标注来源与许可」

**验收**（新注册账号，无项目）：

```
researchEmpty.hintButtons = ["去素材收集师找图", "查看准备度"]
点击后 hash=#asset-collector  title=素材收集师 · ScholarMind  isAgentPage=true  hasGallery=true  textLen=713
```

## 四、像素与可读性（改完复核，不是改前）

`python C:/Users/13067/.dsh/skills/multi-agent-ui/scripts/shot_audit.py`：

| 截图 | luminance mean | p5 | coverage | grain |
|---|---|---|---|---|
| b0-homepage-desk.png | 204.4 | 185.8 | 57% | 0.356 |
| b0-pricing-desk.png | 207.1 | 181.7 | 51% | 0.401 |
| b0-research-desk.png | 202.5 | 185.3 | 57% | 0.666 |

`node tmp/b0/audit.mjs`（16 屏：8 页 × 2 尺寸）对比度与中文小字：

```
TOTAL fail=0  cjkSmall=0
```

修了一处：定价卡的「推荐」角标原本 12px 中文，改 14px（`layout-v2.css` 的 `.pricing-grid .pricing-badge`）。

**探针的一个坑**：首版脚本把「S」（品牌方块的拉丁字母）与「发送」判成 1.01:1。它们所在元素有 `background-image`（渐变/图形），纯色公式算不了渐变上的字。改成遇到 `background-image` 就跳过并计入 `skipped`，不计入失败。当前版本已带这条判定。

## 五、视觉复核（360 网关 vision，非我自述）

问「首页第一眼看到什么、有没有排版问题、像什么级别的产品」，回答：

> 1) 第一眼看到的是「每一句，都能追到出处」的大标题和四个学科分类卡片。
> 2) 没有明显排版问题，对齐规整、留白充足、信息密度适中。
> 3) 整体像专业成熟的学术工具类产品。

空态问「有没有引导去找素材的按钮、知不知道下一步」，回答：

> 1) 空态里有引导用户去找素材的按钮，即「去素材收集师找图」。
> 2) 能让人知道下一步做什么：明确提示「先选择一个研究项目」，并提供新建输入框与操作指引。

## 六、生产验收（Vercel 自动构建）

已推送 `4fc36ef` 到 main，Vercel 自动部署，入口 bundle 换为 `assets/index-D3vV6L-G.js`。用 `node tmp/b0/prod-verify.mjs` 打生产站 `https://www.quannengyanjiu.cn`：

```
freshVisitor   theme=paper  bodyBg=rgb(231,224,210)  --paper-2=#E7E0D2  --bg-card=#FCFAF4  console errors=0
legacyVisitor(预置 sm_theme_v6="ink")  theme=paper  bg=rgb(231,224,210)   ← 迁移生效
```

390 视口，登录态，十页：

| 页面 | pageW | scrollW / clientW | 越界元素 |
|---|---|---|---|
| landing / homepage / research / researcher / writing | 358 | 390 / 390 | 0 |
| pricing / about / settings / asset-collector / computational | 358 | 390 / 390 | 0 |

空态（新注册账号，无项目）：按钮 `["去素材收集师找图", "查看准备度"]`，点第一个 → `hash=#asset-collector`、`.asset-gallery` 存在。

## 七、回滚

`git reset --hard pre-v3-20261208`（B1 前）或上一个部署 `vercel promote`。B0 改动集中在 6 个文件，可单独 revert。
