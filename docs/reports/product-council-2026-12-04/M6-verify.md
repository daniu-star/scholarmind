# M6 验收：鉴权口径与高内容弹窗（2026-12-05 凌晨）

> 目标：收掉两处**用户与成本都能直接感受到**的缺陷——匿名可驱动外部学术源扇出（P0-06 剩余的一半）、
> 论文工作台 ✕ 被顶出视口（P0-10）。两项都不改视觉语言，只改可达性与授权。

## 一、P0-06（后半）：知识库路由补齐鉴权

**问题**：`src/backend/routers/knowledge.py` 的三个端点此前**没有任何鉴权依赖**：

| 端点 | 行为 |
|---|---|
| `POST /api/v1/knowledge/academic/search` | 并发扇出 CNKI / Semantic Scholar / arXiv / CrossRef / PubMed 五个外部源 |
| `GET /api/v1/knowledge/status` | 逐源探测连通性（同样是外部请求） |
| `GET /api/v1/knowledge/keywords/hot` | 读缓存，但同样无鉴权 |

匿名即可当免费代理用。前面在 M5 删掉的 `api/proxy.js` 是「开放转发」，这三条是「开放扇出」，
属同一类敞口。另外仓库内**没有任何前端代码调用它们**（`grep -rn "knowledge/" src/frontend/src --include=*.js` = 0），
唯一引用是 `prototypes/interactive-prototype.html`（不参与构建的静态原型）。

**改动**：三个端点统一加 `user_id: int = Depends(get_current_user)`，与 `routers/agent.py`、`routers/upload.py`
的口径一致；模块 docstring 写明为什么必须鉴权，避免下一个人再把它当公开端点。

**验证**（`src/backend/tests/test_routers/test_knowledge.py`，5 项全过）：

| 用例 | 断言 | 结果 |
|---|---|---|
| `test_get_knowledge_status` | 已登录读取状态 | 200，`success:true` |
| `test_knowledge_status_requires_auth` | 匿名读状态 | **401** |
| `test_academic_search_requires_auth` | 匿名学术检索 | **401** |
| `test_hot_keywords_requires_auth` | 匿名读热词 | **401** |
| `test_refresh_token_rejected_for_knowledge` | refresh token 冒充 access | **401** |

`pytest src/backend/tests/test_routers -q` → **59 passed**（改前 55；+4 为新增用例）。

## 二、P0-10：论文工作台 ✕ 被顶出视口

**成因**：`.topic-dialog-overlay` 是 `display:flex; align-items:center`，弹窗卡片没有 `max-height`。
论文工作台内容实测 **1367px** 高，在 900px 视口里居中 ⇒ 卡片顶部被推到负坐标，而 `.paper-gen-close`
是 `position:absolute; top:16px`，于是 ✕ 落到视口外，只能按 ESC。

**改动**（`PaperWorkbenchDialog.js` + `components.css`）：

1. overlay 加 `paper-wb-overlay`：`align-items:flex-start; overflow-y:auto; padding:24px 0`；
2. 卡片 `max-height: calc(100vh - 48px)` + `display:flex; flex-direction:column`；
3. 打开弹窗时把 header 之外的内容包进 `.paper-wb-body`（`overflow-y:auto; min-height:0`），
   header 留在卡片内不滚动 ⇒ ✕ 常驻可达。

**验证**（`tmp/m6/dialog-check.mjs`、`tmp/m6/dialog-before.mjs`，真 Chromium 1440×900）：

| 测量 | 修复前（运行时撤掉新样式复现） | 修复后 |
|---|---|---|
| ✕ 的 `top` | **-218px**（视口外） | **40px** |
| 卡片 `top` | 约 -218px | **24px** |
| 卡片高度 | 1367px（撑破视口） | **916px**（限制在 `100vh-48px`） |
| 内层滚动 | 无 | `.paper-wb-body` clientH **779** / scrollH **1230** |
| 点 ✕ 能否关闭 | 不可点 | **可以**（`closeClickClosed = true`） |

修复前的 -218px 与构造用户实测的 -222px 一致（差异来自内容长度不同），说明复现的是同一个缺陷。

## 三、回归

| 验证 | 结果 |
|---|---|
| `pytest src/backend/tests/test_routers -q` | **59 passed**（1 warning） |
| `npm run build:frontend` | 成功，`dist/assets/index--jgZR_69.js`，`vendor/codemirror/` 10 个文件随构建产出 |
| `node --check` 改动的前端组件 | 通过 |

## 四、与 roadmap 的关系

