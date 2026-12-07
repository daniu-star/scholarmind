# 交付索引 · 2026-12-04

用户指令：`从1-3逐步做`（m01030）。三件事的状态与证据都在这里。

## 一、S0 止血 —— 已完成并实测

代码已落，17 文件 +146/−359，未动视觉层。

| 项 | 验证证据 |
|---|---|
| 删死代码 421 行（两个论文对话框 + `getPackages`） | `grep showPaperGenerationDialog/showPaperReviewDialog` = 0 |
| 遮罩 `_cleanup`（`AgentPage.js`） | 进 researcher 有 `#inputDialog` + `body` 锁；跳 about 后消失、可滚动 |
| 登出清 `sm_refresh_token`；401 刷新后不再回写已登录 | `TopNav.js` 补 3 个 key；`api.js` 比对 token 后丢弃结果 |
| 支付轮询可取消（`PricingPage.js` `_cleanup`） | 每轮首尾双向判断 |
| 标题单一后缀 | 22 路由全 `X · ScholarMind`，无三重后缀 |
| landing `.reveal` 接线 | 11/11 可见，opacity<0.9 计数 0 |
| `uploadedFiles` 持久化 + `lastProjectId` | 新增 2 个 watch；`HomePage` 出现唯一主 CTA |
| CodeMirror 自托管 | CDN 请求 0、本地 vendor 7、`window.CodeMirror` 为 function |
| 外审专家 404 修复 | `external_reviewer` → `external-reviewer`，点击后非 404 |
| 23 路由 sweep | 全 `kids=1`、无 404 标题 |

验收记录：`S0-verify.md`。未做（明确留给后续）：上传/诊断报告/提案 diff 三个 P0 的显式入口与四态、8 条 agent 路由的权限门 —— 都要改 `ResearchWorkspace` 的 UI 结构，不在「不碰视觉」范围。

## 二、按 plan v3 重画四屏原型 —— 原型已完成，Ardot 画布未写入

原型本体（已交付、可独立打开）：

| 产物 | 路径 |
|---|---|
| 单文件原型（27.0 KB，零外部请求，双击即看） | `proto-v3/proto-v3.html` |
| 四屏 PNG @2x | `proto-v3/v3-1.png` … `v3-4.png`、`v3-all.png` |
| 脱离依赖复拍 | `proto-v3/standalone-1.png` … `standalone-4.png` |
| 实测数据 | `proto-v3/audit2.json`、`density.json`、`texture.json` |
| 绘制规格 | `../proto-v3-spec.md` |
| 可重放操作（11 段 153 条） | `tmp/ui-audit/proto-v3/ops/` |

自审：中文 12px = 0；字阶越界 = 0（只允许 12/14/16/24/34/56）；圆角只有 4/6/10；裁切 / 溢出 / 越界 / 纯黑阴影 = 0；对比度 10.25 / 5.12 / 15.70 / 9.23 / 6.03 全部达标。文字密度：四屏可见汉字 472，平均每屏 118。

材质：点阵网格已换成「帘纹 0.014 + 竖缝 0.008 + 96×96 墨点 PNG（1,987 B）」三层，逐面实测振幅 0.57%（桌面）/ 1.02%（页）/ 1.15%（侧栏）/ 0.79%（校样纸），均低于 plan §3.3 的 2% 文字区红线。参数由 36 格对照标定，不是凭感觉。

Ardot 画布：**未写入，已判定阻塞**。自 13:12 起写接口持续返回 `rate limit exceeded`，累计 24 次探测（含两份文件、含 `batch_read`），跨约 3 小时；同期 `fetch_file_info` / `create_design` / `open_design` / `register_assets` 正常，HTML 也已 PUT 到预签名地址（200）——是服务端画布通道被限，不是调用或文件问题。恢复后按 `ops/screen-*.txt` 顺序重放即可（`check_ops.mjs` 校验 153 ops / 62 bindings / 0 problems）。

## 三、素材收集师 —— 已完成并实测（本地种子 + 真联网检索）

| 落点 | 内容 |
|---|---|
| `utils/constants.js:5` | `AGENT_META.asset_collector`（只进 META 不进 `AGENTS`，避免多出第 7 张角色卡） |
| `app/router.js` | `asset-collector` 路由，title「素材收集师」 |
| `AgentPage.js` | `AGENT_COLORS.dai`、`assetsPanel`、4 tab、挂载 `AssetGallery`、采纳时附「来源：」 |
| `components/research/AssetGallery.js` | 7 张种子 + **Openverse 联网检索**（`license=cc0,pdm`、8 条/页、9s 超时、中文词表 15 组、丢弃过期响应）+ 三态兜底 + 采纳写入输入框 + 本地上传 |
| `public/seed-assets/` | 6 个自绘 SVG（约 7 KB，自有 CC0）+ `paper-fiber-real.webp`（Wikimedia Public domain，82,976 B） |
| `styles/components.css` | 21 条 `.asset-*`，只用现有 token；中文字号一律 14px；单列横卡（缩略图 84×84） |
| `styles/pages.css:607` | `.insight-tabs` `repeat(3→4)` |

验证：4 tab、7 张种子卡 7/7 图 `naturalWidth>0`；搜「纸纹」→ 映射 `paper texture` → 8 张网络卡、标题干净、无失败请求；搜「水墨」→ 8 张卡等宽 291 / 等高 137、无横向溢出；面板逐文本节点扫描字号集合只有 `[14]`、中文 <14px = 0；元信息 `网络 · CC0`（0 条被截断），作者与原页面进 tooltip；采纳网络素材后输入框值为 `![标题](thumb url)` + `来源：<原页面>`；断网 → 「网络不可用，已回到本地种子。」+ 7 张本地卡。截图 `tmp/ui-audit/proto/asset-seed.png`、`asset-net-panel.png`。验收记录 `S3-verify.md`。

与 plan 的偏差六条（已记录）：路径 `/seed-assets/` 而非 `/static/assets/`；清单内联不请求 manifest；采纳只写引用不做入库持久化；**网络缩略图是热链**（完整版落盘替换 URL）；许可不在前端二次校验；无配额/QPS。
