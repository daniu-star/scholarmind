# 06 服务端评审 · 第 4 届产品评审会

## 我独立观察到的三条

1. 素材收集师只活在提示词层。`VALID_AGENTS` 收录了 `asset_collector`（prompt_builder.py:124），后端零个素材端点，检索由浏览器直连第三方（AssetGallery.js:65-66）。
2. 指标只注册不采集。core/metrics.py:28-113 定义 14 个指标，:125-160 定义 6 个 `record_*`，除 app.py:306 取静态值外全仓无一处调用。
3. 流式端点绕过限流成本表。redis_rate_limit.py:41 只把 `/api/v1/agent/chat` 记为 cost=10，`/api/v1/agent/stream` 落到默认 cost=1，限额相差十倍。

## 问题清单

| 级别 | 现象 | 证据 | 影响 | 建议动作 | 验收方式 |
|---|---|---|---|---|---|
| P0 | 素材能力无服务端契约，检索直连第三方 | prompt_builder.py:124；routers/ 无 asset 路由；AssetGallery.js:65-66、:69 超时 9000ms | 检索不可达时无缓存、无配额、无审计，模型只能凭提示词编造来源 | 增三端点，前端改同源调用 | 断网时端点返回 200 且 `degraded=true`，前端不出现 Failed to fetch |
| P0 | 指标注册后零调用点 | metrics.py:28-113、:125-180；app.py:306 仅取静态值 | /metrics 恒为静态值，故障无曲线无告警 | 在日志中间件与 llm_client 埋点 | 100 次 chat 后 requests_total 计数大于 0 |
| P0 | 流式端点未纳限流成本与 fail-closed | redis_rate_limit.py:41、:57；:232-237 默认 cost=1 | 限额为 chat 的十倍，Redis 断开时仍放行，构成配额绕过 | 与 chat 同权重并入两表 | 单用户 1 分钟第 7 次 /agent/stream 得 429 |
| P1 | LLM 失败一律降级 mock，故障被记成成功 | agent_service.py:281-287、:417-423 | 欠费与断网在监控上不可见，排障只能翻日志 | 降级同时计数并写 status=degraded | 断网触发一次 chat，执行日志为 degraded |
| P1 | 素材域无能力开关 | capabilities.py:25-34 无 assets.* 项 | 前端无法按真实能力禁用素材面板 | 增 assets.remote | /capabilities 返回该项且状态随探针变化 |
| P1 | 熔断阈值全局一套，5 次失败全站静默 60s | circuit_breaker.py:194-198；llm_client.py:197、:230 | 单点故障连坐全部会话 | 按端点分桶或抬高流式阈值 | 一会话连续失败后，另一会话仍可请求 |
| P1 | paper-pipeline 五端点仍注册并占限流成本位 | app.py:313；paper_pipeline.py:34、:94、:128、:158、:176；redis_rate_limit.py:43 | 下线模块持续扩大攻击面与维护面 | 加 Deprecation 头，下版摘除路由 | 响应含 `Deprecation: true`，前端零调用 |
| P2 | 404 语义已正确，429 与 503 走独立 JSONResponse | exceptions.py:67-75；agent.py:72-73；error_handler.py:82-96；redis_rate_limit.py:373-395 | 错误体两种形状，前端需二次分支 | 429 与 503 复用 error_response | 429 响应体含 `error.code=RATE_LIMITED` |
| P2 | 采纳素材不落库，许可核验不可审计 | AgentPage.js:415-428 仅拼接 markdown | 版权约束停在提示词，无留痕 | 采纳时回写记录 | 采纳后存在 adoption 行且带 license 字段 |

## 素材收集师的服务端契约

原则：只用现有 FastAPI 与 utils/cache.py，不引入新依赖，把「检索不可达」当作常态而非异常。

### 1. GET /api/v1/assets/search

- 请求：`q` 必填、`license`（cc0|pdm|cc_by|any）、`kind`（image|video|chart）、`limit`≤20、`cursor`
- 响应：`items[{id,title,kind,license,license_url,creator,credit,thumb_url,full_url,source,fetched_at}]`、`next_cursor`、`degraded`、`providers_status`
- 权限：`get_current_user`，不计聊天配额
- 缓存：key 取归一化后的 `q|license|kind`，TTL 3600，复用 CacheManager
- 限流：PATH_COST_WEIGHTS 增 `"/api/v1/assets/search": 3`，即 20 次每分钟，并并入 FAIL_CLOSED_PATHS
- 降级：上游 3 秒超时即返回上次缓存并置 `degraded=true`；无缓存返回空 `items` 与 200，不返回 5xx

### 2. GET /api/v1/assets/providers

- 响应：`providers[{name,status,latency_ms,license_filter}]`、`generated_at`
- 权限：登录即可读
- 缓存：TTL 60，探针失败结果同样缓存，避免抖动
- 限流：cost=1
- 降级：探针超时给 `status=unavailable`，前端据此置灰检索入口

### 3. POST /api/v1/assets/{asset_id}/adopt

- 请求：`project_id` 可空、`section`、`caption`、`credit`
- 响应：`adoption_id`、`license_warning`
- 权限：`get_current_user` 加项目归属校验，跨用户返回 404
- 缓存：不缓存
- 限流：cost=1
- 降级：`project_id` 为空时只写用户库，仍记录许可

### 与前端素材面板对接

AssetGallery.js:95-133 的两处直连 fetch 改为同源 `GET /api/v1/assets/search`，保留 `Promise.allSettled`（:309）的失败容忍；面板首开先调 providers，`status=unavailable` 时置灰检索入口并复用上次结果；采纳动作由拼接 markdown 改为调 adopt，成功后仍回填对话输入框。前端不新增依赖，`degraded=true` 时展示缓存结果并标注获取时间。
