# 失败可见性规则（v1，2026-12-09）

> 用户要求原文：**「以后不允许有一个任务失败，还没有提示。」**
>
> 这条不是一次性修 bug，而是产品级约束。本文件定义「什么算失败」「失败必须出现在哪里」「怎么验证没漏」。

## 1. 判定

一次用户发起的操作，只有两种合法结局：

| 结局 | 判定依据 | 必须出现的界面元素 |
| --- | --- | --- |
| 成功 | 收到服务端终态 `done` / 2xx 且业务状态为成功 | 结果本身（正文、文件、清单） |
| 失败 | 其它一切情况：非 2xx、流中断、终态 `error`、任务终态 `failed`/`cancelled`、请求异常 | 可见文字 + 原因；严重失败另有「重试」 |

**没有第三种结局。** 不允许「界面停在运行中」「气泡里留着半截话当完整答案」「按钮点完没反应」。

## 2. 三层出口

| 层 | 位置 | 覆盖 | 行为 |
| --- | --- | --- | --- |
| 行内 | 对话气泡 / 表单下方 / 面板 | 当前这一次操作的上下文 | 保留已收到的部分内容，紧邻显示失败原因 |
| 全局条 | 视口底部常驻条 | 5xx、网络中断、流中断、未分类异常 | 常驻直到用户关闭；严重失败带「重试」 |
| 轻提示 | 底部 8 秒自动收起 | 其余 4xx（401/402/404 除外） | 不打断阅读，但出现过 |

## 3. 代码落点

| 环节 | 文件 | 行为 |
| --- | --- | --- |
| 流式对话终态 | `src/frontend/src/services/agentApi.js` | 未收到 `done` 即抛 `StreamInterruptedError`；解析与回调分发分离，回调抛错不再被 `catch {}` 吞掉 |
| 对话页失败 | `src/frontend/src/pages/AgentPage.js` | `streamError` / `!streamDone` 双重兜底；中断时保留半截回答并在气泡内说明 |
| 全局兜底 | `src/frontend/src/main.js` | `failureNotice()`：5xx/网络/中断常驻并可重试，其它 4xx 轻提示；同一消息 6 秒去重；404 记日志不弹条（资源不存在由页面决定展示） |
| 研究任务终态 | `src/frontend/src/pages/ResearchWorkspace.js` | `notifyTaskTerminal()`：`failed`/`cancelled` 用 toast + 全局条同时播报，原因取自 `unresolved_items`/`warnings`/`snapshot_summary`，同任务同状态只播一次 |
| 配额退还 | `src/backend/routers/agent.py` | `finally` + `completed` 标志：用户中断、网关超时、进程回收都退还本次免费额度，不在取消态里 `await` |
| 服务端错误文案 | `src/backend/core/redaction.py` | 统一 `internal_error_message()`，不把内部堆栈抛给前端 |

## 4. 实测证据（`tmp/ops/`）

| 场景 | 脚本 | 结果 |
| --- | --- | --- |
| 接口 500 | `fail3.mjs` | 全局条出现，文案为服务端原因，`--severe` + 「重试」 |
| SSE 只发 token 不发终态 | `fail4.mjs` | `StreamInterruptedError`，已收内容保留（`got=半截回答`） |
| SSE 正常 `done` | `fail4.mjs` | 正常完成，不误报 |
| SSE `error` 事件 | `fail4.mjs` | 抛出中断错误，`onError` 收到原因 |
| 正常浏览 9 个页面 | `noise.mjs` | 失败提示 0 条（404 探测已静音） |

## 5. 复审要求

新增任何「后台任务 / 轮询 / 长连接」功能时，必须回答三问：

1. 失败时状态机会不会停在中间态？（会 → 加超时）
2. 失败原因有没有进入用户可见的位置？（没有 → 加）
3. 有没有 `catch {}` 把异常吞掉？（有 → 改成记录 + 上报）

`grep -rn "catch {}" src/frontend/src` 目前只剩 `localStorage` 读写与监听器清理，这两类失败不影响任务结果，允许静默。
