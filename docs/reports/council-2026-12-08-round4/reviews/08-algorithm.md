# 第 4 届评审会 · 算法组席位（08-algorithm）

评审对象：ScholarMind 检索、证据链、引用对账、任务并发与评测基础设施。
取证基线：`docs/reports/council-2026-12-08-round4/reviews/00-facts.md`，代码以 2026-12-08 工作树为准。

## 我独立观察到的三条

1. 检索默认只有词法一条腿：`RESEARCH_EMBEDDING_MODEL` 默认 `None`（`src/backend/config.py:182`），启动固定打印 `backend="lexical"`（`src/backend/app.py:51-55`），排序分是词频乘对数词长再除长度开方（`src/backend/research/retrieval_service.py:228-238`），既无 IDF 也无字段权重。
2. 证据链的覆盖率分母被主动缩小：只有抽到引用锚点的诊断进入分母（`src/backend/research/claim_links.py:179-188`），导出摘要却拿全部诊断当分母（`src/backend/research/export_service.py:331`），同一份产物里出现两个口径。
3. 引用对账是「首命中即返回」：姓氏子串命中且来源无年份时年份不参与判定（`src/backend/research/claim_links.py:127-131`），同名不同人会被并成同一条来源。

## 问题清单

| 级别 | 现象 | 证据 | 影响 | 建议动作 | 验收方式 |
|---|---|---|---|---|---|
| P0 | 排序无 IDF、无字段权重，中文只按二元组切词 | `retrieval_service.py:217`、`:232`、`:330` | 高频字二元组霸榜，专名与长尾表述进不了前 8 条 | 用 BM25-lite（IDF + 标题/正文双字段加权 + 词组加成）替换现分，二元组降为兜底 | 离线金标 nDCG@8 较基线提升 ≥0.08，Recall@20 不下降 |
| P0 | 无相关性评测集，测试只断言契约 | `src/backend/tests/test_research_r2/test_vector_retrieval.py:108`（只断言降序）、`:199`（单句语义对比） | 任何排序改动无法证明有效，退化也发现不了 | 建 100 条「查询→块」三档标注 + 固定快照，纳入 CI | `tests/eval/` 离线跑，nDCG@8 低于阈值即 CI 失败 |
| P0 | 证据链覆盖率的分母只算「有锚点」的诊断 | `claim_links.py:179-188`、`export_service.py:331` | 报告可显示接近 100% 对账率，而多数主张根本没有来源 | 分母改为全部诊断，分别输出 anchors/links/gap 三数，名称改为「引用对账率」 | 导出与前端都出现三数，且 anchors + 无锚点 = findings |
| P1 | 向量有结果即返回，词法结果被丢弃，两路不融合 | `retrieval_service.py:363-368` | 编号、公式、人名等字面命中在向量档位下丢失 | 两路用 RRF（k=60）融合，保留 `retrieval_method` 标注 | 专名查询 Recall@8 不低于纯词法档位 |
| P1 | 每次查询重算全部块向量，块向量不落库 | `retrieval_service.py:288`、`:353-358` | 延迟随文档长度线性增长，并发下被放大 | 块向量按版本入库缓存，只对候选集重排 | 200 块文档单查询 P95 ≤150ms（本机 CPU） |
| P1 | 作者-年份对账同姓即命中，来源缺年份时年份不校验 | `claim_links.py:127-131` | 把 A 的结论挂到 B 的来源，属事实性错误 | 同姓多源时要求「年份 + 标题词重合」同时成立，否则记 unmatched | 对账金标 precision ≥0.95、漏检 ≤0.10 |
| P1 | 外部解析只装 DOI→Crossref 一条路，自由文本引用恒 unresolved | `src/backend/research/source_lookup.py:78-92`、`src/backend/research/evidence_service.py:461-467` | 「逐条核对到原文」在中文引用上基本不成立 | DOI 归一（前缀/大小写/尾标点），未命中必须带机器可读 reason 展示 | 50 条 DOI 样本命中率 ≥0.90，失败均带 reason |
| P1 | 并发上限两处定义：受理侧硬编码 1/3，派发侧读 settings | `src/backend/research/task_service.py:49-51`、`src/backend/research/dispatcher.py:188-189` | 调配置只改一侧，限流与调度长期不一致 | 单一来源，常量改为引用 settings | settings 改 5 后两处读数一致（单测断言） |
| P1 | 排队任务被静默丢弃：先标记已投递，再判用户并发 | `dispatcher.py:118`、`:150-152` | 任务停在 queued，300s 后被判 QUEUE_TIMEOUT（`task_service.py:923-933`） | 超预算时不消费该消息，或回写重试并按退避重投 | 注入并发冲突，任务在 2 个轮询周期内重派且不超时 |
| P2 | 检索端点未配成本权重，按默认 1 计费 | `src/backend/middleware/redis_rate_limit.py:40-52`、`src/backend/config.py:301` | 单身份 60 QPM 可持续触发全量编码 | 该路径 cost=10，并加查询结果缓存 | 单身份 6 QPM 后返回 429 |
| P2 | 素材检索按三路到达顺序去重截断，宽高比只作过滤 | `src/frontend/src/components/research/AssetGallery.js:313`、`:274` | 许可最好、构图最合的素材未必进前 9 | 按许可/相关度/构图/美学代理加权排序 | 离线 nDCG@10 ≥0.70 |
| P2 | 许可门不一致：Openverse 硬过滤，Wikimedia 只显示不过滤 | `AssetGallery.js:97`、`:141-149` | 同一面板内两套许可标准 | 统一白名单 + 归属串必填，未知许可拒收 | 离线样本许可违规率 0 |

