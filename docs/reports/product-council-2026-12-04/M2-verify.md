# M2 验收 · 纸本主题贯穿全局

> 对应 roadmap M2（8.5 人日）：纸本 token、默认主题、七套收敛两套、中文字族、字阶上抬、圆角收敛、材质三件套、删玻璃模糊。
> 本轮只动前端样式与主题配置，未改任何业务逻辑与后端。

## 1. 做完的八件事

| # | 计划项 | 落地形态 | 证据 |
|---|---|---|---|
| M2-1 | 纸本 token 落地 | `variables.css` 重写为 544 行：纸 4 档、墨 3 档、朱砂/赭金/靛/苔各带文本档 | `--paper-0 #85784F` / `--paper-2 #DCCB98` / `--paper-3 #FDF9EE`、`--ink-0 #241E15` |
| M2-2 | 默认主题改纸本 | `store.js` 默认值、`App.js` 回退值、`index.html` FOUC 脚本三处统一 `paper` | 清空 localStorage 后首屏 `data-theme="paper"` |
| M2-3 | 七套收敛两套 | `[data-theme]` 块从 7 个降到 **2 个**（paper / ink），旧的 light·pure·warm·zen·eye-care·volcano 全部删除 | `grep -c '^\[data-theme=' = 2` |
| M2-4 | 中文字族 | `--font-serif` / `--font-sans` 补 `Noto Serif SC`、`Source Han Serif SC`、`PingFang SC`、`Microsoft YaHei` 回退链 | 标题走衬线、正文走无衬线，跨平台不再落到默认宋体 |
| M2-5 | 字阶上抬 | 6 档：12（仅拉丁）/14/16/24/34/56；`--text-xs` 与 `--text-sm` 均为 14px | 8 页正文最小中文 = 14px，`中文 <14px = 0` |
| M2-6 | 圆角收敛 | 只留 4/6/10；落地页 7 处 999px 胶囊改 4px 纸签 | `999px` 仅剩 2 处（印章/圆点，非按钮） |
| M2-7 | 材质三件套 | body 叠加帘纹（0.014）+ 竖缝（96px）+ 纸纹渐变，`background-attachment: fixed` | 截图主色 `#DCCB98` 纸面、`#FDF9EE` 纸卡 |
| M2-8 | 删玻璃模糊 | `backdrop-filter` 从 13 处降到 **0** | `grep -ro backdrop-filter = 0` |

## 2. 双主题复核（8 页 × 2 主题，Playwright 实测）

| 页面 | 纸本：中文<14px | 纸本：对比度<4.5 | 墨纸：中文<14px | 墨纸：对比度<4.5 |
|---|---|---|---|---|
| landing | 0 | 0 | 0 | 0 |
| homepage | 0 | 0 | 0 | 0 |
| research | 0 | 0 | 0 | 0 |
| researcher | 0 | 0 | 0 | 0 |
| writing | 0 | 0 | 0 | 0 |
| settings | 0 | 0 | 0 | 0 |
| computational | 0 | 0 | 0 | 0 |
| about | 0 | 0 | 0 | 0 |

对比度算法：逐文本节点取真实底色（含半透明叠加与渐变首停靠），`(L1+0.05)/(L2+0.05)`，阈值 4.5:1。

## 3. 顺带修掉的四个真缺陷

1. **`.btn` 没有底色**：非 primary 按钮露出浏览器原生 `#F0F0F0` 灰底，纸本里像贴了张冷灰纸，墨纸里直接变成浅色块。改为 `background: transparent`。
2. **危险区底色不随主题**：`--accent-red-dim` 只有一套浅色值，墨纸里深底上出现浅色卡。按主题给两套 rgba。
3. **学科标签色脏**：`--accent-purple-dim` 叠在纸页上生成 `#9F7840` 脏金，紫字只有 1.9:1。改为纸签样式（纸底 + 墨字 + 1px 界线）。
4. **编辑器行号看不见**：CodeMirror 的 gutter 用主题自带 `#E0E2E5`，纸底上 1.3:1。改为 `--ink-1`，并把编辑器底色对齐纸卡。

另修：`Onboarding` 里「4 种主题 深色/浅色/洁白/温暖」「Flash/Pro 模式」两处过期文案，改为「2 种主题 纸本/墨纸」「速览与深读两种模式」。

## 4. 验证

- 23 条路由全部可达、无 404、无 console error（`node tmp/s0/routes.mjs`）
- 后端回归：`pytest src/backend/tests/test_routers -q` → **55 passed**（59s）
- 截图：`docs/reports/product-council-2026-12-04/shots-m2/`（8 页纸本 + homepage/settings 墨纸）
- 像素主色：各页 `#DCCB98` 46–90%、`#FDF9EE` 12–29%，墨纸 `#1D1811` 57–66%、`#241E15` 18%
- 行尾：本轮有 5 个文件被 Windows 写回成 CRLF，已统一还原为 LF，`git diff --stat` = **29 files, +1191 / −1479**

## 5. 与 plan 的偏差（要认账的三条）

1. **纹理没用 1KB 噪点 PNG**：改用纯 CSS 帘纹 + 竖缝，挂在 `body::after` 固定层（`position:fixed; z-index:60; pointer-events:none; opacity:.55; mix-blend-mode:multiply`）。第一版写在各页面容器上被不透明底色盖住，实测振幅只有 0.54%；改到叠加层并把 `--texture-hairline` 提到 0.045 后，同一空白纸面振幅从 0.54% 升到 **1.35%**（mean 202.2→200.4，sd 1.09→2.72），落在 plan §3.3 的 0.8–2% 区间。不用噪点图的原因是 96px 平铺在 4K 屏有可见接缝。plan 里「材质四层」实际落地为两层。
2. **中文字族只做回退链，没做子集化自托管**：要做 pyftsubset 3500 字分片（首屏 200–450KB），属于独立任务，未在本轮做。当前依赖系统字体，Mac/Windows 会有字形差异。
3. **没有做 18 个组件状态矩阵**：roadmap 里归在 M3 的入口化，不在 M2 范围。

## 6. 交给 M3 的前置

- 中文字族子集化与自托管（约 1.0 人日，建议与 M3 的前端包体优化合并做）
- 组件状态矩阵（空/错/慢/完成四态）铺到 22 路由
- 纸本样式下重拍 390px 移动端并复核字号与对比度（本轮只做了 1440）
