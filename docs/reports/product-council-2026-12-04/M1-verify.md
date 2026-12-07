# M1 止血 · 第一批交付记录

日期：2026-12-04
范围：仅 `src/` 的七处改动；未动 `docs/` 以外任何其它代码。
依据：`issues.md` P0-01 / P0-02、`roadmap.md` M1-01 / M1-02 / M1-09。

---

## 1. 改了什么

| # | 问题 | 文件 | 改动 |
|---|---|---|---|
| 1 | 幽灵路由导致 `create_app()` 起不来 | `src/backend/app.py:263,286-287` | 从 import 行移除 `skills, browser_agent`；删除两条 `include_router`；加注释说明 FR-12 已下线该能力 |
| 2 | 落地页三处越界承诺 | `src/frontend/src/pages/LandingPage.js:89,128,130` | 「杜绝幻觉与空谈」→「结果附来源」；「打磨至顶刊水平」→「多轮审稿，逐条给依据」；「直至达到 CSSCI 顶刊发表水平」→「每条说明理由；修改进 diff，可逐条采纳或拒绝」 |
| 3 | 硬编码 96 分评分环 | `LandingPage.js:132-140`、`src/frontend/src/styles/pages.css:59-63` | 删掉 `conic-gradient(...96%...)` 评分环，改为三张审稿结论卡（必改 / 可辩护 / 已采纳），不复用任何分数 |
| 4 | 同类承诺散落三页 | `AboutPage.js:86`、`HomePage.js:74`、`Onboarding.js:46,48,56` | 删「CSSCI/SCI 模板、一键导出符合投稿要求」「接入 CSSCI 文献库」「11 种 Origin 风格图表满足 CSSCI/SSCI 标准」 |
| 5 | `lastProjectId` 只读不写 | `src/frontend/src/pages/ResearchWorkspace.js:668` | `selectProject()` 成功后写 `state.lastProjectId = project.id`，首页 CTA 才有判据 |

行尾：`Onboarding.js`、`ResearchWorkspace.js` 在 HEAD 是 CRLF，已按原样写回，避免整文件 diff。

---

## 2. 验证证据

### 2.1 发布可复现（P0-02）

```
$ python -c "from src.backend.app import create_app; create_app()"
{"event": "research module enabled=true", ...}
app built OK, unique paths: 10
skills: []   browser: []
```

修复前同一条命令：`ImportError: cannot import name 'skills' from 'src.backend.routers'`。

回归测试：

```
$ python -m pytest src/backend/tests/test_routers -q
55 passed, 1 warning in 207.04s
```

修复前该目录是 **16 passed / 39 errors**（39 个 error 全部来自 `create_app()` 的 ImportError）。

### 2.2 承诺扫描（P0-01）

```
$ grep -rnE "顶刊|CSSCI|杜绝幻觉|96 分" src/frontend/src src/frontend/index.html
0
```

修复前 8 处（LandingPage 3、AboutPage 1、HomePage 1、Onboarding 3）。

### 2.3 落地页渲染

| 检查项 | 结果 |
|---|---|
| `.mockup-verdict` 卡片 | 3 张：必改 / 可辩护 / 已采纳 |
| `.mockup-score` 评分环 | 0（已删除） |
| 页面可见文本含承诺词 | 0 |
| `.reveal` 区块可见 | 11 / 11 |
| 404 资源 | 仅 `/api/v1/health`（本环境无后端，预期） |

截图：`tmp/ui-audit/m1-landing.png`（1440×900，整页）。

### 2.4 `lastProjectId` 端到端

用 Playwright 拦截 `/api/v1/research/*` 返回一个项目，访问 `#research`：

```json
{
  "stored": "\"proj-1\"",
  "workspaceTitle": "研究工作区",
  "cta": ["继续上次课题"],
  "errors": []
}
```

即：进入工作区后 `sm_lastProjectId` 落盘为 `proj-1`，回到首页 CTA 从「开始一个课题」变为「继续上次课题」。

---

## 3. 变更面

```
git diff --stat
21 files changed, 217 insertions(+), 379 deletions(-)
```

本轮 7 个文件：`app.py 3/3`、`LandingPage.js 40/7`、`pages.css 6/6`、`AboutPage.js 1/1`、`HomePage.js 9/1`、`Onboarding.js 3/3`、`ResearchWorkspace.js 2/0`。

---

## 4. M1 里还没做的

| 项 | 为什么没做 | 依赖 |
|---|---|---|
| 埋点接回（`analytics.py` 395 行零调用） | 需要先定九事件口径 | 产品经理确认事件名 |
| 生产错误脱敏（`is_dev` 恒真吐 `{exc}`） | 会改到 500 响应结构，需同步前端错误提示 | 前端 `api.js` 文案 |
| serverless 执行路径与 beat 迁移 | 需要部署侧确认 Cron 可用 | `DEPLOYMENT_STATUS.md` §13 |
| 备份与 readyz 真检查 | 需要 Neon 快照策略 | 基础设施 |
| `pytest` 全量 628 个函数 | 单跑 `test_routers` 已 207s，全量约 25 分钟 | 放到 CI |
