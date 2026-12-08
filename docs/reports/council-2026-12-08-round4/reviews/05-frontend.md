# 05 · 客户端开发组席位（前端）

## 我独立观察到的三条

1. 样式不是一套，是两层互相压：`theme-v3.css` 用 158 个 `!important` 压 `components.css`，而 `components.css` 的 170,683 B 全压在单行（`src/frontend/src/styles/components.css:7`）。
2. 9 份样式表只有 4 份被引入（`src/frontend/index.html:13-18`），另外 5 份 87,350 B 从未发布，其中 reset 与 7 条 `@font-face` 是死代码（`src/frontend/src/styles/base.css:2-50`）。
3. 交互被元素自己裁掉：`.home-toolbar-btn`、`.asset-card` 既 `overflow:hidden` 又被 `decorate()` 打上 `data-tilt`（`src/frontend/src/utils/interactions.js:436`），`preserve-3d` 被强制扁平（`src/frontend/src/styles/interactions.css:198`）。

## 问题表

| 级别 | 现象 | 证据 | 影响 | 建议动作 | 验收方式 |
|---|---|---|---|---|---|
| P0 | 主题层靠 158 个 `!important` 压旧层 | `src/frontend/src/styles/theme-v3.css:243-252`（`body::after` 连 5 条）、`:256-262` | 四轮微调都加在覆盖层，改一处破两处 | 新建 `@layer` 层序，层外禁止 `!important` | 全仓 `!important` ≤5 |
| P0 | `components.css` 单行 170,683 B | `src/frontend/src/styles/components.css:7`；全文 177,528 B / 60 行 | diff 不可读，改动只能整行覆盖 | 按域拆 6 份，单份 ≤300 行 | 单文件 ≤40 KB 且 ≥200 行 |
| P0 | 5 份样式表未发布 | `src/frontend/index.html:13-18`；`src/frontend/src/styles/base.css:2-50` | 87,350 B 死代码；`src/frontend/src/pages/LandingPage.js:300` 仍按 `pages.css:99` 注释 | 删除或并入，注释改指实际文件 | 产物无未引用 CSS |
| P1 | 首屏 CSS 213,195 B 阻塞渲染 | 构建产物 `dist/assets/index-BENDQ9x0.css`；`src/frontend/vite.config.js:19` | 大于入口 JS 59,559 B，无 critical 拆分 | 拆首屏/非首屏，后者改异步载入 | CSS ≤95 KB、gzip ≤18 KB |
| P1 | 两个全文档 `MutationObserver` | `src/frontend/src/utils/interactions.js:274`、`:399` | 每次 DOM 变更触发全量 `querySelectorAll` 加 `getBoundingClientRect`（`:237-252`），流式输出逐帧强制布局 | 合为一个，rAF 合并且只扫新增子树 | 流式 60 秒无 long task |
| P1 | `overflow:hidden` 抵消倾斜 | `src/frontend/src/styles/components.css:7`；`src/frontend/src/utils/interactions.js:436`；`interactions.css:198` | 3D 上下文失效，±6° 退化为 2D 平移 | 裁剪层与倾斜层分离 | 倾斜卡 `transform-style` 为 `preserve-3d` |
| P1 | 聚光灯只加一层阴影 | `src/frontend/src/styles/interactions.css:181` | 深色纸面无参照物，感知不到 | 底色提阶与 1px 描边同时给 | 盲评能说出「有光」 |
| P1 | 素材面板无移动端入口 | `src/frontend/src/pages/AgentPage.js:323`（第 4 个 tab）；`AgentPage.js:653-654` 只开 tasks/sources | ≤900px 侧栏 `visibility:hidden`，素材不可达 | 移动 tab 增「素材」或画廊提到对话流 | 375 宽下 3 次点击可达 |
| P1 | 全页铺 82,976 B 纸张纹理 | `src/frontend/src/styles/theme-v3.css:242`；`src/frontend/public/seed-assets/paper-fiber-real.webp` | 首屏多一次 512px 平铺解码 | 改 CSS 渐变或延迟至 idle | 首屏无该请求 |
| P2 | `will-change` 常驻 | `src/frontend/src/styles/interactions.css:198-201` | 每页 14/11/4/1 个倾斜节点常驻合成层 | 仅 pointerenter 挂、离开移除 | 合成层数 ≤4 |
| P2 | 字体与 reset 各两份 | `src/frontend/src/styles/components.css:7` 内 7 条 `@font-face`；`base.css:2-50` | 两处维护，易漂移 | 只留一份 | 字体请求数 7 |

## CSS 重建方案（3 人日）

新文件：`styles/layers.css`（`@layer reset, tokens, layout, components, pages, motion;`）、`styles/tokens.css`（两套主题 token）、`styles/reset.css`（`base.css` 的 reset 与 7 条 `@font-face`）、`styles/components/{shell,card,form,overlay,agent,page}.css`。

D1：建层序与 token，四个旧 `link` 保持不动，视觉零变化。D2：按域拆 `components.css:7`，用层序替代 `!important`，先迁 `background`、`display`、`box-shadow`、`gap` 四类（`theme-v3.css` 中占比最高）。D3：合并 `interactions.css` 规则、删除 5 份未发布文件、6 页双主题截图回归、接 CI 体积断言。

引入顺序：`layers` → `tokens` → `reset` → `layout` → `components/*` → `pages` → `motion`，覆盖关系全部由层序决定，不靠选择器权重。

灰度：`index.html` 内联脚本按 `localStorage.sm_css` 只输出一个 `link`，值 `v3` 走旧四文件合并产物，`v4` 走新层；默认 `v3`，内部账号与 `?css=v4` 走 `v4` 便于同源对照。

回滚：改一个 localStorage 值或一行 `link`，不动 JS；`v3` 产物在 CI 保留 30 天。

验收：`dist` CSS ≤95 KB（现 213,195 B）、gzip ≤18 KB（现 35.83 kB）；全仓 `!important` ≤5（现 200）；Lighthouse 移动端 Performance ≥85、LCP ≤2.5 s、TBT ≤200 ms；首屏 FCP ≤1.2 s（Moto G4 模拟，重建前先记基线）；样式表请求数为 1。
