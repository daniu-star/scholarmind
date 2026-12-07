# M8 验收记录：接口面收敛（P1-28）+ 价格单一事实源（P1-27）+ 错误文案可达性抽查

> 日期：2026-12-05 凌晨　｜　结论：**P1-28 关闭、P1-27 关闭；错误文案链路实测通畅，新增 P1-29（39 处非空 catch 的归宿未审计）**

## 一、P1-28：`/knowledge/*` 存废 → 删路由、留能力

### 1.1 为什么不能只是「留着并鉴权」

`POST /api/v1/knowledge/academic/search`、`GET /knowledge/status`、`GET /knowledge/keywords/hot` 在 M6 已补鉴权，但仍有三个结构问题：

| 问题 | 证据 |
|---|---|
| 绕过了研究域的边界模型 | 研究域一切读写先过 `ownership`（项目→文档→版本，跨用户一律 404）；`knowledge` 连 `project_id` 都不要 |
| 结果没有证据等级 | FR-06 要求 `metadata_status / material_level / support_status / verification_method`；它只回 `title/authors/year/abstract/doi` |
| 前端 0 调用 | `grep -rn "knowledge/" src/frontend/src --include=*.js` = 0 |

### 1.2 处置

- **删除** `src/backend/routers/knowledge.py`（118 行）与其注册、限流成本表两行、`test_routers/test_knowledge.py`。
- **保留** `AcademicSearchService` 全部能力，改由研究域暴露：
  `POST /api/v1/research/projects/{project_id}/sources/discover`
- 新增 `src/backend/research/source_discovery.py`：
  - 先 `require_project`（跨用户 404，不泄露存在性），**再做外部请求**；
  - 结果归一化 + 标题/年份去重；
  - 每条带 FR-06 四字段：`metadata_status`（有 DOI/URL 才 `resolved`）、`material_level`（有摘要才 `abstract`，**永不自称全文**）、`support_status=unassessed`、`verification_method=tool`；
  - 只读不落库——用户看清后再用既有 `POST /projects/{id}/sources` 决定是否保存；
  - 参数边界（空查询 / limit>20 / 未知源）在打外部源之前 422；
  - 上游异常 → 503 + 只回 `reason: <异常类名>`，不泄露内网地址与堆栈。
- 前端入口（来源面板）不在本轮：`ResearchWorkspace.js` 目前没有来源区，属 M3 功能补齐的剩余项，已记入遗留。

### 1.3 验证

| 项 | 结果 |
|---|---|
| OpenAPI 路径 | `knowledge: []`；`discover: ['/api/v1/research/projects/{project_id}/sources/discover']`；总路由 79 |
| 新增用例 | `test_source_discovery.py` **13 passed**（所有权先行、不落库、四字段、去重、三类参数边界、503 不泄露、匿名 401） |
| 顺序保护 | 专门用例断言「项目不属于你时外部源一次都没打」（`fake.calls == []`） |

## 二、P1-27：价格两处漂移 → 后端目录单一事实源

### 2.1 原状

`PricingPage.js:12-15` 与 `AboutPage.js:60-63` 各写一份价格；后端 `PRODUCTS` 是第三份。改价漏一处就会出现「About 说 ¥39.9、Pricing 说别的」。

### 2.2 处置

- 新增 `src/frontend/src/config/catalog.js`：`loadPlanPrices()` 读 `GET /api/v1/payment/packages`（公开、无鉴权），失败时用 `FALLBACK_PRICES` 兜底并 `console.warn`；`formatAmount()` 去掉无意义尾零。
- `paymentApi.getPackages()` 恢复（S0 曾按「死代码」删除，现在有真实调用方）。
- `PricingPage`：卡片价格改成 `data-price-for` 占位 + 异步回填。
- `About`：价格行加 `data-plan-price` + 异步回填；免费档（后端无对应商品）保持 `¥0`。
- **守卫用例** `src/backend/tests/test_payment_catalog.py`（3 passed）：正则读出前端 `FALLBACK_PRICES`，与后端 `PRODUCTS` 比对金额；并断言 `GET /payment/packages` 的 `price` 字符串与 `PRODUCTS` 一致。改价漏改一边测试即红。

### 2.3 浏览器实测（Playwright 1440×900，拦 `/api/v1/**`）

| 场景 | Pricing 页价格 | About 页价格 |
|---|---|---|
| 后端返回 ¥5.50 / ¥22.00 / ¥45.00 / ¥66.00 | `¥5.5 / ¥22 / ¥45/30天 / ¥66/30天` | `monthly_all=¥45/30天`、`monthly_pro=¥66/30天`、`paper_once=¥5.5` |
| 后端全部 abort（断网） | `¥4.99 / ¥19.99 / ¥39.9/30天 / ¥59.9/30天` | `monthly_all=¥39.9/30天`、`monthly_pro=¥59.9/30天`、`paper_once=¥4.99` |

两页数字完全一致，控制台 0 error。截图 `tmp/m8/pricing-backend.png`。

## 三、错误文案可达性：抽查结论

M7 让后端能给出可执行的 `advice`，但要到用户眼前还差一步「调用点是否显示」。抽查结果：

| 指标 | 数值 | 判断 |
|---|---|---|
| `err.message / err?.message` 传播点 | **37 处** | 主链路（任务提交、上传、导出、支付、登录）都在拼 `err.message` |
| `catch` 块内用固定文案覆盖、不拼 err 的 | **0 处** | 没有「后端说了原因、前端改口说别的」 |
| 空 `catch {}` | **9 处** | 全部为 `localStorage` 配额/隐私、`focus()`、错误监听器扇出等可忽略场景，**无静默失败** |

因此「`advice` 到了前端却没人显示」在本轮抽查中不成立。但没有审计的是**非空 catch 的归宿是否都经得起推敲**（59 处中多数是解析保护、滚动保护，少数可能是真正的失败静默），这部分已登记为 P1-29，留给专门一轮，不在本轮硬修。

## 四、回归

| 项 | 命令 | 结果 |
|---|---|---|
| 定向回归 | `pytest test_routers test_research_r2 test_payment_catalog -q` | 见 `tmp/m8/regression.log` |
| 前端构建 | `npm run build:frontend` | 成功，`dist/assets/index-DNUlTIJj.js` |
| 静态检查 | `ruff check` 全部改动文件 | All checks passed |

## 五、遗留

1. **来源面板未接**：`discover` 端点已就绪，但 `ResearchWorkspace.js` 没有来源区，用户仍看不到「发现 → 采纳」。这是 M3「功能补齐」的剩余项，优先级高于新增功能。
2. **P1-29**：39 处非空 catch 的归宿审计（哪些该 toast、哪些该静默、哪些该上报）。
3. `/knowledge/*` 删除后，`AcademicSearchService` 的 `CNKIService` 依赖仍在启动时创建（用于 CrossRef/PubMed）；若后续确认三源都走 `source_lookup`，可再瘦身。
