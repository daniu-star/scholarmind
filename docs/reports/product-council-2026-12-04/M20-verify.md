# M20 验收：对话「发消息失败」链路（404 / 403 / 402）

触发：用户报「现在发消息都是 404，请你快速处理」。
本文件只记录能复现的证据与已改的代码，不做推测性结论；每条结论后面都跟着复现命令。

## 一、结论先行

| 现象 | 真实原因 | 状态 |
|---|---|---|
| 页面上「请求失败 (404)」 | 本地用静态服务器打开 `dist/`，没有把 `/api` 反代到后端，请求落到文件查找 | 已修（`tmp/s0/serve.py`） |
| 页面上「请求失败 (403)」 | 对话页默认选中 **Pro** 档，免费账号被后端 `resolve_model` 拒绝 | 已修（`AgentPage.js`） |
| 气泡只有「请求失败 (403)」四个字 | 前端只读 `detail`，后端原因放在 `error.message` | 已修（`agentApi.js`） |
| Pro 被拒时显示英文内部日志 | `model_policy.py` 把 `user 15 plan=free cannot…` 直接抛给前端 | 已修（改中文，需重启后端） |
| 真发出一条消息仍无回复 | DeepSeek 账户余额不足（HTTP 402），后端已降级为离线引导 | 需充值，非代码问题 |
| 生产站缺「素材收集师」等页面 | 生产部署的是 `origin/main`（落后本分支 **11 个提交**） | 需把分支合到 main 并部署 |

## 二、证据

### 2.1 生产后端路由齐全，不是 404 源

```
GET  /api/v1/health                      → 200 {"status":"ok","llm_reachable":false,
                                                "llm_failure_reason":"余额不足（HTTP 402）…"}
GET  /api/v1/readyz                      → 200 (database.connected=true)
POST /api/v1/agent/chat   (假 token)     → 401 AUTHENTICATION_FAILED   ← 路由存在
POST /api/v1/agent/stream (假 token)     → 401 AUTHENTICATION_FAILED
```

### 2.2 本地 404 的根因

`tmp/s0/serve.py` 之前只有 `SimpleHTTPRequestHandler`，`POST /api/v1/agent/chat`
走不到任何处理函数，只能去磁盘找 `/api/v1/agent/chat` 这个文件 → 404。
`GET /` 却是 200，所以表现为「页面能打开，一发消息就 404」。

### 2.3 403 的根因（本地与生产同源）

- `src/frontend/src/pages/AgentPage.js`：`let isProMode = true;`（按钮初值 `Pro 深度推理`），发送时 `mode: isProMode ? 'pro' : 'flash'`。
- `src/backend/services/model_policy.py`：`mode == "pro"` 且 `is_pro_plan` 为假 → `ModelPolicyError`；
  `src/backend/routers/agent.py:78`、`:142` 捕获后返回 `HTTP_403_FORBIDDEN`。
- 线上旧包（`AgentPage-BBf8F1eT.js`）里同样是 `mode: Ne ? "pro" : "flash"`，`Ne` 初值 `true` → 免费用户在生产上也是 403。

### 2.4 402 的事实

带真 token 调 `POST /api/v1/agent/chat`（本地与生产各一次）都返回：

```
⚠️ DeepSeek API 余额不足（HTTP 402）…已降级为离线引导模式
```

`mode` 缺省会走 `settings.DEEPSEEK_MODEL`，与 Fast/Pro 无关 → 充值前无论怎么切都不会有真回复。

### 2.5 生产是旧构建

| 项目 | 生产 | 本分支 |
|---|---|---|
| 部署分支 | `origin/main` = `0b52cc5` | HEAD 领先 11 个提交 |
| `#asset-collector` | `not-found-page`，`has404: true` | 正常渲染 `page-agent` |
| 对话默认档 | Pro（403） | Fast |

## 三、改了什么

1. `tmp/s0/serve.py`：静态服务 + `/api`、`/ws` 反向代理（`SM_BACKEND` 可覆盖），
   `ThreadingMixIn` + `request_queue_size=256`，SSE 用 chunked 透传，后端不可达回 502 并提示启动命令。
2. `src/frontend/vite.config.js`：`server.proxy` 目标 `8000 → 8020`；新增 `preview.proxy`（`npm run preview` 之前同样全 404）。
3. `package.json`：`build:frontend:dev` 里写死的 `--api-base=http://localhost:8000` 改为 `127.0.0.1:8020`。
4. `src/frontend/src/pages/AgentPage.js`：`isProMode` 初值改 `false`，按钮初值 `Fast 快速响应`，并注明「默认必须是 Fast」。
5. `src/frontend/src/services/agentApi.js`：`streamChat` 失败分支改走 `normalizeErrorEnvelope`，
   优先用 `details.advice`，不再只读 `detail` 丢掉后端原因。
6. `src/backend/services/model_policy.py`：Pro 拒绝文案改中文
   「Pro 深度推理需要升级套餐，当前套餐仅支持 Fast 快速响应。在输入框上方切回 Fast 即可继续对话。」

## 四、复现与验收（均已跑过）

```bash
# 1) 本地：代理生效，chat 不再是 404
python tmp/s0/serve.py 5174 8020
curl -s -o /dev/null -w "%{http_code}\n" -X POST http://127.0.0.1:5174/api/v1/agent/chat \
     -H "Authorization: Bearer <假 token>" -H "Content-Type: application/json" -d '{}'
# → 401（之前 404）

# 2) 12 页扫站（本地 5174）：全部 has404=false，唯一 4xx 是
#    computational 页的 GET /api/v1/code-execution/packages → 404
#    （这是设计如此：CODE_EXECUTION_ENABLED 默认 false 时不注册路由，
#      前端 CAP_OFF_STATUS 含 404，会禁用运行按钮并给出说明，属预期行为）

# 3) 生产 12 页扫站：11 页通过；#asset-collector → not-found-page（旧构建）

# 4) 对话页实测（本地 5175 → 8021 新后端）
#    默认标签 Fast 快速响应；点一次变 Pro 深度推理；Pro 发送 → 中文拒绝文案
```

构建与其它闸门：

```
npm run build:frontend → dist/assets/index-CE6dvtZQ.js（AgentPage-A7D6TPU2.js 内 isProMode=false）
npm run test:smoke     → 9 页 + 3 个 390px 视口全过
```

## 五、用户侧需要做的三件事

1. **重启本地后端**，让中文文案与本次后端改动生效（旧进程 PID 9524 无法被当前会话结束，权限不足）；
   重启命令：`python -m uvicorn src.backend.app:create_app --factory --port 8020`。
2. **给 DeepSeek 账户充值**（`platform.deepseek.com`）——在此之前任何模型档位都只有离线引导。
3. **让生产更新**：把本分支（`dsh-a5d80993-ef55`，领先 `origin/main` 11 个提交）合入 `main` 并推送，
   否则生产继续停留在没有素材收集师、默认 Pro 的旧包。

## 六、已知遗留

- `GET /api/v1/code-execution/packages` 的 404 是「未启用即不挂载路由」的设计（P0 有意为之），
  代价是计算页首屏会在网络面板留一条红色 404。若要消掉，可改为「始终挂载 + 未启用时 501」，
  但那会推倒 `test_routers/test_code_execution.py` 里「默认关闭返回 404」的既有契约，交付前不动。
- 生产 4 个端点 404（`/user/profile`、`/writing/projects`、`/knowledge`、`/notifications`）在本次 12 页扫站中
  没有任何页面调用到，先不动。
