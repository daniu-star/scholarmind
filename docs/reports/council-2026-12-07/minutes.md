# 第 2 届产品研讨会 · 会议纪要

**时间**：2026-12-07
**议题**：前端视觉与交互整体重做；用户提出六种交互效果与光标优化；产品是否「一眼看上去像 AI 做的」
**形式**：十一席书面评审（一人一文件，互不通信）→ 红队交叉质询 → 主审裁决 → 单文件原型验证
**产出**：本纪要、`prd-v2.1.md`、`issues.md`、`roadmap.md`、`design-system.md`、`proto/proto-v4.html`

---

## 一、决议摘要

| 编号 | 决议 | 状态 |
|---|---|---|
| D1 | 视觉主张定为「纸本剧场 / Ink & Light」：光源唯一、纸是唯一底面、层次靠纸与桌面的物理关系 | 已落原型 |
| D2 | 颜色收敛到 13 个 token，全部对比度实测达标；`--ink-2` 由 `#6B5F4A` 加深至 `#5C503D` | 已落原型 |
| D3 | 字阶收到 6 档（12/14/16/24/34/56），中文正文下限 14px | 已落原型 |
| D4 | 圆角收到 3 档（4/6/10），禁用 999px 胶囊 | 已落原型 |
| D5 | 阴影四档全部改暖调（`rgba(72,52,28,…)`），禁止纯黑 | 已落原型 |
| D6 | 纸纹改用 SVG `feTurbulence` 噪声，废弃点阵渐变 | 已落原型 |
| D7 | 玻璃只给浮层（菜单/模态/吸顶导航），纸页本体不加 | 已落原型 |
| D8 | 用户提的六种交互：悬停名牌、下拉滑出、聚光灯、滚动渐显、倾斜卡片、磁吸按钮 —— **全部保留** | 已落原型 |
| D9 | 自定义光标保留，桌面启用、移动端与 `reduce` 降级 | 已落原型 |
| D10 | 素材收集师从「断头 Agent」修成可用：后端注册 + 三源检索 + 影像卡片 | 已实现待部署 |

## 二、关键分歧与裁决

### 分歧 1：六种效果是否全留

**UX 席位**（`05-ux.md`）判四种否决：悬停名牌「零信息增量」、聚光灯「与纸面单一光源冲突」、倾斜卡片「热区与视觉错位」、磁吸按钮「给高频动作加位移噪声」。只留滚动渐显与下拉滑出。

**美术席位**（`01-art.md`）与**设计席位**（`02-design.md`）未否决，但都强调一点：效果必须服从单一光源，否则纸就假了。

**主审裁决**：六种全留，但按「是否改变信息」分两级：

- 一级（改变信息可见性）：下拉滑出、滚动渐显、悬停名牌。
- 二级（只改变注意力，不改信息）：聚光灯、倾斜卡片、磁吸按钮。

二级效果全部加约束：聚光灯同刻只亮 1 个目标（不是全屏光斑）；倾斜 ±6°（不是 ±20°）；磁吸半径 96px、位移系数 0.28（不是整块飞过来）。这三条约束来自 UX 席位的真实担忧，但否决理由不成立——用户明确要的是「页面效果弱」的解法，删效果等于不解决问题。

**理由**：用户 m07748 的原话是「整个页面效果比较弱」，要的是加法。UX 席位从可用性做减法没错，但那是默认态的正确性；这次要解的是观感太素。

### 分歧 2：`index.html` 是否只链一个 CSS

**设计席位**（`02-design.md`）报 P0：`src/frontend/index.html:13` 只链 `components.css`，`variables.css` / `base.css` / `layout.css` / `pages.css` / `poetry.css` 零引用，因此「变量表与页面层样式全部没加载」。

**主审复核**：`components.css` 文件头明写「ScholarMind 样式单一入口……顺序：变量 → 基础 → 布局 → 组件 → 页面 → 诗笺」，且文件内 `:root{--green-300:…}` 直接定义变量、`poetry.css` 的 `.poem-seal-no{font-size:9px}` 类规则亦然。即 **六份分表已被合并进 `components.css`**，不是没加载。

**裁决**：该 P0 降级为 P2 的「维护性问题」——源文件与产物双份并存，改错地方会不生效。不是显示缺陷。

### 分歧 3：PRD 命名

产品席位（`06-product.md`）主张出 v2.1。理由：`docs/prd/ScholarMind_PRD_v2.0.md` 是已执行基线，覆盖会丢变更链。

**裁决**：采用 v2.1，不覆盖 v2.0。

## 三、已实现（本轮）

| 项 | 证据 |
|---|---|
| 素材收集师后端注册（5 处 + 模板 + 测试） | `src/backend/services/agent/prompt_builder.py`、`prompt_templates/asset_collector.j2`、`tests/test_services/test_asset_collector_agent.py`（5 用例全过） |
| 素材收集师三源检索（Openverse + Wikimedia 图片 + Wikimedia 影像） | `src/frontend/src/components/research/AssetGallery.js`（13.7 KB，视频用静帧缩略图） |
| 影像卡片与采纳原图 | `adopt()` 里 `file: item.href`；`.asset-play` 角标 |
| 纸本剧场原型 v4 单文件 | `docs/reports/council-2026-12-07/proto/proto-v4.html`（34 KB，零外链） |
| 设计系统 v1 | `docs/reports/council-2026-12-07/design-system.md` |
| 后端全量回归 | `849 passed, 1 skipped`（649.28s） |
| 前端构建 | `dist/assets/index-r1QjaBIt.js` |

## 四、未完成（需排期）

| 项 | 原因 |
|---|---|
| 把原型 v4 的 token 合并进 `src/frontend/src/styles/components.css` | `components.css` 是 175 KB 单行压缩产物，只能追加，且需逐元素 A/B 回归（`tmp/m17/ab-count.mjs`） |
| 六种交互接入真实页面 | 原型是单文件静态页，真实页面有 23 条路由与状态机，需逐页判定适用范围 |
| 素材收集师部署上线 | 后端改动未提交、未部署 |
| 12 页视觉回归 | 需要重新截图比对 |

## 五、遗留风险

1. **视觉判断无通道**：`describe_image` 端点返回 HTTP 402（vision 余额不足），`read_image` 报「model does not declare image input」。本轮所有版式结论均来自脚本量化（几何、字号、对比度、溢出、外链），构图美感无法自证。原型需人眼复核一次。
2. **`components.css` 单行产物**：任何全文件重写都会丢失工作树累积改动（M18 P1-16 已踩过一次，被迫用 `git show HEAD:` 重建）。
3. **原型与真实页面的落差**：原型是「应该长什么样」，真实页面有 23 条路由、9 步状态机、6 个右栏 tab。合并时若按原型硬套，会重演「原型丢功能模块」的旧问题。

---

**参会**：美术（`01-art.md`）、设计（`02-design.md`）、文案（`03-copy.md`）、客户端（`04-frontend.md`）、UX（`05-ux.md`）、产品（`06-product.md`）、服务端（`07-backend.md`）、算法模型（`08-model.md`）、构造用户（`09-user.md`）、红队（`10-redteam.md`）、主审。
**取证**：`reviews/00-facts.md`、`evidence/probe-styles.json`、`evidence/dom-metrics.json`、`evidence/pixel-landing.json`、`shots/`（14 张）。
