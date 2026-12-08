# B3 验收：把三处付费承诺改成可核对的事实

> 阶段：roadmap B3（承诺与可信度）。本轮完成 B3-1、B3-2、B3-3、B3-4；
> B3-5（CSS 层序治理）**尝试后回退**，原因与留下的工具见第五节。
> 基线提交 `c7ce65a`，本轮改动未改变任何已上线页面的视觉（见第四节指纹）。

## 一、B3-1：三处承诺

起因是评审会与文案席同一条结论：落地页把「引用回溯」写成绝对承诺，About 页
自己却写着「自由文本引用不会被猜测匹配」，两页互相打脸；「导出符合期刊要求的
Word」在研究工作区只支持通用学术格式（`contracts.SUPPORTED_JOURNAL_STYLES = {"generic"}`）；
「不转发给第三方」在事实层面是错的——正文片段确实会发给第三方模型 API。

| 位置 | 改前 | 改后 | 依据 |
|---|---|---|---|
| `src/frontend/src/pages/LandingPage.js:59` | 每处引用都能点回原文 | 从选题到成稿，引用有据可查 | 全站唯一一处主张 |
| 同文件副文案 | 导出符合期刊要求的 Word。写下的每一句，都能追到具体页码 | 导出 Word。DOI 引用去 Crossref 取元数据并标出来源；自由文本不做猜测匹配 | `research/source_lookup.py` 的 `DoiAdapter` 只处理 `10.xxxx/…` |
| 同文件特性标题 | RAG 知识检索，让每一句话都有据可依 | RAG 知识检索，每条结论都标出来源 | 机制描述，不再是承诺 |
| 同文件页脚 | 一条能回到原文的研究流程 | 四个工作台连成一条流程 | — |
| 同文件导航 CTA | 产品使用（跳 `homepage`） | 进入工作区（跳 `research`） | 文案与去向不符 |
| 同文件页脚链接 | 论文工作台 | 写作工作台 | 路由 title 本就是「写作工作台」 |
| `src/frontend/src/pages/HomePage.js:15` | 每一句，都能追到出处 | 从上传文献到导出成稿 | 同一主张不再出现第二次 |
| `src/frontend/src/pages/AboutPage.js:38` | 五大 Agent | 多位 Agent | 前端注册表 `AGENTS` 是 6 位 |
| 同文件 `:40`、`:90` | 五大学科 | 工科、理科、人文社科、交叉学科四条 | `utils/constants.js` 的 `DISCIPLINES` 实为 4 个 |
| 同文件 `:91` | 内置期刊通用格式模板 | 按通用学术格式导出 Word…期刊专项排版尚未完成 | 研究工作区只支持 `generic` |
| 同文件 `:112` | …不用于训练，也不转发给第三方 | …不用于训练，也不转售 | 删掉事实错误 |
| 同文件新增行 | — | 模型服务商 + 本页更新 2026-12-09 | 文案席要求补服务商与生效日期 |
| 同文件 `:108` | 你的文稿存在哪里、发给谁、能不能删掉（问句） | 文稿的存储位置、模型调用范围与删除方式 | 禁问句 |

浏览器实测（`tmp/b3/verify-b3-promises.mjs`）：

- 落地页 `h1 = 从选题到成稿，引用有据可查`，副文案含 Crossref 与「自由文本不做猜测匹配」，CTA = 进入工作区。
- 首页 `h1 = 从上传文献到导出成稿`、副标题 = 检索证据、核对来源、按刊排版，每一步都留下记录。
- About 页卡片与隐私表按上表渲染，`errs: []`。
- 全仓 `grep "五大学科\|五大 Agent\|点回原文\|符合期刊要求\|追到具体页码\|追到出处\|不转发给第三方"` → **0 命中**。

## 二、B3-2：截断检测

改前只有流式路径看 `finish_reason`，非流式的 `chat` / `chat_messages` / `chat_vision`
三处直接返回，断尾回答被当成完整结果；流式那边捕获异常后只写日志，前端拿不到任何标记。

| 层 | 改动 | 文件 |
|---|---|---|
| 客户端 | 新增 `_finish_reason()`（只认 `str`，兼容网关返回非字符串）；`LLMResponse` 增加 `truncated`；三处非流式统一传入 | `src/backend/utils/llm_client.py` |
| 服务 | 非流式返回值加 `truncated` 并写 warning；流式的 `done` 事件加 `truncated` | `src/backend/services/agent_service.py` |
| 前端 | `done` 透传 `truncated`；气泡下方渲染「回答超出单次输出上限，已在此截断」提示 | `src/frontend/src/services/agentApi.js`、`src/frontend/src/pages/AgentPage.js`、`src/frontend/src/styles/layout-v2.css` |

