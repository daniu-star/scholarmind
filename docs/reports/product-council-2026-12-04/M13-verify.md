# M13 验收：请求层统一 + 导航令牌（P1-17 / P1-18）

> 目标：让「token 到期」与「切页」这两件事不再各自出错。
> 结果：`download()` 与 `request()` 走同一条 401 重试路径；每次换页自增 `navToken`，旧页面的异步回调能判断自己已过期。顺带修掉一个「刷新页面就当未登录」的存储缺陷（P1-32）。

## 一、改了什么

| 文件 | 改动 |
|---|---|
| `src/frontend/src/services/api.js` | 新增 `AUTH_EXPIRED_MESSAGE` / `_clearAuthState()` / `_fetchWithAuthRetry(url, init, path)`；`request()` 与 `download()` 都改调它；删除 `request()` 内联的刷新重试块 |
| `src/frontend/src/app/store.js` | 初始状态新增 `navToken: 0`（不持久化） |
| `src/frontend/src/app/router.js` | `renderCurrent` 自增 `state.navToken` 并作为 `props.navToken` 传给页面工厂；`_cleanup` 返回值若是 Promise，挂 `catch` 兜底 |
| `src/frontend/src/utils/navGuard.js`（新增） | `captureNavToken(props)` / `isStale(token)` |
| `src/frontend/src/pages/ResearchWorkspace.js` | `loadProjects()` 开头取令牌，`await` 后与 `finally` 各判一次 `isStale` |
| `src/frontend/src/utils/storage.js` | `get()` 对 `JSON.parse` 失败的值回退原始字符串（修 P1-32） |

## 二、为什么这么改

1. **统一而不是各修各的**：`download()` 原本是第四套 fetch 管线（自己拼头、自己抛错、自己广播），token 到期时「页面能刷新、导出却失败」，用户看到的是「同一个按钮有时好有时坏」。
2. **令牌放在 router 而不是各页**：页面的 `_cleanup` 只能清定时器，管不到已经在飞的 Promise；`navToken` 是唯一能覆盖「请求已发出、页面已离开」的机制。
3. **`_cleanup` 允许返回 Promise**：页面卸载时可能有待 flush 的写操作（如保存草稿），同步切断会丢数据；但 Promise 的拒绝绝不能变成未捕获异常，所以统一 `catch`。

## 三、验证

| 场景 | 做法 | 结果 |
|---|---|---|
| 导出遇到过期 token | Playwright 拦截 `/api/v1/research/projects/p1/export`：首包 401，刷新接口返回新 token | `401 → refresh 1 次 → 200`；`filename=report.docx`、`bytes=15`；`sm_token` 由 `old-token` 换为 `new-token`、`sm_refresh_token` 同步更新 |
| 刷新失败 | 同上但刷新返回非 200 | 走终态 401：清 `sm_token`/`sm_refresh_token`/`sm_user`，只广播一次「登录已过期，请重新登录」 |
| 切页令牌 | `#research` 后 `navigateTo('homepage')` | `navToken 2 → 3`、`currentPage=homepage` |
| 裸 token 刷新 | `localStorage.sm_token = 'rawabc'`（模拟登录流程写入），重载页面 | 修前 `isAuth=false, token=null`；修后 `isAuth=true, token=rawabc` |

构建：`npm run build:frontend` → `dist/assets/index-CFQIlvzG.js`。
路由：`node tmp/s0/routes.mjs` → 23 条全 `OK`、无 404 标题、`external-reviewer` 入口点开后 title 正确、`failures: none`。

## 四、顺带修掉的真实 bug（P1-32）

`AuthPage.js:281` 与 `api.js:102` 用 `localStorage.setItem('sm_token', 裸字符串)` 存 token，而 `store.js:81` 的 `watch('auth')` 走 `storage.set`（`JSON.stringify`），读的时候 `storage.get` 走 `JSON.parse`。
两边写法不一致的直接后果是：**刷新页面后 `state.auth.isAuthenticated` 变 false**，界面把用户当游客（`AgentPage` 门禁、`ResearchWorkspace` 未登录态都会命中），但 `api.js` 实际仍在发有效的 Bearer 头 —— 一个「看着没登录、其实能读数据」的错位状态。
修法没有去统一写入方（会牵动 3 处登录流），而是让读取端容忍两种格式：`JSON.parse` 失败即返回原字符串。这比「全部改成 raw」风险小，也不破坏已存在的 JSON 写入路径。

## 五、未做

- P1-16 首屏 CSS 分包：`components.css` 120KB 仍是单 `<link>`，要拆需要先做样式边界，成本约 1.5 人日。
- P1-19 四态全覆盖：目前只有研究工作区有完整的 loading/unauthorized/error/degraded，Agent 页与写作页仍缺。
- P1-23 引导降级（6 屏 → 1 屏）、P1-24 文案清理（64 处全角括号补充）。
- P2 批次（P2-01…P2-22）尚未开始。
