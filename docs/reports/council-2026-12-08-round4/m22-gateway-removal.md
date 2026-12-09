# 撤除 360 网关 · 切换官方底座 · 付费门禁（2026-12-09）

## 一、结论

| 项 | 状态 |
| --- | --- |
| 360 智脑接入 | 已撤除（代码 / 本地 `.env` / Vercel 生产环境变量 / 生产库覆盖） |
| 模型底座 | DeepSeek 官方 `https://api.deepseek.com` |
| 本地密钥 | `.env` 的 `DEEPSEEK_API_KEY` 已换新 |
| 生产密钥 | Vercel Production 的 `DEEPSEEK_API_KEY` 已换新（Secret 类型） |
| 付费门禁 | `PAID_ONLY_MODE=true`（生产），非付费账号调 LLM 一律 402 |
| 提交 | `934142a`（已推 `origin/main`，Vercel 自动构建上线） |

## 二、撤除范围

代码：

- `src/backend/config.py`：删 `LLM_PROVIDER` / `ZHINAO_*` 六个字段与 `model_post_init` 覆盖逻辑。
- `src/backend/app.py`：`/api/v1/health` 去掉 `llm_provider` 字段。
- `src/backend/services/llm_config_service.py`：`ALLOWED_PROVIDERS = ("deepseek", "custom")`；删 `settings.LLM_PROVIDER = provider`；旧库行的 `zhinao` 只按展示标签降级为 `custom`。
- `src/backend/routers/admin_llm_config.py`：provider 默认 `deepseek`。
- `src/backend/research/runtime.py`：`SUPPORTED_PROVIDERS = {"deepseek", "custom"}`，旧快照的 `zhinao` 仍在 `_LEGACY_PROVIDERS` 里可重放。
- `src/frontend/src/components/LlmCredentialPanel.js`：删除「360 智脑（临时）」选项。
- `.env.example`：删 LLM 底座段；`.env`：删三行网关变量。

配置：

- `vercel env rm ZHINAO_BASE_URL / ZHINAO_API_KEY / LLM_PROVIDER`；
- `DEEPSEEK_API_KEY` 删除后用新值重加（存为 Secret）；
- 新增 `PAID_ONLY_MODE=true`。
- 生产库 `llm_configs` 0 行，无库内覆盖。

## 三、付费门禁

实现位置 `src/backend/services/entitlement_service.py`：

- `is_paid_user()`：`membership_active` 或 `plan ∉ {"", "free"}` 或 `generation_credits > 0` 或 `shared_pipeline_credits > 0`。**不把 7 天外审试用算作付费**。
- `require_paid_access()`：`PAID_ONLY_MODE` 关闭时直接放行；已付费放行；管理员（`ADMIN_USERNAMES`）放行；否则抛 `PAYMENT_REQUIRED`。
- 挂载点：`consume_chat()`（对话与流式）、`consume_pipeline()`（研究工作区、论文管线、外审管线）。
- 前端：402 触发全局错误 → 弹「需要付费套餐」→「查看套餐」跳 `#pricing`。

## 四、生产验收（2026-12-09 11:45 CST）

| 项 | 结果 |
| --- | --- |
| 部署 | `scholarmind-b48384fw0` Ready 32s |
| `/api/v1/health` | `llm_base_url=https://api.deepseek.com`，`deepseek_key_configured=true`，无 `llm_provider` |
| 免费号 `id=41` 对话 | **402** `PAYMENT_REQUIRED`「智能对话仅对付费用户开放…」 |
| 付费号 `id=1`（monthly_pro）对话 | **200**，真实模型回答 |
| 浏览器免费号 | 弹窗文案正确，点「查看套餐」落到 `#pricing`，页面零错误 |

## 五、已知形态

- `/api/v1/health` 的 `llm_reachable` 在 serverless 下为 `null`（冷启动无 lifespan 探测写入），不是故障。
- 试用期账号（`external_review_expires_at` 未过期）不再能免费调用 LLM，需购套餐。
- 验收脚本 `tmp/ops/verify_paid_gate.py`、`tmp/ops/paywall-check.mjs` 依赖临时拉取的 `tmp/prod.env`（已删除，含生产库口令）；重跑需 `vercel env pull tmp/prod.env --environment production`。