新增 `src/backend/tests/test_utils/test_llm_truncation.py`（13 用例）：
`_finish_reason` 三种容错、默认不标截断、三个入口都标、`stop` 不误标、
服务层返回值与流式 `done` 都带标记。

**一个上线后才发现的断点（已补）**：非流式接口的响应模型
`src/backend/models/schemas/agent.py` 的 `ChatResponse` 里没有 `truncated` 字段，
而 `src/backend/routers/agent.py:97` 是 `ChatResponse(**result)` —— Pydantic 默认
`extra="ignore"`，构造时把这个键**静默丢掉**。于是服务层明明标了截断，生产响应里
根本看不到，前端提示永远不会触发。这是「功能做了、但没接上」的典型形态：
单测打在服务层，schema 层没有断言，联调时又只看了一眼 200。

补法：`ChatResponse` 增加 `truncated: bool = Field(default=False, …)`，并在
`test_llm_truncation.py` 加 `test_chat_response_schema_keeps_truncated_flag`
（断言构造后为真、`model_dump()` 里有该键、缺省为假）。现在同类断点会在测试里红。

## 三、B3-3：证据链三种分母

`claim_links.summarize()` 的 docstring 原本写着「只统计抽到引用锚点的诊断项，避免
分母虚高」。于是 10 条诊断里 2 条带引用、其中 2 条对上，读数会是 2/2 = 100%，
读者看不出另外 8 条根本没谈文献。

改成三种数分开报，谁也不掩盖谁：

| 字段 | 含义 |
|---|---|
| `findings` | 全部诊断条数（唯一分母） |
| `with_citations` | 其中抽到引用锚点的条数 |
| `with_source_link` | 对上项目来源的条数 |
| `source_gap` | 引用了文献但一条都没对上的条数 |
| `citation_coverage` | 谈文献那部分的覆盖（0~1） |
| `overall_coverage` | 全部诊断里的覆盖（0~1） |

导出摘要同步改口径，并交代剩余条目的依据来源：

```
来源对账：共 2 条诊断，其中 1 条含文献引用，1 条对上了项目来源；
其余 1 条依据是原文引用块，不涉及文献对账。
```

`src/backend/research/export_service.py` 另在 validation 里输出
`report_source_quoted_count`（与 `report_finding_count`、`report_source_linked_count`、
`report_source_gap_count` 并列）。

测试：`test_claim_links.py` 新增 2 个（含空列表不除零），
`test_export_source_links.py` 新增 1 个「两条诊断只有一条谈文献」的用例并更新旧断言。

## 四、B3-4：检索排序

旧的 `_lexical_score` 是 `hits × (1 + log2(1 + len(term)))`——按**词长**加权，
不看这个词在全语料里有多常见。中文两字切分后，「研究」「方法」几乎每块都有，
于是搜专业词时常被引言里的通用词压过去。

换成 BM25-lite（k1=1.2, b=0.75），IDF 取本次候选块的文档频率：

```
idf   = ln(1 + (N - df + 0.5) / (df + 0.5))
tf'   = tf * (k1 + 1) / (tf + k1 * (1 - b + b * len / avg_len))
score = Σ idf * tf'
```

`ln(1 + …)` 保证 IDF 恒正——否则长尾词会把正确块的分数拉成负数，排到全零块后面。

评测（`scripts/eval_retrieval.py`，语料 `docs/**/*.md` 共 123 文件 / 1,722 块，
100 条查询，Top-8）：

| 指标 | 旧算法 | BM25-lite | 变化 |
|---|---|---|---|
| Recall@8 | 0.870 | **0.990** | +0.120（相对 +13.8%） |
| MRR@8 | 0.828 | **0.977** | +0.149 |

**这只是机制回归，不是线上满意度**：查询由语料自身按「稀有词 + 一个通用词」自动
构造，标签是查询词的来源块。它能证明 IDF 确实起了作用，不能证明真实用户更满意。
roadmap 写的「提升 ≥15%」按相对值差一点（13.8%），按绝对值是 +12pp；剩下的
1 条未命中是长块稀释，未针对性调参——为凑数字调 k1/b 会把这个评测集变成过拟合。

新增 `src/backend/tests/test_research_r2/test_lexical_bm25.py`（8 用例）：
稀有词压过通用词、IDF 恒正且单调、等词频短块胜出、缺词为 0、旧口径可复现、
中文两字切分、文档频率按块计而非按次数计。

## 五、B3-5：CSS 层序治理（尝试后回退）

目标：`!important` 从 204 降到 ≤10，引入 `@layer`。

