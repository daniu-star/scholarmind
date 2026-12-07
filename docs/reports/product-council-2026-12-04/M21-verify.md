# M21 — 把 LLM 底座切到 360 智脑（DeepSeek 官方额度耗尽时可用）

**时间**：2026-12-07
**触发**：官方 DeepSeek 账户返回 `402 Insufficient Balance`，产品侧所有对话都降级成离线引导。用户要求先借用 360 智脑（`https://api.360.cn/v1`）的额度。

---

## 1. 结论

| 项 | 结果 | 证据 |
|---|---|---|
| 360 网关可用 | ✅ | `GET /v1/models` → 200，472 个模型；`deepseek/deepseek-v4.1-flash`、`deepseek/deepseek-v4-pro` 均在列 |
| 后端改走 360 | ✅ | `settings.DEEPSEEK_BASE_URL=https://api.360.cn/v1`、模型 `deepseek/deepseek-v4.1-flash` |
| `/api/v1/health` | ✅ | `llm_reachable: true`、`llm_failure_reason: null`（切换前为 `余额不足（HTTP 402）`） |
| 非流式对话 | ✅ | `POST /api/v1/agent/chat` → 200，1.6s 返回中文正文 |
| 流式对话 | ✅ | `POST /api/v1/agent/stream` → 157 个 SSE 事件 / 478 字 / 4.0s |
| 前端真机 | ✅ | Playwright 发一句话，气泡出现完整中文回答，`bad api: []`、`console errors: []` |

---

## 2. 三个必须一起解决的兼容问题

### 2.1 思维链会吃掉全部 token
360 网关的 deepseek 系列默认开思考链：短 `max_tokens` 下 `message.content` 为空、全文落在 `reasoning_content`、`finish_reason=length`。
本项目 `llm_client.stream_chat` 只读 `delta.content`，且把 `finish_reason == "length"` 判成截断异常 —— 表现出来就是「一直不吐字，然后报输出被截断」。

**做法**：`LLM_DISABLE_THINKING` 开关 + `LLMClient._thinking_extra_body()`，在 `chat` / `stream_chat` / `chat_messages` / `chat_vision` 四处统一注入：
```json
{"extra_body": {"thinking": {"type": "disabled"}}}
```
选 `zhinao` 时自动置 True；调用方显式传 `thinking` 时以调用方为准（`src/backend/research/runtime.py` 的既有写法不受影响）。
`extra_body={"thinking":{"type":"disabled"}}` 实测：`finish_reason: stop`、content 正常、completion_tokens 从 100+ 降到 22。

### 2.2 模型名必须带网关前缀
360 的模型 ID 形如 `deepseek/deepseek-v4.1-flash`；项目默认 `deepseek-v4-flash` 不带前缀，直接改 base_url 会 400。
**做法**：`ZHINAO_MODEL*` 提供带前缀的 ID，切换时覆盖 `DEEPSEEK_MODEL*`。

### 2.3 限流中间件让聊天直接 503
`/api/v1/agent/chat` 在 `FAIL_CLOSED_PATHS` 里；本机 Redis 是 5.x，`redis-py 8` 建连时发 `HELLO` 得到 `unknown command 'HELLO'` → 客户端判不可用 → fail-closed 返回 `503 RATE_LIMIT_UNAVAILABLE`。
**做法**：`src/backend/utils/redis_client.py` 新增 `create_redis_client()`：ping 失败且异常含 `unknown command 'hello'` 时，回退 `protocol=2`（不发 HELLO）再连一次。限流中间件与 `get_redis()` 都改走该工厂。
这是本地老 Redis 的通用兼容修复，现代 Redis 仍走默认协议。

---

## 3. 改动清单

