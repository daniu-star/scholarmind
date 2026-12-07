# M4 验收 · P0-05「跨用户串档」复核与修复

> 日期：2026-12-04 傍晚 · 依据 `docs/reports/product-council-2026-12-04/roadmap.md` M4 第 1 项
> 结论：**P0-05 的主体指控对用户正文不成立，予以改判；同时发现并修复了一个真实的数据准确性缺陷。**

---

## 一、复核方法

不看报告、只读代码与 PRD，逐条验证四个问题：

1. 用户上传的正文最终落在哪张表、哪些列？
2. 检索路径有没有先做所有权校验？
3. 全局 RAG 语料（Chroma + `academic_resources`）里有没有用户内容？
4. 有没有任何路径用 `version_id` / `document_id` 绕过所有者校验？

证据全部为 `文件:行号` 与可执行测试，不接受二手转述。

## 二、复核结果：后端存在两套互不相通的检索栈

| 维度 | 研究域检索栈（用户正文） | 旧版全局 RAG 栈（公共语料） |
|---|---|---|
| 入口 | `research/retrieval_service.py:334` `search()` | `services/rag_service.py:131` `build_context()` |
| 所有权 | 先 `ownership.require_version`，再按 `version_id` 取块 | 无用户维度（设计如此） |
| 表/集合 | `research_document_chunks`（`owner_id` `:131`、`project_id` `:130`） | Chroma 集合 + `academic_resources` |
| metadata | 用户、项目、文档、版本、块序号、页码、来源、hash | `source_db / year / keywords / title / discipline` |
| 数据来源 | 用户上传（`research/document_service.py:203` `upload_document`） | 仅 `scripts/ingest_local_papers.py:356`、`scheduler/tasks.py:67,155` |
| 调用方 | 研究工作区 | 仅 `services/agent_service.py:601-618`（`top_k≤3`、超时 1.0s、失败即空） |

`ownership.py` 的 `require_project / require_document / require_version` 一律带
`owner_id == actor.user_id` 过滤并 `raise not_found`（404 而非 403，避免枚举探测）。

**关键否证**：`academic_resources` 的写入方只有三个，全部是全局语料摄取脚本与定时爬虫；
用户上传路径（`upload_document`）不写这张表，也不写 Chroma。
因此「用户 A 的文档被用户 B 检索到」在后端不成立。

## 三、成立的部分：标题子串误配（已修复）

`services/rag_service.py:96-103` 原逻辑：

```python
if vt and (vt in rec_title or rec_title in vt):
```

双向子串匹配 + `db.search_resources_by_titles` 的 `LIKE '%title%'`，
会让向量命中的「BERT」拿到「BERT 改进方法（2021）」的作者与年份——
摘要与元数据来自两篇不同论文。这是**数据准确性缺陷**（P1），不是越权。

修复：

- 新增 `normalize_title()`：NFKC 归一 → 去空白/全角标点 → 小写，用归一化键精确比对；
- 映射构建与查表两侧都改用归一化键；未命中仍回退向量结果（保留 title/abstract）。

## 四、验证

| 项 | 命令 / 文件 | 结果 |
|---|---|---|
| 跨用户隔离回归 | `src/backend/tests/test_research_r2/test_cross_user_search.py` | **3 passed**（13.30s） |
| 标题精确匹配单测 | `src/backend/tests/test_rag_title_match.py` | **3 passed**（0.38s） |
| 路由层回归 | `pytest src/backend/tests/test_routers -q` | **55 passed** |
| 全量后端测试 | `pytest src/backend/tests -q` | **732 passed, 1 failed**（10:08），失败项为环境性，见下 |
| 已有隔离用例 | `test_deletion_revocation.py:94`、`test_idor_security.py` | 既有通过 |

新增三条隔离用例覆盖：

1. B 用 A 的 `document_id` 检索 → 404 `NOT_FOUND`，响应不含 A 的独有词；
2. A 搜自己命中、B 搜自己搜不到 A 的内容（`items == []`）；
3. B 用 A 的 `version_id` 检索 → 404，`version_id` 不能作为越权旁路。

标题匹配单测覆盖：`BERT` 不再命中「BERT 改进方法」；未入库标题回退向量 payload；
`normalize_title` 对全角、空格、标点、`None` 的归一。

补充说明（全量测试里那 1 条失败）：`test_research_r2/test_e2e_contract.py::test_missing_playwright_exits_three_not_success`
断言 E2E 脚本在缺 Playwright 时以退出码 **3** 结束，但当前工作树没有 `dist/`
（需 `npm run build:frontend`），脚本先走到「构建产物缺失」分支并以退出码 **2** 结束。
该用例不 import `rag_service`、不触达检索路径，失败与本次改动无关，属环境前置未满足。

## 五、改判

| 编号 | 原判 | 现判 | 理由 |
|---|---|---|---|
| P0-05 跨用户串档 | P0 | **撤销**（拆为 P1-14） | 用户正文走 research 域栈，所有权校验完备，有回归测试 |
| P1-14 公共语料元数据串合 | 新增 | P1 | 标题子串匹配导致摘要与元数据错配，**已修复** |

`issues.md` 已按此更新，并补记两条新证据（两套栈对照、`academic_resources` 写入方清单）。

## 六、遗留风险（未修，交后续）

1. **用户正文不参与 Agent 对话检索**：agent chat 只注入公共语料，项目文档只能在research
   工作区内检索。PRD FR-05 未强制要求对话侧引用私有文档，但用户体感上「聊到哪儿去了」
   —— 属产品设计缺口，非缺陷，建议在 PRD v2.0 的非目标里写明。
2. **旧 RAG 栈仍是单集合**：`academic_resources` 无学科外键，仅靠 metadata 过滤；
   若未来接入多学科私有语料，必须补 `owner_id` 维度。
3. **降级路径的可观测性**：`build_context` 超时静默置空，用户看不到「本次未使用文献」，
   属 FR-15 的结果诚信范围。

## 七、变更面

- 新增：`src/backend/tests/test_research_r2/test_cross_user_search.py`（3 用例）
- 新增：`src/backend/tests/test_rag_title_match.py`（3 用例）
- 修改：`src/backend/services/rag_service.py`（+ `normalize_title`、精确匹配，37 行改动）
- 文档：`M4-verify.md`（本文件）、`issues.md` M4 修订记录
