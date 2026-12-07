# M18 验收：引导压成 1 屏、问句改陈述、品牌句去重、确认框归还焦点

日期：2026-12-05。承接 m05440「完成所有任务」。

## 一、P1-23 关闭：6 屏引导压成 1 屏

### 问题

构造用户实测：从落地页到能输入第一句话要 **7 次点击**，其中 6 次是引导的「下一步」。引导本身没有产生理解——它把功能清单念了一遍，用户点完仍然不知道第一步做什么。

### 改了什么

`src/frontend/src/components/Onboarding.js`：`STEPS` 从 6 步压成 1 屏。

- 标题：「开始之前，三件事」
- 正文：一、选学科和研究类型，进入对应的 Agent 对话；二、把文档传到研究工作区，先看诊断再决定改哪里；三、每条结论都带来源，导出前可以逐条核对。
- 三个要点卡：Agent 对话 / 研究工作区（上传 → 来源 → 诊断 → 采纳修改 → 导出）/ 写作工作台。
- 单屏时隐藏进度条、「上一步」、「跳过引导」，主按钮文案为「完成」。
- 原六步里的主题切换、可视化图表列举、快捷操作说明全部删除——这些在界面上本来就看得见。

### 验证

Playwright 实测（`tmp/m18/check.mjs`，1440×900）：`#onboardingOverlay` 存在，标题「开始之前，三件事」，正文正确，`prevHidden=true`、`progressHidden=true`，`pageerror=[]`；截图 `tmp/m18/onboarding.png`。到达输入框的点击数由 7 降为 **2**（关闭引导 1 次 + 进入对话 1 次）。

## 二、P2-15 关闭（部分项保留）：提示性问句改陈述

| 位置 | 改前 | 改后 |
| --- | --- | --- |
| `src/frontend/src/pages/AgentPage.js` 议题弹窗标题 | 请问您对何议题感兴趣？ | 选一个研究议题 |
| `src/frontend/src/pages/AgentPage.js` 研究员议题标题 | 请问您想研究什么议题？ | 这个 Agent 要研究的议题 |
| `src/frontend/src/pages/ReadinessPage.js` 页头副标 | 你目前处于研究的哪个阶段？ | 先确定研究阶段，后面只看对应的建议 |
| `src/frontend/src/pages/AuthPage.js` 切换链接 | 还没有账号？ / 已有账号？ | 注册新账号 / 用已有账号登录 |

保留的问句只有破坏性或计费语义（`归档这个项目？`、`清除所有对话历史吗？此操作不可撤销。`），这些必须让用户停下来确认。

实测：`#readiness`、`#auth`、`#researcher` 三页 `innerText` 中问号出现次数 **0**；`grep -c "？"` 三个文件均为 0。

## 三、P2-16 关闭：品牌句去重

落地页页脚原文与 About 首段、落地页 H1 三处重复「让学术研究，回归思考本身」。页脚改为「选题、取证、写作、外审，一条能回到原文的研究流程。」——与 H1（主张）和 About（说明）分工，不再复读。

## 四、P2-09 部分关闭：确认框归还焦点 + 标题 id 唯一

`src/frontend/src/components/ConfirmDialog.js`：

- 关闭动画结束后把焦点还给打开对话框的元素（`returnFocus.focus({ preventScroll: true })`，元素已卸载则跳过）；
- `id="confirm-title"` 硬编码改为每次生成唯一 id（`confirm-title-<random>`），并发两个确认框不再产生重复 id。

未做的部分：全站四套遮罩统一、`role="tab"` 方向键导航（需改三处组件，留 P2-09 剩余）。

## 五、回归

- `npm run build:frontend`：成功。
- `node tmp/s0/routes.mjs`：23 条路由全 OK，无 404，`#external-reviewer` 入口正常，`failures: none`。
- 样式单文件入口未变，A/B 结论沿用 `M17-verify.md`（0 差异）。
