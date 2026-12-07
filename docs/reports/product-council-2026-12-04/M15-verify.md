# M15 验收：RAG 注入预算（P1-01）

> 问题：聊天里注入给模型的学术素材是「最多 3 条、每条摘要截 200 字」。200 字读不出样本量、方法与结论强度，模型只能拿标题附近的一句话去论证，这就是「看起来引了文献、其实没读」的来源。
> 结果：默认注入 5 条、每条 400 字，截断处显式标注「（节选）」，并新增 4 条单测锁住预算。

## 一、改了什么

| 文件 | 改动 |
|---|---|
| `src/backend/config.py` | 新增 `RAG_SNIPPET_CHARS: int = 400`（紧随 `RAG_TOP_K: int = 5`） |
| `src/backend/services/rag_service.py` | 摘要行从 `abstract[:200]` 改为按 `settings.RAG_SNIPPET_CHARS` 截断（下限 120），前缀改为「摘要（节选）：」，截断符换成单字符 `…` |
| `src/backend/services/agent_service.py:617` | `top_k=min(3, settings.RAG_TOP_K)` → `min(5, settings.RAG_TOP_K)`（原来无论配置多少都被硬压到 3） |
| `src/backend/tests/test_rag_snippet_budget.py`（新增） | 4 例：默认预算 ≥380 且 ≤420、按配置收缩到 180、短摘要不加省略号、证据等级规则仍在上下文里 |

## 二、为什么是 400 而不是更长

- 400 字中文 ≈ 一整段摘要（含研究设计、样本、主要发现），足够让模型判断「这条能不能支撑该论断」；
- 5 条 × 400 字 ≈ 2000 字上下文，对 `deepseek` 的上下文预算仍是小头（RAG 注入只占系统提示的一小段）；
- 再长也不会提高判断质量，因为库里 `academic_resources` 本身就没有全文列（只有 `full_text_hash`），摘要之外没有内容可给。

## 三、验证

| 项 | 结果 |
|---|---|
| `pytest src/backend/tests/test_rag_material_level.py src/backend/tests/test_rag_title_match.py -q` | 11 passed（改动未破坏证据等级与标题精确匹配） |
| `pytest src/backend/tests/test_rag_snippet_budget.py -q` | 4 passed |
| `ruff check` 三个后端文件 | All checks passed |
| 回归 | 见第四节 |

## 四、回归

`pytest src/backend/tests/test_routers src/backend/tests/test_rag_material_level.py src/backend/tests/test_rag_title_match.py src/backend/tests/test_rag_snippet_budget.py -q` → **69 passed, 2 warnings**（334s）。路由器 59 条 + RAG 相关 10 条全绿，改动未破坏既有契约。

## 五、未做

- P1-02 两套检索栈互不相通（上传文档走 SQLite 词法、聊天走 Chroma）——这是结构问题，需要一次数据模型决策（把上传文档索引进 Chroma 并带 owner/project/version），约 2 人日，不宜顺手做。
- P1-05 十万字长文必然 `partial` 且不告知：需要在任务结果里加「覆盖率与截断原因」，属前端 + 契约改动。
- P1-16 CSS 分包、P1-19 四态全覆盖、P1-23 引导降级仍未做；P2 批次 22 条未开始。