- P0-06 的两半现在都收掉了：开放转发（M5 删 `api/proxy.js`）+ 开放扇出（本次补鉴权）。
- P0-10 关闭。弹窗修复没有引入新的视觉 token，`--bg-card` / `--overlay-bg` 沿用纸本主题。
- 未做：`/knowledge/*` 是否还有存在价值值得单独评估——前端 0 调用，但 PRD FR-06 的
  「学术搜索与证据分级」在研究域已由 `research` 栈承接。建议下一轮决定「迁移到 research 域」还是「下线」。

## 五、遗留

1. 上述 `/knowledge/*` 的存废问题（迁移 or 下线）。
2. 论文工作台在 390px 移动端的表现未单独复核（本轮只验证 1440×900）。
3. 弹窗的焦点陷阱与 ESC 语义仍来自原有实现，未随本轮加固（归入 M4-07 的 AT-047 覆盖）。

---

# 六、M6b：P0 清零（2026-12-05 凌晨续）

> 目标：把 P0 表里剩下的四条（P0-03 引用恒 unresolved、P0-04 摘要冒充全文、
> P0-07 CORS 回显任意 Origin、P0-11 口径冲突）全部关掉，并顺手修掉页脚 12 个死链。

## 6.1 P0-03：引用解析从未接通

**问题**：`src/backend/research/source_adapters.py` 只定义协议与注册表（`_ADAPTERS: list`，
`register_adapter` 被 `threading.RLock` 保护），`class DoiAdapter` 需要外部注入 HTTP 客户端；
生产启动代码里 `register_adapter` 的调用点 **0 个**（只有测试调用）。于是
`evidence_service.resolve_citations()` 每次都遍历空列表，所有引用恒为
`metadata_status="unresolved"`、`reason=EXTERNAL_SOURCE_UNAVAILABLE`，而前端把
"引用可回溯"当卖点。

**改动**：

| 文件 | 内容 |
|---|---|
| `src/backend/research/source_lookup.py`（新增） | `HttpxJsonClient.get_json()`（6s 超时、`follow_redirects`、UA 带联系邮箱）；`install_default_adapters(client=None)` 幂等注册 `doi` 适配器；`reset_default_adapters()` |
| `src/backend/config.py` | 新增 `SOURCE_LOOKUP_ENABLED: bool = True`、`CROSSREF_ENDPOINT: str = "https://api.crossref.org/works"` |
| `src/backend/core/events.py` | `startup()` 装配，try/except 只记日志，绝不阻塞启动 |

**设计边界**（写进模块 docstring）：只解析 DOI 形态的输入，自由文本引用**不猜**；
`SOURCE_LOOKUP_ENABLED=false` 可退回旧行为（全部 unresolved + degraded）。

**验证** `src/backend/tests/test_research_r1/test_source_lookup.py`（6 passed）：

| 用例 | 断言 |
|---|---|
| `test_install_registers_doi_adapter` | `install_default_adapters()` → `("doi",)` |
| `test_install_is_idempotent` | 连装两次仍是 1 个（同名原位替换） |
| `test_install_can_be_disabled` | 开关关闭 → `()` 且 `adapters_available()` False |
| `test_doi_resolves_end_to_end` | 替身返回 Crossref 结构 → `resolved=True`、`year=2020`、`material_level="abstract"`、请求 URL 以 `https://api.crossref.org/works/` 开头 |
| `test_free_text_stays_unresolved_with_adapter_present` | 中文自由引用 → `unresolved`、`degraded=False`、**`fake.calls == []`**（没发请求） |
| `test_upstream_failure_degrades_without_500` | 上游抛错 → `resolved=False` 且 `error` 含 `RuntimeError`，不抛 500 |

`pytest src/backend/tests/test_research_r1 -q` → **168 passed**。

## 6.2 P0-04：证据等级

**改动** `src/backend/services/material_level.py`（新增）：

- 三档 `full_text` / `abstract` / `metadata`，`MIN_FOR_CLAIM = full_text`；
- `level_of(has_full_text=, has_abstract=)`、`label()`（全文/摘要/仅元数据）、
  `can_support_claim()`（只有全文为 True）、`evidence_rule()`（固定免责句）。

`src/backend/services/rag_service.py` 三处接入：DB 命中行、向量回退行、词法降级行各带
`material_level`；`build_context()` 每行末尾标 `〈摘要〉`，并在上下文末尾追加免责句
（「摘要只表明存在该文献，引用具体结论前必须回到原文核对」）。