| 文件 | 改动 |
|---|---|
| `src/backend/config.py` | 新增 `LLM_PROVIDER` / `ZHINAO_API_KEY` / `ZHINAO_BASE_URL` / `ZHINAO_MODEL{, _FLASH, _PRO}` / `LLM_DISABLE_THINKING`；`model_post_init` 在 provider=zhinao 时把上述值覆盖到 `DEEPSEEK_*` |
| `src/backend/utils/llm_client.py` | 新增 `_thinking_extra_body()`，四处 create 调用统一注入 |
| `src/backend/app.py` | `/api/v1/health` 增加 `llm_provider`、`llm_base_url`、`llm_model_flash` |
| `src/backend/utils/redis_client.py` | 新增 `create_redis_client()` 旧版 Redis 协议回退 |
| `src/backend/middleware/redis_rate_limit.py` | 改走 `create_redis_client()` |
| `src/frontend/vite.config.js` | dev/preview 代理支持 `VITE_API_TARGET`（默认仍 8020） |
| `.env.example` | 补 `LLM_PROVIDER` / `ZHINAO_*` 说明 |

`.env`（不提交）：`LLM_PROVIDER=zhinao`、`ZHINAO_API_KEY=fk…`、`ZHINAO_BASE_URL=https://api.360.cn/v1`。

---

## 4. 复现命令

```bash
# 1) 后端（新进程才会重新读 .env）
python -m uvicorn src.backend.app:create_app --factory --host 127.0.0.1 --port 8021

# 2) 静态站 + API 反代（指向上面的后端）
SM_BACKEND=http://127.0.0.1:8021 python tmp/s0/serve.py 5174 8021

# 3) 健康检查应看到 llm_reachable=true, llm_provider=zhinao
curl -s http://127.0.0.1:5174/api/v1/health

# 4) 前端真机
BASE=http://127.0.0.1:5174 node tmp/final/ui-360.mjs
```

测试：`pytest src/backend/tests/test_utils src/backend/tests/test_middleware/test_rate_limit.py src/backend/tests/test_routers/test_agent_model_policy.py` → **64 passed**。

---

## 5. 生产上线（已由我完成）

| 步骤 | 命令 / 结果 |
| --- | --- |
| 环境变量（Production / Preview / Development 三套） | `LLM_PROVIDER=zhinao`、`ZHINAO_API_KEY=<53 字符>`、`ZHINAO_BASE_URL=https://api.360.cn/v1`（`vercel env add ... --project scholarmind`） |
| 生产部署 | `vercel deploy --prod --project scholarmind`，36s Ready |
| 线上健康 | `llm_provider: "zhinao"`、`llm_base_url: "https://api.360.cn/v1"`、`llm_model_flash: "deepseek/deepseek-v4.1-flash"` |
| 线上对话（真用户 token） | `POST /api/v1/agent/chat` → 200、4.8s、中文正文 |
| 线上流式 | `POST /api/v1/agent/stream` → 逐 token SSE |
| 线上真机 | 对话页模式按钮默认 `Fast 快速响应`，回复 306 字、0 个 4xx、0 控制台错误 |
| 12 页扫站 | 全部 `has404: false`（`#asset-collector` 不再 404） |

> 说明：托管环境里 `llm_reachable` 由 fire-and-forget 探测写入，而该任务会随函数调用结束被回收，所以线上会显示 `null`（未探测）。这是刻意的诚实值 —— 真实连通性以对话请求为准，`null` 不等于不可用。

## 5.1 撤除 360（用户要求「后续要删掉」，这是运行手册）

**分两步，代码与配置解耦，互不依赖：**

```bash
# 第一步：代码层删干净（改 3 个文件，幂等，可先跑 --check 看残留）
python scripts/remove-llm-gateway.py --check
python scripts/remove-llm-gateway.py

# 第二步：Vercel 环境变量删掉（三个环境都要删）
vercel env rm LLM_PROVIDER production --project scholarmind --yes
vercel env rm ZHINAO_API_KEY production --project scholarmind --yes
vercel env rm ZHINAO_BASE_URL production --project scholarmind --yes
# preview / development 同理各跑一遍
```

**只做第二步也能立即回官方**：`config.py` 的覆盖逻辑带 `and self.ZHINAO_API_KEY` 守卫 —— 密钥为空时不切换，`DEEPSEEK_BASE_URL` 保持官方、模型名回到无前缀。已实测：provider=zhinao + 空 key → base `https://api.deepseek.com`、model `deepseek-v4-flash`。

`scripts/remove-llm-gateway.py` 会保留 `LLM_DISABLE_THINKING`（通用开关，官方底座下默认不发送该字段），删除后跑一遍 `pytest src/backend/tests -q` 与 `curl /api/v1/health` 确认 `llm_provider` 字段消失即可。

