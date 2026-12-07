# 服务端审查：素材收集师链路与素材检索契约

素材收集师在服务端根本不存在：唯一注册表 `VALID_AGENTS` 只有 8 个 id，路由层在进入业务前就 400 拒绝；素材检索整条逻辑跑在浏览器里直连 Openverse，服务端无素材路由、无许可落库、无超时与限流契约。两处都是契约缺口，非配置疏漏。

证据基线为 HEAD `ff86dce`。工作树中 `prompt_builder.py`、`agent_service.py`、`AssetGallery.js` 已被同批改动（新增 `asset_collector.j2`），下列行号以 HEAD 为准。

## 问题清单

| 级别 | 现象 | 证据 | 影响 | 建议动作 | 验收方式 |
|---|---|---|---|---|---|
| P0 | 素材收集师未注册，路由层直接拒绝 | `src/backend/routers/agent.py:136-137` | 入口全链路不可用 | `VALID_AGENTS` 增补 `asset_collector` | 9 个 id 各发一次 chat 与 stream，均不回 `AGENT_NOT_FOUND` |
| P0 | 拒绝呈裸文案「无效的Agent类型」 | `src/backend/core/exceptions.py:71`、`:73` → `src/frontend/src/pages/AgentPage.js:930-960` | 用户看到内部 id | 注册后回归该文案路径 | 接口断言加页面截图双重确认 |
| P1 | 未注册时 LLM 配置静默回落研究员 | `src/backend/services/agent/prompt_builder.py:42` | 长表格被截断 | 补 0.4/2048 | 断言 `AGENT_LLM_CONFIG["asset_collector"]` |
| P1 | 阶段名与问候语同样缺失 | `prompt_builder.py:46-55`、`:112` | 界面文案错标研究员 | 同补两表 | 接口返回 stage 与 greeting 正确 |
| P1 | 模板缺失时降级到 custom 文案 | `prompt_builder.py:240-251`、`:253-266` | 提示词无许可约束 | 随 j2 模板入库 | 构建结果含「许可」「署名」 |
| P1 | `/agents` 硬编码 5 个，与 chat 的 8 个不一致 | `src/backend/services/agent_service.py:993-1027` | 前端无法从接口发现能力 | 改由注册表派生 | 返回集合恒等于 `VALID_AGENTS` |
| P1 | 未知 agent 返 400 而非 404 | `src/backend/core/exceptions.py:73` | 语义错，监控误判 | 改 404 | 断言 404 且 `code=AGENT_NOT_FOUND` |
| P0 | 无任何素材检索路由 | `src/frontend/src/components/research/AssetGallery.js:50`；`routers/` 下无 assets | 无审计与限流 | 新增 `GET /api/v1/assets/search` | 路由存在且返回统一信封 |
| P1 | 超时、限流、乱码全被吞成种子数据 | `AssetGallery.js:188-202`、`:122-129` | 失败不可观测，假成功 | 后端区分 503/429/422 | 三类故障注入各自可断言 |
| P0 | 许可与出处只存前端字符串 | `AssetGallery.js:61-72`、`:159-168` | 署名无法举证 | 新表落三列 | 采纳后数据库可查原值 |
| P1 | `research_artifacts` 无二进制列 | `src/backend/research/models.py:320-338` | 图像只能留外链 | 新增素材表 | 迁移后表与列存在 |
| P2 | 测试未钉住注册表成员 | `src/backend/tests/test_routers/test_agent.py:12-38` | CI 发现不了 | 加成员集断言 | 删任一 id 即变红 |

## 调用链断点

```
src/frontend/src/pages/HomePage.js:120           navigateTo('asset-collector')
  → src/frontend/src/pages/ReadinessPage.js:90   第二入口
  → src/frontend/src/app/router.js:88            props.agentId
  → src/frontend/src/pages/AgentPage.js:243      AgentPage({agentId})
  → src/frontend/src/pages/AgentPage.js:850      agentApi.streamChat({agent_id})
  → src/frontend/src/services/agentApi.js:12     POST /api/v1/agent/stream
  → src/backend/routers/agent.py:136             agent_id not in VALID_AGENTS
  → src/backend/routers/agent.py:137             raise AgentNotFoundError   ← 断点
  → src/backend/core/exceptions.py:73            status_code=400
```

注册表：`src/backend/services/agent/prompt_builder.py:116`，8 个 id，无 `asset_collector`。路由层拦下后，`src/backend/services/agent_service.py:206-213`（chat 返回「未知的Agent类型」）与 `:350-354`（stream 产 error 事件）成为死代码。

最小改动：`VALID_AGENTS` 加一项，补 `asset_collector.j2`，同补 `AGENT_LLM_CONFIG`、`_AGENT_STAGE_NAMES`、问候语、fallback 四处；`/agents` 由注册表派生。提示词写死五条：每条素材给来源名称与直链；给许可代码（CC0/公有领域/CC BY/CC BY-SA/明确授权）而非中文别名；给获取日期；不确定标「许可待核」；禁止伪造 DOI、档案编号与作者。另需划界：不跑模型（交计算社会科学）、不写综述、不润色。

## 接口契约

| 场景 | 状态码 | 信封 |
|---|---|---|
| 检索成功 | 200 | `{"items":[{title,license,license_url,author,source_url,provider,width,height,retrieved_at}],"count","sources","sources_tried","note"}` |
| 全部源超时 | 503 | `code=ASSET_SOURCE_UNAVAILABLE`、`retryable=true` |
| 单源超时 | 200 | `note` 标降级，`sources_tried` 列出失败源 |
| 限流 | 429 | `code=ASSET_SOURCE_RATE_LIMITED`、`details.retry_after` |
| 乱码或空结果 | 200 | `items` 可空，`note=NO_RESULTS`，不回种子数据 |
| 参数非法 | 422 | `code=SEARCH_QUERY_REQUIRED` |
| 采纳落库 | 201 | 返回 `asset_id` 与三列原值 |

既有信封是 `{"success":false,"error":{"code","message","details","request_id"}}`（`src/backend/core/exceptions.py:11-38`，`request_id` 由 `src/backend/middleware/error_handler.py:82-95` 注入），缺 `retryable`；`src/backend/research/errors.py:1-11` 已有该字段的现成范式，素材路由照抄；前端 `src/frontend/src/services/errorEnvelope.js` 不读 `retryable`，需同步。

许可三项的位置：`src/backend/research/models.py:143-165` 的 `research_source_records` 已有 `authors`（`:150`）、`url`（`:153`）、`license`（`:161`），语义是文献元数据，可容素材但缺尺寸与二进制；`research_artifacts`（`:320-338`）只有 `mime`（`:328`）、`body` 文本（`:330`），图文无处落。新增 `research_assets` 表：`license`、`license_url`、`author`、`source_url`、`provider`、`width`、`height`、`retrieved_at`、`storage_key`，迁移按 `src/backend/db/migrations/versions/m9_writing_draft.py` 之后顺延 `m10`，上传走对象存储，库里只存 key。

## 超时预算

平台函数上限 300 s（`vercel.json:13`），冷启动 2–5 s、Neon 首连约 1 s（`docs/reports/DEPLOYMENT_STATUS.md:448`）。素材检索必须让位给推理：单源连接 2 s、单源总超时 6 s（早于 `src/backend/services/arxiv_service.py:29` 的 15 s），并发 3 源，端到端预算 12 s，硬上限 25 s，零重试。逐源失败即降级返 200 并在 `note` 说明，禁止聚合成 500。`src/backend/db/session.py:35-52` 未设 asyncpg 命令超时，需补 `command_timeout`，否则慢查询会整段吃掉 300 s。
