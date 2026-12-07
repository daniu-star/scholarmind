# M12 验收：入口、面包屑与死路

日期：2026-12-05 · 范围：`TopNav` / `AgentPage` / `ResearchTypePage` / `ComputationalPage` / `HomePage` / `ResearchWorkspace`

## 一、改了什么

| 编号 | 问题 | 改法 | 验证 |
|---|---|---|---|
| P1-21a | 面包屑除最后一级外全点不动：`createElement('a', { onClick })` 不会把 `onClick` 变成监听，`a` 也没有 `href` | 改成 `<button class="crumb-link">` + `addEventListener`，`<a>` 一个不剩 | `.breadcrumb a` 计数 0；点「首页」→ `#homepage` |
| P1-21b | `#research` 与 `#asset-collector` 在面包屑里没有分支（显示成「首页 › 首页」或缺失） | `getBreadcrumbs()` 增 `research → 研究工作区`、`asset-collector → 素材收集师`、`about → 关于` | research 页 `current=研究工作区`；素材页 `current=素材收集师` |
| P1-22a | Agent 页「＋ 新建研究项目」跳 `homepage`，用户想建项目却被送回首页 | 改为 `navigateTo('research')` | 点击后 `hash=#research` |
| P1-22b | 研究类型页步骤条第 ④ 步「开始研究」没有目标页 | 网格下加一行「不确定选哪个？先做准备度评估 →」，跳 `readiness` | `.step-fallback-link` 存在，点击 → `#readiness` |
| P1-22c | 计算社会科学出结果后没有任何下一步 | 执行成功后追加 `.computational-next`：「拿去写作」（writing）、「回研究工作区」（research） | 两按钮渲染，点击各自跳转 |
| P1-20 | 首页 CTA 恒为「开始一个课题」，进工作区又自动选中第一个项目 | 无最近项目时文案改「新建一个课题」，点进工作区写 `sessionStorage.sm_intent='new-project'`；`loadProjects` 见到意图就不自动选中，并把焦点放到新建输入框 | CTA 文案正确；落地 `#research` 后 `listItems=0`、`focused=rw-input`、意图已被消费（`sm_intent=null`） |
| P1-19 | 未填议题时显示「未命名研究项目」这类字面量假数据 | 改为「未填写研究议题」 | 代码级 |

## 二、两个真实 bug

1. **`createElement` 不绑定 `onClick`**：面包屑、以及若干处 `a` 标签都用了这个写法。`dom.js` 只处理 `className/text/innerHTML/属性`，不认 `onClick`；放在 `a` 上也没有 `href`，所以既不可点也不可聚焦。凡是"看起来能点但点了没反应"的地方，先怀疑这一点。
2. **模块级函数拿不到页面工厂里的 `page`**：`loadProjects()` 在模块作用域（`s` 也在那里），`page` 只存在于 `ResearchWorkspace()` 函数内（`:2360`）。第一版写 `page.querySelector(...)` 直接 `ReferenceError: page is not defined`，浏览器只在控制台报一次，功能静默失效；正确引用是 `els.root`（`:2675` 赋值）。

## 三、实测（`tmp/m12/nav-check.mjs`，真实 Chromium + 全 API mock）

| 断言 | 结果 |
|---|---|
| 首页 CTA 文案（无最近项目） | `新建一个课题` |
| 点 CTA 后 hash / 意图 / 焦点 / 列表项 | `#research` / `null`（已消费）/ `rw-input` / `0` |
| research 页面包屑 | 按钮 `[首页]`，当前 `研究工作区`，无 `<a>` |
| 点面包屑「首页」 | `#homepage` |
| 素材收集师页面包屑 | 当前 `素材收集师` |
| Agent 页「新建研究项目」 | `#research` |
| 研究类型页兜底链接 | `#readiness` |
| 计算页结果出口 | `[拿去写作, 回研究工作区]` |
| 控制台错误 | 0 |

构建：`npm run build:frontend` → `/assets/index-BwLCsg4o.js`。

## 四、偏差与遗留

- 面包屑在 ≤430px 隐藏（`layout.css` 原有规则），移动端没有替代导航；移动端底部 tab 仍是 4 项固定，`research` 与素材收集师不在其中。
- `sm_intent` 用 `sessionStorage` 而不是 `state`：前者刷新即失效，不会把"想新建"变成永久状态。
- P1-09（计算页能力开关）没做：后端未挂载 `code_execution` 时页面已能提示"暂未开放"，但**按钮本身仍可点**；要做成真正按能力渲染，需要后端把能力开关放进 `/api/v1/health` 或新建 capabilities 端点。
