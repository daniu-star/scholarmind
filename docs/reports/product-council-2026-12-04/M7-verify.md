# M7 验收记录：模型失败可解释 + 熔断状态透出（P0-12 前半段）

> 日期：2026-12-05 凌晨　｜　范围：`src/backend/research/model_failures.py`（新增）、`circuit_breaker.py`、`runtime.py`、`capabilities.py`、`app.py`、`src/frontend/src/services/api.js`　｜　结论：**P0-12 前半段关闭；后半段（多供应商）仍开放**

## 一、这一轮解决的问题

P0-12 原文是「单供应商、单降级路径」。其中**多供应商**需要新凭证与商务决策，不是代码能单独解决的；但它的另一半——「用户只能看到一句笼统的『模型不可用』」——可以直接修，而且更影响信任。

改造前，任何一次模型失败都是：

```
模型调用失败：ReadTimeout: api.deepseek.com timed out
details: {"provider": "deepseek", "model": "...", "exception": "ReadTimeout"}
```

三个问题叠在一起：把异常类名与域名漏给了用户；把「等一会再试」和「找管理员改密钥」说成同一句话；前端拿不到可判定的原因，只能按错误码猜。

改造后，同一批失败被分成七类，每类给出不同的下一步动作。

## 二、分类表

| 分类 | 触发信号（异常类型名 + 稳定 token） | 用户提示 | 可重试 |
|---|---|---|---|
| `quota` | `ratelimit` / `rate_limit` / `quota` / `insufficient` / `balance` / `429` | 调用配额已用尽。稍后再试，或查看配额与计费说明。 | 是 |
| `timeout` | `timeout` / `timedout` / `readtimeout` / `apitimeouterror` / `deadline` | 响应超时。网络或服务繁忙，直接重试即可。 | 是 |
| `circuit` | 熔断器 `state == open`（优先于异常本身） | 连续失败后已暂停调用。冷却结束后会自动恢复，无需操作（约 N 秒）。 | 是 |
| `auth` | `authentication` / `permission` / `unauthorized` / `401` / `403` / `apikey` | 凭证无效或已过期。需要管理员更新模型凭证，重试无效。 | **否** |
| `network` | `connection` / `network` / `dns` / `proxy` / `unreachable` / `refused` | 无法连接到模型服务。检查网络或稍后重试。 | 是 |
| `empty` | 无线索（`exc is None`） | 模型返回了空内容。直接重试；连续出现请带错误编号反馈。 | 是 |
| `unknown` | 其它 | 调用失败。稍后重试；反复出现请带错误编号反馈。 | 是 |

对外错误码仍是 `MODEL_UNAVAILABLE`（HTTP 503），`details` 只允许 `reason / label / advice / retry_after_seconds`（`runtime` 再追加 `provider` / `model`，`UnavailableClient` 追加内部用的 `reason_text`，后者**不进展示文案**）。

## 三、三条设计取舍

**1. 熔断优先于异常原因。** 熔断打开时，最近一次异常是「为什么失败」的历史，而熔断器回答的是「现在能不能用、还要等多久」。所以 `classify(..., circuit_open=True)` 直接返回 `circuit`，覆盖 `timeout`。测试里专门锁了这条：`TimeoutError` + `circuit_open=True` → `reason == "circuit"`。

**2. 不猜。** 分类只依赖可观测信号（异常类名 + 少量稳定 token）。拿不准就落 `unknown`，宁可让用户看到「稍后重试」，也不编一个看起来更懂行的原因。配套地，空异常（`exc is None`，如模型返回空串）单列 `empty`，不并进 `unknown`——前者重试通常就好，后者需要带编号反馈。

**3. `quota` 与 `timeout` 必须分开。** 两者都是 5xx、都可以重试，但用户动作相反：配额用尽时狂点重试只会更糟。这是最容易被「统一成一句话」抹平、代价却最大的一处。

## 四、改了什么