## 素材检索的算法要求

素材收集师需要的排序信号共五项，都能离线算，不引入模型打分：

- 许可可信度：把许可 ID 归一成四档，CC0/PDM 记 1.0、CC BY 记 0.8、CC BY-SA 记 0.6、未知记 0 且拒收，同时要求归属串非空。现状是 Openverse 做了过滤（`AssetGallery.js:97`），Wikimedia 侧只取 `LicenseShortName` 展示（`:141-149`），两套标准。
- 主题相关度：复用同一套二元组 + IDF 打分，作用域扩到 title/description/categories/alt；中文长尾用一张不超过 200 条的手工双语句表做离线扩展，不调用模型。`AssetGallery.js:18` 已记录「纸纹」在 Openverse 只有 2 条，这是词表缺口而非检索器缺口。
- 构图适配：按目标版位宽高比 r*，取 1 − min(1, |ln(r/r*)|)。横图优先的逻辑已存在（`:274`），应把它从布尔过滤器升级为连续分。
- 美学代理：T0 只用元数据，像素数、极端比例惩罚、标题乱码率、文件名式标题惩罚；T1 用像素特征，色彩丰富度、亮度标准差、边缘密度、饱和度熵。像素特征的依赖已在 `requirements-deploy.txt:87`（numpy）与 `:104`（pillow）固定，主依赖不变。
- 去重与配额：dHash 64 位汉明距离小于 10 视为同图；单来源、单作者设配额上限，防止单源占满前 9。

离线最小评估方案，纯标准库、无网络、无大模型：

1. 冻结数据：把三路检索的原始响应落成 JSON，人工标注（查询，素材，相关度 0/1/2，许可是否合规，目标版位），60 条查询、每查询 20 个候选，约 1200 行。
2. 主指标 nDCG@10，辅以 Recall@20、许可违规率（必须为 0）、构图不合格率、重复率。
3. 权重只用五维小网格，每维取 {0, 0.5, 1}，共 243 组，3 折交叉并固定随机种子，训练折选参、测试折报数。
4. 单文件脚本只依赖 json/statistics/itertools，放进 `tests/eval/`，CI 断言 nDCG@10 ≥0.70、较基线提升 ≥0.05、许可违规率为 0。

排序式示例（权重由第 3 步学出，此处只给量级）：

```
score = 1.00*license + 1.20*relevance + 0.60*composition + 0.40*aesthetic - 0.80*duplicate
```