**顺带修的真 bug**：`build_context()` 里 `authors/year/citations` 直接参与
`", ".join(meta_parts)`；向量 metadata 的 `year` 是 int 时抛
`TypeError: sequence item 0: expected str instance, int found`（实测在
`src/backend/services/rag_service.py:219`），异常被上层 `except` 吞掉 → **整段 RAG 上下文静默为空**。
已逐个 `str(... or "")` 强转，`title` 同改。

**验证** `src/backend/tests/test_rag_material_level.py`（11 passed，与 title_match 合计 0.11s）：
含「记录里有 `full_text` 字段也不升级等级」「只有摘要 → `〈摘要〉`」「上下文永不自称全文」。

## 6.3 P0-07：CORS 白名单

`src/backend/middleware/error_handler.py` 的 `_cors_headers()` 原本对**任意** Origin 回显
`Access-Control-Allow-Origin: <origin>` + `Allow-Credentials: true`。错误响应绕过
CORSMiddleware 直接构造，等于任何站点可带 cookie 读取错误响应体。

新实现：无 Origin → `*`（保持健康检查/curl 兼容）；`*` 在配置里 → `*`；命中白名单 →
回显 + `Vary: Origin`（+ credentials，若开启）；未命中 → 空；配置读取异常 → 空（fail-closed）。

**验证** `src/backend/tests/test_middleware/test_error_redaction.py`（7 passed）+
`tmp/m6/cors-check.py`（production + 白名单）：

| Origin | 结果 |
|---|---|
| `https://evil.example` | `acao=None, acac=None`，响应体无 `hunter2` / `RuntimeError` / `db.internal` |
| `https://www.quannengyanjiu.cn` | `acao` 回显、`acac=true`、`vary=Origin` |
| 无 Origin | `acao=*` |

## 6.4 P0-11：口径与死链

- 产品代码中「本地优先 / 数据不出机器 / 全程本地 / 离线可用」命中 **0**（剩余两处是
  `AboutPage.js:100` 的注释与 `:111` 的「企业版私有化部署」事实陈述）。
- `src/frontend/src/pages/AboutPage.js` 新增「数据与隐私」章（`id="about-privacy"`）：5 行事实
  （存储位置 / 模型调用 / 引用核对 / 删除 / 本地部署），全部是可核对的现状，不含承诺。
- 页脚 12 个 `href: '#'` 死链 → 10 个真实入口（`footerItem()` 助手 + `navigateTo`），
  `grep 'href: .#.'` = 0；「数据与隐私」带 `hash` 选项，跳转后滚动并聚焦到锚点。
- 关于页价格表 3 档（免费/¥39/企业）与真实商品目录 4 档不一致，已按
  `src/backend/services/entitlement_service.py:34-59` 对齐为
  免费 / ¥39.9-30天 / ¥59.9-30天 / ¥4.99 起；删除「年付 8 折」（后端无年付商品）。

**浏览器实测**（`tmp/m6/footer-check.mjs`，1440×900，真 Chromium）：

| 检查 | 结果 |
|---|---|
| 页脚链接 | 10 个、全部 `<button>`、`dead=0` |
| 点「数据与隐私」 | `hash=#about`、`#about-privacy` inView、`top=85px`、5 行 |
| 点「论文工作台」 | `hash=#writing`、title「写作工作台 · ScholarMind」 |
| 关于页小字 | `smallCJK=[]`、无横向溢出 |
| 价格 | `¥0 / ¥39.9/30天 / ¥59.9/30天 / ¥4.99 起` |

## 6.5 回归

| 验证 | 结果 |
|---|---|
| `pytest test_routers test_middleware test_release_chain` | **90 passed** |
| `pytest src/backend/tests/test_research_r1` | **168 passed** |
| `pytest src/backend/tests -q`（全量） | **771 passed, 1 skipped**（438s，20 warnings）——M5 时为 743 passed / 1 skipped |
| `npm run build:frontend` | 成功（`dist/` 产物已随 M5 固化） |
| `npm run test:research:e2e` | **PASS**，30 阶段全过、30.0s，控制台错误 0 条 |
| `node --check` 改动前端文件 | 通过 |

## 6.6 遗留

1. `/knowledge/*` 已鉴权但前端 0 调用，存废待定（P1-28）。
2. 关于页价格与 `PricingPage` 仍需一次「单一事实源」重构（当前是两处列表，已对齐但会漂）。
3. 页脚「帮助文档」整列被删（无真实文档站可指），若要恢复需先有内容。