| 文件 | 改动 |
|---|---|
| `src/backend/research/model_failures.py` | **新增**。`ModelFailure`（`to_details()` / `to_message()`）、`classify()`、`failure_for_reason()`、`breaker_snapshot()`、`retry_after_from_breaker()` |
| `src/backend/utils/circuit_breaker.py` | 新增 `snapshot()`：返回 `state / failure_count / failure_threshold / retry_after_seconds`，先跑一次惰性状态迁移再算剩余冷却 |
| `src/backend/research/runtime.py` | 新增 `_model_unavailable_error()`；`UnavailableClient.complete()` 改走 `failure_for_reason`（凭证缺失判 `auth`、不可重试）；`LlmClientAdapter._chat()` 两个异常分支统一调用，**不再拼接 `type(exc).__name__` 与 `str(exc)`** |
| `src/backend/research/capabilities.py` | `_check_model_llm` 先看熔断：`open` → `DEGRADED` +「冷却结束后自动恢复，无需操作」+ `detail.probe="circuit"`；`ready` 分支 detail 也带 circuit 快照 |
| `src/backend/app.py` | `/api/v1/health` 新增 `model_circuit` 字段（凭证失效 / 冷却中 / 刚失败一次是三种处境，不给字段前端只能笼统说「稍后重试」） |
| `src/frontend/src/services/api.js` | `ApiError` 优先使用服务端 `details.label + details.advice`，无则回退按错误码映射 |
| `src/backend/tests/test_research_r1/test_model_failures.py` | **新增** 18 项 |

## 五、验证

| 项 | 命令 | 结果 |
|---|---|---|
| 新增分类测试 | `pytest src/backend/tests/test_research_r1/test_model_failures.py -q` | **18 passed**（0.23s） |
| 定向回归 | `pytest test_research_r1 test_research_r2 test_routers test_middleware -q` | **328 passed, 1 skipped**（123s） |
| 前端构建 | `npm run build:frontend` | 成功，产物 `dist/assets/index-C_DnVkBJ.js`（48.5 KB） |
| 产物含新逻辑 | `grep -c advice dist/assets/index-C_DnVkBJ.js` | ≥1（`ApiError` 分支已进包） |
| 静态检查 | `ruff check src/backend/research src/backend/utils/circuit_breaker.py src/backend/app.py` | All checks passed |

测试覆盖的关键断言：

- 五种异常各归其类；`classify(None)` → `empty` 且可重试；`auth` 不可重试。
- `failure_for_reason("未配置 DEEPSEEK_API_KEY")` → `auth`；`failure_for_reason("something odd")` → `unknown`（**不误判成配额**）。
- `to_message()` 不含 `httpx` / `deepseek.com` / 模型名，含「超时」。
- `to_details()` 键集恰为 `{reason, label, advice, retry_after_seconds}`；无冷却时不出现 `retry_after_seconds`。
- 熔断打开时 `TimeoutError` → `reason == "circuit"`、`retry_after > 0`、文案含「自动恢复」。
- `CircuitBreaker(name="probe", failure_threshold=2, recovery_timeout=30).snapshot()` 形状正确且 `0 < retry_after_seconds <= 30`；`breaker_snapshot("no-such-service") is None`。

## 六、P0-12 的边界

| 部分 | 状态 | 说明 |
|---|---|---|
| 失败可解释（七类 + 不可重试标记） | ✅ 本轮关闭 | 文案、details、前端映射三处打通 |
| 熔断状态可观测（health / 能力面板） | ✅ 本轮关闭 | 用户与运维都能看到「现在为什么不能用」 |
| 多供应商 / 多降级路径 | ❌ 仍开放 | 需要新凭证与商务决策；代码侧已有 `SUPPORTED_PROVIDERS` 单一来源，接入时应同时补：按供应商分别记熔断、按供应商分别给 quota 文案、以及「换供应商重试」是否对用户透明的产品决策 |

## 七、遗留与下一批建议

1. **`/api/v1/knowledge/*` 存废未决**（P1-28）：三端点已加鉴权，但前端 0 调用，与研究域 FR-06 重叠。删或接，需要一次产品决定。
2. **价格两处漂移**（P1-27）：`PricingPage.js` 与 `AboutPage.js` 各写一份价格表，M6b 已把 About 对齐后端真实商品，但仍是两份数据。建议抽单一事实源（后端返回商品目录，前端只渲染）。
3. **前端错误提示的可见性**：`ApiError` 现在能拿到 `advice`，但各调用点是否都把 `err.message` 显示给用户，尚未逐个核对——建议做一次「错误文案可达性」抽查（类似 AT-047 的判定方式）。
