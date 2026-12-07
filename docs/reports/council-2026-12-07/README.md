# 第 2 届产品研讨会（2026-12-07）

对象：ScholarMind 前端全站（22 条路由 / 12 个页面）与素材收集师 Agent。
目的：回答「为什么用户觉得越改越弱、页面呈现不完整、功能对不上」，并把答案变成可验收的排期与设计系统。

## 怎么读

| 你想知道 | 打开 |
|---|---|
| 会上定了什么、谁反对了什么 | `minutes.md` |
| 到底有哪些问题、哪条被推翻 | `issues.md`（84 条 + 红队裁决） |
| 先修什么、怎么验收 | `roadmap.md`（B0–B4） |
| 视觉到底长什么样、参数是多少 | `design-system.md` |
| 想亲手点一下新设计 | `proto/proto-v4.html`（单文件、零外链） |
| 原始评审记录与证据 | `reviews/00-facts.md` 起 |

## 十一席

00 取证（我）；01 美术；02 设计；03 文案；04 客户端；05 UX；06 产品；07 服务端；08 算法模型；09 构造用户；10 红队。

## 结论摘要

1. **纸面不是纸**：卡片与页面同色、界线 1.00:1、纸纹是 300 条规则横线（真扫描件在库里却零引用）。
2. **系统不是系统**：175KB 单行 CSS 里 433 条自定义属性、209 个名字、124 个跨块冲突；字阶字面量 17 种、解析后 44 种。
3. **入口不是入口**：`agent` 路由零入边、着陆页与首页像两个网站、错误链接整页纯白。
4. **承诺落空**：素材收集师在 HEAD 上未注册，运行态 400；前端有入口、后端拒绝。
5. **已修**：404 页面透明（`.page.active{opacity:1}`），实测 `opacity` 0→1。

## 上线记录（2026-12-07）

| 项 | 结果 |
|---|---|
| 代码提交 | `cad98a9` 素材收集师可用 + 三源检索 + 404 修复；`b1f86f2` 本报告与 PRD v2.1 |
| 部署 | Vercel 自动构建，入口 bundle `index-B8m6jbEM.js` |
| 素材收集师 | `POST /api/v1/agent/chat` 带 `agent_id=asset_collector` → **200**，返回带判断句与 7 列表格的正文（此前 400 `AGENT_NOT_FOUND`） |
| 404 页 | 未知路由 `opacity:"1"`、`display:"block"`、`textLen 39`（此前 `opacity:"0"` 整页纯白） |
| 正常页 | `#homepage` `opacity:"1"`、`textLen 615` |
| 回归 | 后端 849 passed / 1 skipped；23 路由无 404；`npm run build:frontend` 通过 |

## 证据与脚本

- `evidence/probe-styles.json`、`evidence/dom-metrics.json`、`evidence/pixel-landing.json`
- `shots/` 六屏 × 两尺寸截图，`assets/` 素材收集师截图
- 复现：`python tmp/council/check-404.mjs` 类脚本不落库，实际脚本在 `tmp/council/`