## 6. 已知限制

- 360 是**临时替身**，不计入交付口径；正式额度恢复后按 §5.1 撤除。
- `scripts/remove-llm-gateway.py` 的残留检查只看这三个文件；`tmp/` 下的临时脚本不参与交付。

- 360 网关的 `deepseek-v4-pro` 与 flash 定价/限速不同，Pro 模式仍受套餐策略（免费用户不可用）约束，行为未变。
- 本地 8020 端口上的旧后端进程属于其它会话，无法结束；已改用 8021 + 5174 代理，功能等价。
---

## 7. 合入主干并上线（2026-12-07 15:0x）

### 7.1 合并前的事实核对

合并前先核对了 `origin/main` 到底改了什么，结论与预期不同：

| 检查 | 结果 |
| --- | --- |
| `git merge-base HEAD origin/main` | `0b3afb6` |
| `git rev-parse 0b3afb6^{tree}` / `origin/main^{tree}` | `bcc246a7…` / `bcc246a7…` —— **同树** |
| `git diff 0b3afb6 origin/main --stat` | 空 |

主干那 6 个提交（`0b52cc5`、`2227455`、`9a90713`、`7d02534`、`1a61064`、`270b7d0`）全是 `Merge branch 'feat/research-r0-r2'`，内容与合并基一致，即**主干侧没有带来任何文件内容变化**。因此不存在真实冲突，此前「20 多个文件会冲突」的判断作废。

### 7.2 合并与推送

```bash
git tag -f pre-merge-20261207 4136e58            # 回退锚点
git checkout -b merge/main-20261207
git merge origin/main --no-ff -m "merge: bring main up to date (main's side carried no content change)"
git push origin HEAD:main                        # 0b52cc5..ac96d67，普通快进式推送，未 force
```

合并提交 `ac96d67`，父提交 `4136e58` + `0b52cc5`。合并前后树对象均为 `735ff710…`，**文件内容零变化**，只有拓扑变化。

### 7.3 部署

推送后 Vercel 的 git 集成自动构建（`daniu-star`，33s，Ready），线上入口 bundle 从本地直传的 `index-DWbpUX4Z.js` 换成 **`index-BMT0Sh33.js`**，`AgentPage` chunk 为 `AgentPage-BMmv-FmS.js`。这意味着线上跑的是**从 git 构建的产物**，不再依赖我本地上传。

### 7.4 线上验收

| 项目 | 结果 |
| --- | --- |
| `/api/v1/health` | `status ok` · `llm_provider zhinao` · `llm_base_url https://api.360.cn/v1` · `llm_model_flash deepseek/deepseek-v4.1-flash` · `environment production` |
| `POST /api/v1/agent/chat` | 200，`reply` 为完整中文回答（`你好` 返回 5 段引导 + 6 个选项） |
| 登录后导航 | 登录 → `线上验 · 20 次 Pro`；刷新后仍 `线上验 · 20 次 Pro` |
| 登出 | 导航回 `登录 注册`，`sm_token` / `sm_user` 均为 `null`；刷新后仍登出 |
| 对话页模式按钮 | 默认 `Fast 快速响应` |
| 12 页扫站 | 全部 `has404:false`；唯一 4xx 是 `computational → 404 GET /api/v1/code-execution/packages`（设计如此） |
| 控制台 / 网络错误 | `bad: []`、`errs: []` |

### 7.5 回退点

| 层级 | 回退点 | 命令 |
| --- | --- | --- |
| 代码 | `pre-merge-20261207`（= `4136e58`） | `git reset --hard pre-merge-20261207 && git push origin HEAD:main` |
| 代码 | `0b52cc5`（合并前的 origin/main） | 同上改哈希 |
| 线上 | `scholarmind-l7sd97qob`（本地直传版） | `vercel promote https://scholarmind-l7sd97qob-daniu-stars-projects.vercel.app --project scholarmind` |
| 配置 | 删 `LLM_PROVIDER` 环境变量 | `vercel env rm LLM_PROVIDER production --project scholarmind` |

**注意**：`git reset` 推回 main 需要 force push（非快进）。若只想撤销内容而不改历史，用 `git revert -m 1 ac96d67`。
