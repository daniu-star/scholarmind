# S3 素材收集师 · 种子画廊 + 联网检索（2026-12-04）

> 起点是 plan §6 的降级档（1.0 人日）：用本地种子素材把链路跑通。之后实测发现 **Openverse 公开 API 与缩略图都返回 `access-control-allow-origin: *`**，浏览器可直连，于是把「搜 → 看 → 采纳」补成真联网，无需后端。
> 仍留给完整版（4.0 人日）的是：许可核验持久化、下载入库到 `/static/assets`、`usable` 三态、配额与 QPS、归档。

## 做了什么

| 层 | 改动 | 文件 |
| --- | --- | --- |
| 注册 | `AGENT_META.asset_collector`（名称、角色、三条建议、输入占位）。**只进 AGENT_META，不进 AGENTS**——`AGENTS` 被 ReadinessPage 当角色卡列表用，加进去会多出第 7 张卡 | `src/utils/constants.js:5` |
| 路由 | 新增 `asset-collector` → AgentPage，`agentId: 'asset_collector'` | `src/app/router.js:60`、`:75` |
| 入口 | 右栏 tabs 由 3 个（任务/资料/协作）扩到 4 个（+素材）；`repeat(3,1fr)` → `repeat(4,1fr)` | `src/pages/AgentPage.js:266`、`src/styles/pages.css:607` |
| 面板 | 新组件 `AssetGallery`：标题 + 计数 + 检索行（输入 + 检索 + 4 个快捷词）+ 卡片网格 + 「上传本地素材」 | `src/components/research/AssetGallery.js` |
| 联网检索 | `GET https://api.openverse.org/v1/images/?q=…&license=cc0,pdm&page_size=8&mature=false`，9s 超时，`seq` 丢弃过期响应；中文词表映射到英文查询（纸纹→paper texture 等 15 组） | 同上 |
| 兜底 | 三态：`loading` / `empty` / `error`。断网或超时 → 自动回本地 7 张种子 + 「网络不可用，已回到本地种子。」 | 同上 |
| 采纳动作 | 点「采纳」→ 把 `![标题](url)` 写进对话输入框、聚焦、toast。网络素材额外附一行 `来源：<原页面>`，公有领域可免授权但不免署名与回溯 | `src/pages/AgentPage.js:377` |
| 种子素材 | 6 个自绘 SVG（纸纤维 / 同心圆 / 山脊折线 / 印章块 / 光尘 / 布纹），全部自有 CC0，共 ~7KB | `src/frontend/public/seed-assets/` |
| 真实素材 | 1 张实拍帘纹纸（Wikimedia Public domain，1024² WEBP 82,976 B），验证「真素材能进画廊并正常渲染」 | `src/frontend/public/seed-assets/paper-fiber-real.webp` |
| 样式 | 检索/状态/卡片/采纳各态共 21 条规则，只用现有 token（`--border/--bg-card/--text-*`），不引入新色 | `src/styles/components.css` 末尾 |

## 验收（Playwright 实测，dev 服务 5174）

| 项 | 结果 |
| --- | --- |
| tabs 数量与文案 | 4 个：任务 / 资料 / 协作 / 素材 |
| 切到「素材」 | 面板 `active` 且 `display` 非 none |
| 卡片数（种子态） | 7 |
| 图片加载（种子态） | 7/7 `naturalWidth > 0`，无 broken |
| 点击采纳（种子） | 输入框值 = `![同心圆 · 朱砂](/seed-assets/geometry-circles.svg)`，焦点在 `.chat-input`，toast「已插入对话输入框」 |
| 搜索「纸纹」 | 首选词映射为 `paper texture` → 8 张网络卡，标题干净（`Watercolour paper texture` 等），`failed: []`、`consoleErrors: []` |
| 搜索「水墨」 | 8 张网络卡，计数「8 张 · 网络」，网格单列 291px，卡片 8 张等宽 291 / 等高 137 |
| 横向溢出 | `grid.scrollWidth == clientWidth`、`panel.scrollWidth == clientWidth`，`btnOverflow = 0`；1280 / 1440 / 1920 三档视口下 `documentElement` 均无横向滚动 |
| 字号（逐文本节点扫描） | 种子态 30 个文本节点、联网态 33 个，字号集合只有 `[14]`；**中文 < 14px = 0** |
| 元信息截断 | 卡片元信息从 `网络 · 授权 · 作者` 拆成 `网络 · 授权`（实测 0 条被 ellipsis 截断），作者与原页面进 `card.title` 悬浮提示 |
| 采纳网络素材 | 输入框值 = `![reindeer landscape. Ink wash painting](https://api.openverse.org/v1/images/b7db20b8-…/thumb/)` + `来源：https://www.rawpixel.com/image/13956930/…`，按钮转「已采纳」并 `disabled` |
| 断网降级 | `route abort **/api.openverse.org/**` → 计数「7 张 · 本地」、提示「网络不可用，已回到本地种子。」、`tone=error`、7 张卡 |
| 控制台 | 仅 `/api/v1/health` 与 `/api/v1/agent/topics/*` 404（无后端，非资源缺失） |
| 截图 | 种子态 `tmp/ui-audit/proto/asset-seed.png`、联网态 `tmp/ui-audit/proto/asset-net-panel.png`（面板局部，deviceScaleFactor 2） |

## 与 plan 的偏差（要记账）

1. 路径用 `/seed-assets/` 而非 plan 写的 `/static/assets/`：项目现有 public 下没有 static 约定，`/seed-assets/` 与 `public/seed-assets/` 同名直出，少一层映射。
2. 没做 manifest.json 网络请求：清单内联在组件里，少一次首屏请求；接后端时改成 `GET /assets` 再说。
3. 采纳只写引用到输入框，没有「已采纳素材清单」持久化——那属于完整版的入库（`state.assets` + `/assets` 接口）。
4. **热链**：网络素材当前直接引用 `api.openverse.org` 的缩略图 URL，违反 plan §4.11「只从 `/static/assets` 出图，不热链」。降级档接受这条债，理由是它让「搜 → 看 → 采纳」在今天就能验证；完整版的 `POST /assets/fetch` 落盘后替换 `item.file` 即可，组件无需再改。
5. **许可未持久核验**：请求带 `license=cc0,pdm` 过滤，但不在前端二次校验返回项的 `license` 字段；`usable` 三态留给完整版。
6. 无配额/QPS 限制：完整版才做每课题 2MB、单文件 250KB、QPS ≤1。

## 本轮自纠：字号

初版面板样式用了 10–13px 中文（`.asset-name 12`、`.asset-tag 10`、`.asset-adopt 11`），正是 plan §2 判定的「文字被压缩」。已按 plan 红线（中文 14px 起、12px 只给拉丁）全量抬到 14px：标题/计数/提示/名称/元信息/采纳/上传/输入/按钮/快捷词/状态共 11 处。
连带修了布局：右栏只有 280–320px，两列放不下 14px 中文标题，`.asset-grid` 改**单列横卡**（缩略图 84×84 `object-fit: cover` + 右侧文字），8 张卡实测等宽 291、等高 137，无横向溢出。

## 已知不足（留给 S1 视觉层）

- 纸纤维、光尘、布纹三张缩略图在纸底上几乎看不出内容，需要描边或压暗底色做区分。
- 网络卡片的作者与原页面现在只在 hover 提示里，移动端无 hover；完整版应给卡片加「来源」按钮或详情抽屉。
- 面板密度偏高（8 张卡 + 上传块），完整版要改成折叠分组或虚拟滚动。