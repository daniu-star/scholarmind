# 06-product.md — 功能完善度审查（Product Lead）

主链已成型，承诺未收口：16 条 FR 中 5 条落地、8 条半截、2 条空转、1 条已撤。三处最贵：旧双管线在线、素材师修复未验收、六个接口零入口。

## 问题清单

| 级别 | 现象 | 证据 | 影响 | 建议动作 | 验收方式 |
|---|---|---|---|---|---|
| P0 | 素材收集师在 HEAD 上确为断头，工作区修复未提交、未验收 | `git show HEAD:services/agent/prompt_builder.py:116` 的 VALID_AGENTS 不含它；工作区已改至 `:124` 并增 `prompt_templates/asset_collector.j2`、`tests/test_services/test_asset_collector_agent.py`（`git status` 均为未提交） | 修复漂浮在工作区，回滚即复发；三份评审可能撞上不同版本 | 提交并纳入 CI，00-facts 第 8 节第 1 条改标「修复在途」 | 干净 clone 上 `test_asset_collector_agent.py` 通过，`/agent/agents` 返回 9 项 |
| P0 | 旧双管线仍在线，首页与选型页各挂「一键生成」入口 | `app.py:313-314`；`components/PaperWorkbenchDialog.js:58`；`pages/HomePage.js:127`、`pages/ResearchTypePage.js:110` | FR-02 未达成；主链外可一键生成整篇论文，自评分随响应返回 | 下线两个 router 与该对话框入口 | `grep -r "paper-pipeline" src/frontend src/backend/routers` 命中 0 |
| P0 | `/api/v1/agent/agents` 只列 6 个，前端有封装无消费方 | `services/agent_service.py:993-1032`（缺 custom、external_reviewer、computational）；`services/agentApi.js:91` 零调用 | Agent 名单四处不一：6 / 8 / 9 | 改由 `VALID_AGENTS` 派生，准备度页改读接口 | 接口 9 项，准备度页有调用点 |
| P0 | 计算社会科学页以 `custom` 身份对话 | `pages/ComputationalPage.js:311` | 页面身份与提示词错配，计算场景无约束 | 改传 `computational` | 抓包 agent_id 为 computational，命中 `prompt_builder.py:271` 段提示词 |
| P1 | 任务徽标读技能数组 | `components/TopNav.js:153` | FR-12 残留；徽标数与任务数无关 | 改读任务计数 | 3 个任务时徽标显示 3；技能变化不影响徽标 |
| P1 | 导出失败不分类，生产仍回异常文本 | `pages/WritingWorkspace.js:423-435`；`routers/export.py:50` | FR-09 未达成，FR-15 被击穿 | 三态文案；500 只回 request_id 与错误码 | 400 与 500 文案不同；响应体不含异常原文 |
| P1 | 六个后端接口前端零入口 | `routers/writing.py:75`、`routers/research.py:586`、`:489`、`:1153`、`routers/upload.py:253`、`:327` | 死代码与回归盲区；`streamTaskEvents`（`services/researchApi.js:491`）无人调用 | 标 internal 或删除 | 逐行对账，调用点为 0 的按决策关闭 |
| P1 | 能力开关未下发代码执行 | `research/capabilities.py:761-769` 无该项；`pages/ComputationalPage.js:391-404` 靠 403/404/501/503 反推 | FR-13 只做一半，真值藏在状态码里 | capabilities 增 code_execution 项 | 关闭时 `/capabilities` 返回 disabled，前端按它渲染停用态 |
| P1 | 主题 UI 两套，CSS 仍五套选择器 | `pages/SettingsPage.js:48-51`；`styles/base.css:87-214`（dark/light/pure/warm）；`styles/variables.css:288,412` | 口径三处不一，切换语义失真 | 删残留四套选择器 | `styles/base.css` 的 `data-theme` 仅 paper/ink |
| P1 | 价格双源 | `pages/AboutPage.js:61-64` 硬编码；`config/catalog.js:17-20` 为单一源 | FR-14 未闭环，改价必漏一页 | About 页引用 catalog | 两页逐档价格脚本比对一致 |
| P2 | `supplement_revision` 代码零命中，未从验收矩阵删 | `docs/prd/ScholarMind_PRD_v2.0.md:127`；`docs/reports/R1_VERIFICATION.md:92` | FR-08 承诺悬空，AT-051 无法验收 | 从 AT-051 移除该子项 | 验收矩阵不再出现该词 |
| P2 | `skill_ids` 前端恒传，store 仍存技能键 | `pages/ResearchWorkspace.js:983`；`app/store.js:50`、`:76` | FR-12「一并撤下」未完成 | 删字段与本地键 | `grep -r "skill_ids" src/frontend` 命中 0 |

## FR 对账统计

已实现 5 / 部分 8 / 未实现 2 / 废弃 1，合计 16。

- 已实现：FR-01（`grep -rE "顶刊|CSSCI|杜绝幻觉|96 分" src/frontend/src` 命中 0）、FR-03（`pages/ResearchWorkspace.js:723` 写 lastProjectId）、FR-04（`research/contracts.py:392`、`:400-414`）、FR-07（`research/contracts.py:461`、`:478-482` 局部问题强校验 locator 与 quote）、FR-10。
- 部分：FR-05（记忆仅 `models/dto/response_mapper.py:43`）、FR-06（`services/material_level.py:55` 已落地，`services/rag_service.py:147` 摘要仍截 1000 字）、FR-09、FR-11（`app.py:68-84` dispatcher 仅随 lifespan 启动）、FR-13、FR-14、FR-15、FR-16（analytics 已回接 `routers/research.py:502`、`:504`，前端零入口；`ci.yml:75` security 仍 continue-on-error）。
- 未实现：FR-02（`routers/agent.py` 全程不建 ResearchTask，旧管线仍在 `app.py:313-314`）、FR-08。
- 废弃：FR-12（后端已撤 `routers/skills.py`，前端残留见上表末两行）。

## v2.1 变更清单

| 变更 | 类型 | 依据 | 验收 |
|---|---|---|---|
| 下线 paper_pipeline、paper_review 路由与「一键生成」入口 | 删除 | FR-02 | 前端与 routers 中该路径命中 0 |
| `/agent/agents` 改由 VALID_AGENTS 派生，准备度页改读接口 | 修改 | 名单四处不一 | 接口 9 项，页面有调用点 |
| ComputationalPage 对话身份改为 computational | 修改 | 页面与提示词错配 | 请求体 agent_id 为 computational |
| 导出失败三态文案，500 不回异常原文 | 修改 | FR-09、FR-15 | 400/500 文案区分，响应无异常原文 |
| 六个零入口接口标 internal 或删除，含未调用的 streamTaskEvents | 删除 | FR-16 | 对账表调用点为 0 的已关闭 |
| 清空 skill_ids、sm_skills 与徽标读数，徽标改读任务数 | 删除 | FR-12 | `skill_ids` 全局命中 0 |
| capabilities 下发 code_execution；主题 CSS 收敛至 paper/ink | 修改 | FR-13、跨屏一致 | 关闭时返回 disabled；`data-theme` 仅两值 |
| `supplement_revision` 从 AT-051 降级删除（不实现） | 降级 | FR-08 | 验收矩阵与 PRD 均不含该词 |