做了什么：写了 `tmp/b3/layerize.py`，把四张样式表分别放进
`@layer components, interactions, theme, overrides`（层序声明写在最先加载的
`components.css` 顶部），并撤掉 theme-v3 的 158 个与 layout-v2 的 7 个 `!important`。
用 `tmp/b3/fingerprint.mjs` 取 6 个页面 × 19 个选择器 × 17 个属性的计算样式指纹，
改前改后逐项比对。

结果：**22 处计算样式变了**，集中在 `.rw-card`、`.discipline-card`、`.feature-card`、
`.pricing-card`、`.page.active` 的底色/上边线/圆角/阴影——正是「去卡片感」与墨夜
纸面那两批规则。原因是 `components.css` 内另有 **23 个 `!important`**，
而 `!important` 跨层照样压过普通声明：层序能解决「特异性战争」，解决不了
「一边喊了 !important」。

于是按 `tmp/b3/layerize.py --restore` 回退，并复测：两套主题指纹差异 **0**
（`tmp/b3/fp/before-*.json` vs `restored-*.json`）。

为什么不在今晚继续：要让 22 处回到峰值，得把那几批规则重新标上 `!important`，
等于把「层序治理」变成「继续用 !important」，只是数量从 165 降到约 25；
要真降到 10 以下，得把这些年的特异性补丁逐条重写，那是独立批次，需要自己的
视觉回归节奏。交付周不做未经全站验证的全局 CSS 结构变更。

留下的资产：`tmp/b3/layerize.py`（含 `--restore`）、`tmp/b3/fingerprint.mjs`、
`tmp/b3/fpdiff.mjs`、`tmp/b3/css-backup/`。下一轮直接 `--apply` → 改 → 比对即可。

## 六、数字汇总

| 项 | 改前 | 改后 |
|---|---|---|
| 越界承诺（grep 命中） | 7 处（2 页） | 0 |
| About 事实错误 | 3 处（Agent 数、学科数、转发第三方） | 0 |
| 截断可观测入口 | 1（仅流式、仅日志） | 3 入口 + 前端提示 |
| 证据链覆盖率口径 | 1 种（分母被裁剪） | 3 种（全部分母 + 两个分项） |
| Recall@8（机制回归） | 0.870 | 0.990 |
| 后端相关测试 | — | 见下方全量 |
| 视觉指纹差异（两主题 × 6 页） | — | 0 |

## 七、复跑命令

```bash
python -m pytest src/backend/tests/test_utils/test_llm_truncation.py \
  src/backend/tests/test_research_r2/test_lexical_bm25.py \
  src/backend/tests/test_research_r2/test_export_source_links.py \
  src/backend/tests/test_research_r2/test_claim_links.py -q

python scripts/eval_retrieval.py --corpus "docs/**/*.md" --queries 100 \
  --out tmp/b3/eval-retrieval.json

BASE=http://127.0.0.1:5181 node tmp/b3/verify-b3-promises.mjs
```

## 八、回滚

```bash
git reset --hard c7ce65a          # 本轮全部改动之前
```

B3-5 的样式层另有独立备份：`tmp/b3/css-backup/`，`python tmp/b3/layerize.py --restore`。

## 九、上线与生产验收

两次提交：`aab2215`（B3 五项）→ `4bdedac`（ChatResponse 补 `truncated`）。
推送用 `git -c http.version=HTTP/1.1 -c http.postBuffer=524288000 push origin HEAD:main`
——这台机器上 GitHub 的 HTTP/2 over schannel 会随机 `Connection was reset`。

生产（`https://www.quannengyanjiu.cn`，脚本 `tmp/b3/prod-b3.mjs`，新注册账号）：

| 检查 | 结果 |
|---|---|
| 落地页 h1 | 从选题到成稿，引用有据可查 |
| 落地页副文案 | 含「DOI 引用去 Crossref 取元数据并标出来源；自由文本不做猜测匹配」 |
| 导航 CTA | 进入工作区（点击落 `#research`） |
| 首页 h1 / 副标题 | 从上传文献到导出成稿 / 检索证据、核对来源、按刊排版，每一步都留下记录 |
| About 隐私表 | 有「模型服务商」行、「本页更新 2026-12-09」，无「不转发给第三方」 |
| About 卡片 | 多位 Agent / 四条研究范式 / 期刊专项排版尚未完成 |
| 禁用表述 grep | 五大学科、五大 Agent、点回原文、符合期刊要求、追到具体页码、追到出处、不转发给第三方 → **0 命中** |
| `POST /api/v1/agent/chat` | 200，响应含 `truncated` 字段（本次回答未被截断，值为 false） |

`truncated` 字段第一次验的时候是缺的——就是上一节记的那条 schema 静默丢弃；
补字段重新部署后才在响应里出现。验收脚本因此值得多看这一眼：
**接口 200 不代表字段到位。**

