# M14 验收：文案去括号化 + 代码执行能力前置

> 目标：把「用户可见的解释性括号」清掉（P1-24），并让「代码执行未开启」在点击前就可见（P1-09）。
> 结果：27 处用户可见文案改写；计算页运行按钮在能力关闭时直接停用并给出说明，而不是等用户点了才报错。

## 一、改了什么

| 文件 | 改动 | 条数 |
|---|---|---|
| `src/frontend/src/pages/ResearchWorkspace.js` | 「创建 revision 任务（finding_ids = 已选项）」→「按已勾选的问题创建修改任务」；`pro（更充分）/flash（更快）` 统一为「深读 / 速览」；诊断目标/维度、导出格式、模式选项、变更记录标签去括号 | 12 |
| `src/frontend/src/pages/AuthPage.js` | 密码、昵称占位符改「· 至少 6 位」「· 可选」；验证码提示改分号句 | 4 |
| `src/frontend/src/pages/SettingsPage.js` | 「服务地址（高级）」→「服务地址 · 高级」 | 1 |
| `src/frontend/src/pages/WritingWorkspace.js` | 论文标题/作者标签改「· 可选」 | 2 |
| `src/frontend/src/pages/AboutPage.js` | 「5 次进阶包 ¥19.99（含外审 30 天）」→ 逗号句 | 1 |
| `src/frontend/src/components/research/ProjectList.js` | 「新项目标题（1–200 字）」→「· 1–200 字」 | 1 |
| `src/frontend/src/components/research/DataNotePanel.js` | 「非数值即拒绝（不插值、不丢行）」→ 逗号句 | 1 |
| `src/frontend/src/components/PaperWorkbenchDialog.js` | 「（二进制格式将通过后端解析）」→「；二进制格式由后端解析」 | 1 |
| `src/frontend/src/components/research/DocumentUpload.js` | 上传提示去括号 | 1 |
| `src/frontend/src/pages/ComputationalPage.js` | 「（无法获取包列表 — 代码执行功能可能未启用）」→「（暂不可用：代码执行能力未开启）」；`CODE_EXECUTION_ENABLED` 外露改「请联系管理员」 | 2 |
| `src/frontend/src/pages/AgentPage.js` | 后端未启动提示里的 `uvicorn app:app --reload` 命令整句删除，改为「服务暂时连不上，请稍后重试。」 | 1 |
| `src/frontend/src/pages/ComputationalPage.js`（P1-09） | 页面初始化探测 `/code-execution/packages`，`403/404/501/503` 即停用运行按钮并挂一条说明 | 新增 |
| `src/frontend/src/styles/components.css` | `.computational-cap-note` 样式（纸底、1px 边、14px） | 新增 |

## 二、为什么这么改

1. **括号不是错误，解释性的括号才是**：`（0=消极，1=积极）` 这类在代码样例里是必要信息，留着；`（finding_ids = 已选项）` 是把内部字段名写给用户，删。
2. **术语统一优先于逐句润色**：`pro/flash` 在后台与 PRD 里到处都是，但界面上应该只有「深读 / 速览」两个词；这一改同时消掉 4 处括号与 1 处英文混排。
3. **能力前置而不是事后报错**：计算页原来点「运行」才报「暂未开放」，用户会以为是代码写错。现在探测失败就停用按钮 + 说明原因，把「不能做」提前到「点之前」。

## 三、验证

| 页面 | 检查 | 结果 |
|---|---|---|
| `#computational`（`/code-execution/packages` 返回 501） | 运行按钮是否停用 | `runDisabled=true`；说明文字「代码执行当前未开放，运行按钮已停用。需要时联系管理员开启。」；页面残留括号 2 处，均为代码样例（`（LDA）`、`（0=消极，1=积极）`） |
| `#homepage` / `#readiness` / `#about` / `#auth` | 可见文本中 3 字以上解释性括号 | 全部 **0** |
| 构建 | `npm run build:frontend` | `dist/assets/index-CE_dRBI4.js` |
| 路由 | 23 条 sweep | 全 OK、无 404、`external-reviewer` 入口正常、`failures: none` |
| 请求层回归 | `tmp/m13/api-check.mjs` | 401→refresh→200 仍正常；切页 `navToken 2→3` |

## 四、未做

- 剩余全角括号多在代码样例、正则与注释里，属必要内容，不再清理。
- P1-16 CSS 分包、P1-19 四态全覆盖、P1-23 引导降级（6 屏 → 1 屏）仍未做。
- P2 批次（22 条）尚未开始；其中 P2-13 `store.state.cnkiResults` 死字段、P2-14 65 个死 token 可低成本清掉。
