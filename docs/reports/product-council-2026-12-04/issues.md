# 问题总结 · ScholarMind 2026-12-04

共 58 条，其中 P0 12 条。每条都有锚点；无锚点的断言已剔除（见 `minutes.md` §证据驳回）。

严重度口径：**P0** = 会在真实使用或对外承诺上直接翻车；**P1** = 阻碍完成核心任务或造成信任损耗；**P2** = 体验与一致性债务。

> **修订记录（红队质询后，2026-12-04）**
>
> 一、数字校正（以红队复现与我的复核为准）：路由 **23**（工作区；HEAD 为 22，差 `asset-collector`）；测试函数 **628**（同步 253 + 异步 375，collect 727）；HTTP 端点 **84**（默认挂载 82）；素材 **7 个文件 / 88,174 B**；圆角 **241** 处；渐变出现 **176** 次（去重 91 种）；`rgba(255,255,255,*)` **15** 处。
>
> 二、**撤销 4 条**（无法复现，不成立）：①「导出 Word 返回 501」——仓库内 `routers/export.py` 无 501，501 是 `python -m http.server 5174` 对 POST 的固定响应，属环境伪影；②「7 次点击到第一个问题」——未独立复现；③「弹层关闭按钮 top:-222px」——未复现；④「198 处小字」与「celery 9 个任务」——口径未核实。
>
> 三、**新增 P0-02**（原 P0-02 位置）：提交状态起不来，发布不可复现。
>
> 四、降级 2 条：`P0-09` 写作页无入口保留（代码可证）；弹层关闭问题降为 P1 待复核。
>
> 五、**M1 已修复 2 条**（2026-12-04，见 `M1-verify.md`）：`P0-01` 落地页三处承诺与 96 分评分环已删除，全站承诺词扫描 = 0；`P0-02` `app.py` 的幽灵 import 与两条路由挂载已移除，`create_app()` 可启动。

---

## P0（12 条）

| 编号 | 问题 | 证据锚点 | 归属层 | 建议动作 |
|---|---|---|---|---|
| P0-01 ✅ | 落地页承诺「杜绝幻觉与空谈」「打磨至顶刊水平」「达到 CSSCI 顶刊发表水平」，并用硬编码 96 分做评分环 | `src/frontend/src/pages/LandingPage.js:89,128,130,135`；`src/frontend/src/styles/pages.css:61`（96% conic-gradient） | 前端/文案 | 删掉三处承诺与 96；评分环改为过程指标（覆盖率、待核项数），后台可核 |
| P0-02 ✅ | 提交状态无法启动：`create_app()` import 了仓库里不存在的 `skills`、`browser_agent` 两个路由，生产靠主检出的**未跟踪文件**才活着 | `src/backend/app.py:263`；`src/backend/routers/` 只有 13 个文件（`git ls-files` 确认无 `skills.py`/`browser_agent.py`）；实测 `create_app()` → `ImportError: cannot import name 'skills'`；`pytest test_routers` 16 passed / 39 errors | 后端 | 把这两个文件纳入版本控制，或删掉 import 与该路由挂载；CI 必须能从干净 clone 起来 |
| P0-03 ✅ | 引用恒为 unresolved：`resolve_citations` 依赖的适配器从未注册，模型侧只有码点区间没有页码 | `src/backend/research/source_adapters.py:268`；`src/backend/app.py:30-70`（未注册）；`src/backend/services/evidence_service.py:440-484`；`src/backend/research/models.py:97-116` | 算法/服务端 | 要么落地 locator（页/段），要么把「可回溯到原文段落」从所有对外文案撤下 |
| P0-04 ✅ | 摘要冒充全文：入库文本是 `title. abstract`，摘要被硬截 1000 字，兜底表有 `full_text_hash` 却无 `full_text` 列 | `src/backend/services/vector_service.py:128`；`src/backend/crawlers/crossref_crawler.py:73`；`src/backend/crawlers/pubmed_crawler.py:116`；`src/backend/services/db_service.py:37-52` | 算法 | 检索结果必须标 `material_level`（全文/摘要/元数据），摘要不足时拒绝「支持某论断」 |
| P0-05 ~~跨用户/跨项目串档~~ → **M4 改判：对用户正文不成立** | （原描述）Chroma metadata 无 `owner_id/project_id/version_id`，`academic_resources` 无 `user_id`，且按标题子串整条替换 | `src/backend/services/vector_service.py:135-141`；`src/backend/services/db_service.py:37-52`；`src/backend/services/rag_service.py:96-103` | 服务端/算法 | metadata 补三键；按 `(owner, project, hash)` 去重；标题子串替换改为版本化 upsert |
| P0-06 ✅ | `knowledge` 路由零鉴权且直连 CNKI/S2/arXiv/CrossRef/PubMed 扇出；`api/proxy.js` 指向已死的 ngrok 域并被 `vercel.json` 绕过 Python 改写 | `src/backend/routers/knowledge.py:26,51,97`（鉴权依赖 0，对照 `research.py` 35）；`api/proxy.js:17`；`vercel.json:21` | 服务端 | 加鉴权依赖、加配额；删除或重写 `proxy.js` 指向当前后端 |
| P0-07 ✅ | 生产环境仍吐开发者错误：`is_dev = True` 恒真，`/health` 之外把 `{exc}` 与异常类型回给前端；CORS 回显任意 Origin 且带 credentials | `src/backend/middleware/error_handler.py:148,152,157`；`_cors_headers()` | 服务端 | `is_dev` 改读 `settings.DEBUG`；CORS 白名单化 |
| P0-08 | ~~数据库无自动备份；`readyz` 只做 `SELECT 1`，文档已实证「readyz 绿、登录全挂」~~ → **readyz 已加四项检查（M5）**，备份仍未做 | `docs/reports/DEPLOYMENT_STATUS.md` §13.5、§7.2；`src/backend/core/readiness.py` | 运维 | ✅ readyz：`database`/`schema`/`auth`/`config` 四项，见 `M5-verify.md`；⚠️ 遗留：Neon 每日快照 + 恢复演练未做 |
| P0-09 ✅ | 写作工作台无可见入口，唯一路径是研究员页侧栏的「论文版本 0」 | `src/frontend/src/pages/AgentPage.js:252`；构造用户实测 | 前端/UX | 顶栏或章节轨加「写作」；面包屑可点回 |
| P0-10 ✅ | 论文工作台失败后关闭按钮被顶出视口（卡片 1279→1376px，✕ 位于 top:-222px），只能按 ESC | 构造用户实测（Playwright 报 element outside viewport）；`PaperWorkbenchDialog` 相关渲染 | 前端 | 弹层固定高度 + 内部滚动；✕ 固定在头部 |
| P0-11 ✅ | 产品内外口径冲突：v3 原型页脚「本地优先·数据不出机器」，而全文按 1200 码点切窗上送 `api.deepseek.com`，库在 Neon us-east-2 | `src/backend/research/pipelines/base.py:45,427,448`；`src/backend/services/agent_service.py:80`；`src/backend/config.py:65`；`docs/reports/DEPLOYMENT_STATUS.md:407` | 产品/服务端 | 改口径为「上传前可勾选脱敏」或做真本地模式；`docs/prd/` 补隐私章节 |
| P0-12 ◐ | **M7 半关闭：失败可解释 + 熔断透出已交付；多供应商仍开放**。原描述：模型只有一个供应商、一条降级路径：白名单仅 `deepseek`，429/超时统一收敛为 `MODEL_UNAVAILABLE`，熔断后只能重打同一家 | `src/backend/research/runtime.py:30,328-337,351-382`；`src/backend/utils/circuit_breaker.py:175-179` | 算法 | 适配器化 + 一家 failover；先做「失败可解释」再谈多模型 |

---

## P1（24 条）

| 编号 | 问题 | 证据锚点 | 归属层 | 建议动作 |
|---|---|---|---|---|
| P1-01 ✅ | 检索只喂给模型 3 条、每条 200 字，与「证据链」定位不符 | `src/backend/services/agent_service.py:617`；`src/backend/services/rag_service.py:189` | 算法 | 提预算并按任务类型分档；把用了几条写进结果 |
| P1-02 | 两套检索栈互不相通：上传文档走 SQLite 词法，聊天走 Chroma 单集合，research 生成/评审不检索 Chroma | `src/backend/research/retrieval_service.py:206-238,340`；`src/backend/services/vector_service.py:19`；`src/backend/app.py:46-48` | 算法 | 统一为一个检索入口，按 `owner/project` 过滤 |
| P1-03 ✅ | 前端「依据（N）」的 N 来自模型自报，前端截 40 字成不可点击药丸 | `src/backend/research/review_workflow.py:322`；`src/frontend/src/components/research/FindingCard.js:112-121` | 全栈 | N 改由后端计数；药丸可点开原文定位 |
| P1-04 | 无召回/忠实度基准；`defect_recall=None` 自认未测量；语料只在 `tmp/`，`git ls-files` 无任何标注数据 | `tools/research_corpus_eval.py:8,394-396`；`docs/reports/R2_CORPUS_EVAL.md:8` | 算法 | 建 golden set（≥30 篇）+ 双人 κ；没有它不许声称质量结论 |
| P1-05 ✅ | 10 万字长文必然 `partial` 且不告知：窗口化保证不爆，但 100k tokens 预算仅覆盖约 60% | `src/backend/config.py:104,113`；`docs/reports/R2_CORPUS_EVAL.md:36,46`；`src/backend/research/task_runner.py:777,789-812` | 算法/产品 | 提交前预估覆盖率并告知；超限明确 partial，不静默 |
| P1-06 | 单供应商无版本 pin、无漂移门禁；`deepseek-v4-flash/pro` 是别名，供应商静默升级后审计链无变化 | `src/backend/research/runtime.py:142-147`；`src/backend/config.py:68-69` | 算法 | 快照存 `provider_version`；模型变更必须重跑基线 |
| P1-07 | FR-05 项目记忆零落地；FR-12 `skill_ids` 校验齐全但不进 pipeline，接口「接受但静默忽略」 | `seat-01-pm.md` 对账表；`src/backend/routers/skills.py` 已删；前端恒传 `[]` | 后端 | 要么实现，要么在 PRD v2.0 标为非目标并从 UI 撤下 |
| P1-08 | 四套对话/论文/审稿/写作管线并存，FR-02「单一任务接收与正确路由」名存实亡 | `seat-01-pm.md` F2；`src/frontend/src/pages/HomePage.js:114`、`ResearchTypePage.js:100` 仍指向旧工作台 | 产品/后端 | 收敛为一条主链，旧的显式下线 |
| P1-09 ✅ | 能力可见性倒挂：`ComputationalPage` 无条件可点「运行」，后端默认不挂载该路由 | `src/backend/app.py:272-276`；`src/frontend/src/pages/ComputationalPage.js` | 前端 | 能力开关由后端下发，前端按开关渲染 |
| P1-10 | `analytics.py` 395 行零调用、`/metrics` 无前端入口，9 类漏斗事件零上报 | `seat-01-pm.md` F4 | 全栈 | 接回埋点，否则无法度量上线效果 |
| P1-11 | 冷启动 + 无 Redis：限流退化为进程内桶、按实例各算，`FAIL_CLOSED_PATHS` 语义被绕开；成本表不含任何 `/api/v1/research/*` | `src/backend/services/redis_rate_limit.py:40-52,57-62`；`SERVERLESS_LOCAL_RATE_LIMIT=8` | 服务端 | 接真 Redis 或改成按用户 lease 计；把 research 端点纳入成本表 |
| P1-12 | 同步解析阻塞事件循环：20MiB PDF 在 `async def` 里同步解析；上传整块读进内存 | `src/backend/research/document_service.py:132,259`；`src/backend/research/contracts.py:196` | 服务端 | 解析下线程池/队列；上传流式落盘 |
| P1-13 | Celery beat 九个定时任务无执行器（Railway celery FAILED 不可重部署），热词与索引一直不更新 | `docs/reports/DEPLOYMENT_STATUS.md` §11；`src/backend/scheduler/celery_app.py`；dispatcher 仅 `not SERVERLESS_MODE` 启动 | 服务端 | 先显式标注停用，再用 Vercel Cron 替代 |
| P1-14 ✅ | 前端 0 测试；CI 里唯一的浏览器验收测试断言的是「浏览器验收跑不起来」 | `src/frontend/package.json`（仅 dev/build/preview）；`src/backend/tests/test_e2e_contract.py:45` | 质量 | 上 Playwright，先覆盖 AT-047/048/053 |
| P1-15 | 生产健康检查三步全 `continue-on-error`，监控永不会红 | `.github/workflows/production-health.yml:17,27,35` | 运维 | 改成失败即失败 |
| P1-16 | 首屏 73.4% 字节是 CSS：`components.css` 120KB 走 `<link>` 全量进首屏，Vite 无法分割 | `seat-07-client.md` F1；`src/frontend/index.html` | 前端 | CSS 按页拆包或改 CSS-in-JS 边界；至少把 12 页样式分包 |
| P1-17 ✅ | 401 刷新只在 `request()` 生效，`download()` 401 直抛 → token 到期时导出独立失效；刷新失败广播两次 | `src/frontend/src/services/api.js` 四套 fetch 管线 | 前端 | 统一请求层，刷新逻辑收敛到一处 |
| P1-18 ✅ | 清理契约只 5/12 页遵守，且路由无导航令牌：`_unsubTheme` 无人读取、chunk 乱序会双页并存 | `src/frontend/src/pages/ComputationalPage.js:440-446`；`src/frontend/src/app/router.js` | 前端 | `_cleanup` 契约写进 lint；`renderCurrent` 加 navToken |
| P1-19 ◐ | 四态组件只被 1/23 页使用；未登录进 `#researcher` 显示字面量假数据（「未命名研究项目」「任务 1」） | `src/frontend/src/components/research/WorkspaceStates.js`；`src/frontend/src/pages/AgentPage.js:234,241-246` | 前端 | 四态铺到所有页面；删假数据 |
| P1-20 ✅ | 首页 CTA 语义错：「开始一个课题」恒显示（`lastProjectId` 全仓无写入点），点进 `#research` 又自动选中第一个项目 | `src/frontend/src/pages/HomePage.js:24-25`；`src/frontend/src/pages/ResearchWorkspace.js:654-659` | 前端 | 写入真实最近项目；无项目时改为「新建」 |
| P1-21 ✅ | 入口缺失：`agent`/`custom-agent`/`asset-collector` 零入边，面包屑对 `#research`/`#asset-collector` 不可点 | `src/frontend/src/app/router.js:52,53,62`；`src/frontend/src/components/TopNav.js:23-47` | 前端 | 补入口与面包屑分支 |
| P1-22 ✅ | 死路：研究类型页 ④「开始研究」无目的页；agent 页「新建研究项目」跳首页；`ComputationalPage` 全文无 `navigateTo` | `src/frontend/src/pages/ResearchTypePage.js:64`；`AgentPage.js:265`；`ComputationalPage.js` | 前端 | 每条漏斗末端都要有下一页 |
| P1-23 ✅ | 7 名以上用户案例：6 屏引导 + 7 次点击才到输入框；准备度四卡对后续无影响 | 构造用户实测；`src/frontend/src/components/Onboarding.js` | 前端/产品 | 引导降到 1 屏；准备度并入对话首问 |
| P1-24 ✅ | 文案：全角括号补充用户可见 64 处（88% 是解释性）、内部工程词外露（uvicorn、CODE_EXECUTION_ENABLED、会话 ID）、About 页价格三档与 Pricing 页四档矛盾 | `src/frontend/src/pages/AgentPage.js:912`；`ComputationalPage.js:109,417`；`AboutPage.js:60-62` vs `PricingPage.js:11-15` | 文案 | 按 r3 术语表与五条硬规则清一轮；价格以在售为准 |

---

## P2（22 条）

| 编号 | 问题 | 证据锚点 | 归属层 |
|---|---|---|---|
| P2-01 | 7 套主题只有暗色完整：非暗主题对 `:root` 147 个 token 缺 71–77，`card` 层 9 个 token 全缺；light 漏 `--chat-bubble-ai` 回退近黑底 | `src/frontend/src/styles/variables.css:175,174`；`components.css:26,3419` | 前端 |
| P2-02 | 字阶 65.5% 的调用是 12–13px；12 页中 9 页主文案 <14px，52 处写死小字（最小 9px） | `--text-sm` 86 次、`--text-xs` 60 次；见 `seat-04-visual.md` §3 | 前端 |
| P2-03 | 阴影双轨（5 档×7 主题 + card 层写死在 `:root`）；提亮/压暗只反转约 70%，全局替换会二次反转 | `variables.css` 阴影 35 条；`--hover-overlay` 与 card 白边不一致 | 前端 |
| P2-04 | 999px 胶囊 8 处均与 `padding 10x20/14x32` 配对，改圆角需同步收 padding；`--gradient-accent` 26 次填充 + `--text-on-accent` 27 次 | `seat-04-visual.md` §5 | 前端 |
| P2-05 | 素材 88,174 B 落地率 12.5%：唯一引用点是 `AssetGallery.js`；噪点与视频均 0B；封面/章节页/空态插画各 0 张 | `seat-05-art.md` §1-5；`src/frontend/public/seed-assets/`（7 文件） | 美术 |
| P2-06 | 6 个 864×486 米色 SVG 是占位海报而非材质：不可平铺、无 alpha、`seal-block` 不满足可换色/9-slice | `seat-05-art.md` §4 | 美术 |
| P2-07 | CodeMirror `lib/codemirror.js` 402KB 未压缩（放 `public/` 永不过 Terser），且并发注入 5 个用不到的主题 CSS | `src/frontend/public/vendor/codemirror/`；`src/frontend/src/utils/codeMirrorLoader.js` | 前端 |
| P2-08 ✅ | `preconnect href="/api"` 无效、0 个 preload；`paper-fiber-real.webp` 82,976B 未被任何页面使用 | `src/frontend/index.html` | 前端 |
| P2-09 ◐ | 模态框关闭不归还焦点；`id="confirm-title"` 硬编码致并发重复 id；仓库内 4 套各写各的遮罩；`role="tab"` 无方向键 | `src/frontend/src/components/ConfirmDialog.js`；`components.css` 4 处 `:focus{outline:none}` | 前端 |
| P2-10 ✅ | 全仓 0 处 `window.onerror`/`unhandledrejection` | `src/frontend/src`（0 命中） | 前端 |
| P2-11 | `ResearchWorkspace.js` 2,424 行 / 100,888 B = 页面模块总量 38%，含 205 行内联 CSS 与 6 阶段状态机 | `src/frontend/src/pages/ResearchWorkspace.js:141-346` | 前端 |
| P2-12 | 0 个 TypeScript + 0 schema 校验，后端字段改名无任何一层拦截；构建不可复现（无 lockfile 约束） | `src/frontend/src`；`src/frontend/package.json` | 前端 |
| P2-13 ✅ | 同一枚举两处 switch（`DiagnosisReport.js:81-87` 三元复写 `shared.js:102/148`），新增枚举会 pill 与正文矛盾；`no_major_issues_found` 原样露给用户 | `src/frontend/src/components/research/DiagnosisReport.js:81-87`；`TaskStream.js:42` | 前端 |
| P2-14 ✅ | 两套错误信封（全局 `{success:false}` vs research `{error:{code,request_id}}`） | `src/backend/middleware/error_handler.py`；`routers/research.py` | 后端 |
| P2-15 ✅ | 中文问号残留 10 处用户可见，其中 3 处属必要确认语义（破坏性/计费） | `seat-06-copy.md` §计数 | 文案 |
| P2-16 ✅ | 品牌句三处重复（「让学术研究，回归思考本身」），两套句式讲同一事实 | `LandingPage.js:45,205`；`AboutPage.js:19` | 文案 |
| P2-17 | 术语未固化：对话 67 : 会话 8 同屏混用；项目 70 : 课题 1；主题名三套（雅黄麻纸/温润新禅意/禅意风） | `ComputationalPage.js:107,123`；`TopNav.js:174-180`；`SettingsPage.js:47-54` | 文案 |
| P2-18 | 研究准备度与学科选择重复采集同一信息，且准备度不影响后续 | `ReadinessPage.js:35-49`；`ResearchTypePage.js:56-68` | 产品 |
| P2-19 ✅ | 三处流程表达并存且步数不一致：副标题「7 步」、步骤轨 8 步、诗笺 | `ResearchWorkspace.js:2122,1345,1372` | 设计 |
| P2-20 ✅ | 落地页 7 个主题换色圆点被误读为学科选择 | 构造用户实测 | 设计 |
| P2-21 | 版权风险：`cnki-downloader`（含 `anti_anti_crawl/`）与 `crawlers/{cnki,wanfang,weipu}` 被默认检索链调用，无授权依据 | `seat-08-server.md` §6 | 产品/法务 |
| P2-22 | `docs/prd/` 三个文件无隐私与数据处理章节 | `docs/prd/` | 产品 |

---

## 已结案（不在上表重复计数）

- 外审专家入口 404（下划线 agentId vs 连字符路由键）—— S0 已修。
- landing 11 个 `.reveal` 区块永久不可见 —— S0 已补 IntersectionObserver。
- 遮罩挂 `body` 锁滚动不清理 —— S0 已加 `_cleanup`。
- 登出不删 `sm_refresh_token`、401 刷新把状态写回已登录 —— S0 已修。
- CodeMirror 从 jsdelivr 拉 9 个资源 —— 已本地化按需加载。

## M2 修订记录（2026-12-04 下午）

纸本主题贯穿全局后，下列条目的视觉面已关闭；功能面仍按原级别跟踪，去 M3 处理。

| 原条目 | 关闭依据 | 仍留什么 |
|---|---|---|
| P1-05 视觉返工 715 行 | `variables.css` 重写为 544 行、双主题、`backdrop-filter` 13→0、999px 7→0、字阶 6 档 | 组件状态矩阵未铺（M3） |
| P1-06 字阶 12px 占 65.5% | 8 页 × 2 主题实测「中文 <14px = 0」 | 12px 仅保留给拉丁与数字 |
| P1-07 对比度不足 | 8 页 × 2 主题实测「<4.5:1 = 0」 | 移动端 390px 未复核 |
| P2-17 主题名三套 | 主题收敛为纸本/墨纸，Onboarding 文案同步 | 术语表仍待全站固化 |
| — | 新发现：`.btn` 无底色露原生 `#F0F0F0`、危险区 tint 不随主题、学科标签紫字 1.9:1、编辑器行号 1.3:1，均已修 | — |

`M2-verify.md` 有逐项证据；`shots-m2/` 有 8 页纸本 + 2 页墨纸截图。

## M3 修订记录（2026-12-04 傍晚）

入口、状态与移动端三项已落地，证据见 `M3-verify.md`。

| 原条目 | 结果 | 依据 |
|---|---|---|
| P0-09 写作工作台无可见入口 | **已关闭** | AgentPage 项目导航「论文版本」可点、写作页 hash `#writing` 可达；本轮另补 `custom-agent` / `asset-collector` 两个零入边路由的入口（准备度页 + 首页工具栏） |
| P1-09 能力可见性倒挂 | **部分关闭** | `ComputationalPage` 包管理失败改为「需后端启用 CODE_EXECUTION_ENABLED」中文说明；「运行」按键的开关仍待后端下发能力表 |
| P1-06 字阶 | **移动端已补** | 390px 23 路由扫描：中文 <14px = 0；登录页 3 处 11.8–13.1px 已改 `var(--text-sm)` |
| 新增 | 8 个 Agent 路由未登录可直入 | 已加门禁卡，记录 `sm_after_login`，登录后回到原路由 |
| 新增 | 390px 顶部导航撑宽 67px，22/23 页横向滚动 | `layout.css` ≤430px 规则；复测 0 页溢出 |
| 新增 | 工作区 8 步流程无导航 | 步骤条改按钮 + 锚点滚动 + header「下一步」（只导航不执行，避免误触收费任务） |
| 新增 | 四态仅工作区有 | 断网 11 页均有顶部横幅；工作区四态（未登录/401/断网/慢网）逐一实测通过 |

「上传入口缺失」已在 M2 复核撤销（`DocumentUpload.js:80-84` 本就存在），不再单列。

## M4 修订记录（2026-12-04 晚间）

P0-05 经代码级复核后**主场指控不成立**，改判为 P1-14；同时修复了复核中发现的真实缺陷。证据见 `M4-verify.md`。

| 原条目 | 结果 | 依据 |
|---|---|---|
| P0-05 跨用户/跨项目串档 | **撤销（改判 P1-14）** | 用户正文走 research 域栈：`research/retrieval_service.py:334` `search()` 先 `ownership.require_version`，块表带 `owner_id`(`models.py:131`)/`project_id`(`:130`)；`academic_resources` 的写入方只有 `scripts/ingest_local_papers.py:356`、`scheduler/tasks.py:67,155`（公共语料摄取），`upload_document` 不写该表也不写 Chroma |
| P1-14 公共语料元数据串合（新增） | **已修复** | `services/rag_service.py:96-103` 双向子串匹配（`BERT` 命中「BERT 改进方法」）改为 `normalize_title()` 精确比对；新增 `tests/test_rag_title_match.py` 3 用例 |
| 新增回归 | 已补 | `tests/test_research_r2/test_cross_user_search.py` 3 用例：B 用 A 的 `document_id` 检索 404、B 检索不到 A 的独有词、B 用 A 的 `version_id` 检索 404 |
| 新增遗留 | 不改 | ① 用户正文不参与 Agent 对话检索（产品设计缺口，建议写进 PRD v2.0 非目标）② 旧 RAG 栈单集合无学科外键 ③ `build_context` 超时静默置空（FR-15 范围） |

验证：`pytest tests/test_research_r2/test_cross_user_search.py tests/test_rag_title_match.py -q` → 6 passed；
`pytest src/backend/tests -q` 见 `M4-verify.md` 第四节。

## M6b 修订记录（2026-12-05 凌晨，P0 清零）

| 编号 | 状态 | 证据 |
|---|---|---|
| P0-03 | ✅ 关闭 | 新增 `src/backend/research/source_lookup.py`，启动时注册 `doi`（Crossref）适配器；`install_default_adapters()` 幂等、可 `SOURCE_LOOKUP_ENABLED=false` 关闭；`evidence_service.resolve_citations` 不再恒 unresolved。测试 `test_research_r1/test_source_lookup.py` 6 项（含「自由文本不发请求」「上游 502 只降级不 500」）；`pytest test_research_r1` 168 passed |
| P0-04 | ✅ 关闭 | 新增 `src/backend/services/material_level.py`（full_text/abstract/metadata + `MIN_FOR_CLAIM=full_text` + 固定免责句），`rag_service` 三处接入并在上下文行标 `〈摘要〉`；测试 `test_rag_material_level.py` 11 项。顺带修 `build_context` 里 `year/citations` 为 int 时 `", ".join` 抛 TypeError 导致 RAG 上下文静默丢失 |
| P0-07 | ✅ 关闭 | `_cors_headers()` 改复用 `settings.CORS_ORIGINS` 白名单，未命中不回 CORS 头、异常 fail-closed；测试 `test_middleware/test_error_redaction.py` 7 项（含生产 4xx 保留原文、白名单回显 + `Vary: Origin`） |
| P0-11 | ✅ 关闭（口径侧） | 产品代码中「本地优先/数据不出机器」命中 0（仅注释与 About 新章的正常表述）；About 页新增「数据与隐私」5 行事实表（存储位置/模型调用/引用核对/删除/本地部署）；页脚 12 个 `href="#"` 死链 → 10 个真实入口，`grep 'href: .#.'` = 0 |
| P1-27 ✅ | M8 关闭 | 关于页价格表原为 3 档（免费/¥39/企业）与真实商品目录 4 档（¥4.99 / ¥19.99 / ¥39.9 / ¥59.9）不一致，已按 `src/backend/services/entitlement_service.py:34-59` 对齐；年付 8 折文案已删（后端无年付商品） |
| P1-28 ✅ | M8 关闭 | `/knowledge/*` 前端 0 调用但仍有成本敞口（已鉴权）；存废待定：迁移到 research 域或下线 |

## M8 修订记录（2026-12-05 凌晨）

| 编号 | 处置 | 证据 |
|---|---|---|
| P1-28 **关闭** | `routers/knowledge.py` 及其注册、限流成本表、测试一并删除；多源检索改由研究域 `POST /research/projects/{id}/sources/discover` 暴露：先 `require_project`（跨用户 404）再发外部请求、结果归一化去重、每条带 FR-06 四字段、只读不落库、参数边界先于外部调用 | `src/backend/research/source_discovery.py`（新增）；`test_source_discovery.py` **13 passed**（含「不属于你时外部源一次都没打」）；OpenAPI `knowledge=[]` |
| P1-27 **关闭** | 价格收敛到后端 `PRODUCTS`：前端 `config/catalog.js` 读 `GET /payment/packages`，失败用兜底值；Pricing 与 About 共用 `loadPlanPrices()`；新增守卫用例把前端兜底值与后端金额绑死 | `src/frontend/src/config/catalog.js`；`test_payment_catalog.py` **3 passed**；浏览器实测后端 ¥45 → 两页都显示 ¥45/30天，断网回落到 ¥39.9/30天 |
| 错误文案可达性 | 抽查：`err.message` 传播点 **37 处**、catch 内用固定文案覆盖 **0 处**、空 catch **9 处**（全为 localStorage/focus/监听器扇出，无静默失败） | `M8-verify.md` 第三节 |
| 新增 P1-29 | 39 处非空 catch 的归宿未审计（哪些该 toast、哪些该静默、哪些该上报）；本轮不硬修 | 需专门一轮 |
| P1-30 → **M9 关闭** | `discover` 端点已就绪但界面无来源区；M9 补「来源与证据」卡片 + 步骤条 8→9 步，可检索、可逐条存为来源、已保存列表实时回显 | `M9-verify.md`；`#rw-sec-sources` 实测 9 步 / 1→2 条 / 中文 <14px = 0 / 控制台 0 error |

回归：`pytest test_routers test_research_r2 test_payment_catalog -q` → **133 passed, 1 skipped**（128s）；`npm run build:frontend` 成功。

## M7 修订记录（2026-12-05 凌晨）

| 编号 | 处置 | 证据 |
|---|---|---|
| P0-12 **半关闭** | 失败不再是一句「模型不可用」：七类分类（quota/timeout/circuit/auth/network/empty/unknown）各有不同用户动作；`auth` 明确标「重试无效」；`quota` 与 `timeout` 分开（两者重试后果相反）；熔断打开时优先报 `circuit` 并给冷却秒数 | `src/backend/research/model_failures.py`（新增）；`classify()` / `to_message()` / `to_details()`；`test_model_failures.py` **18 passed** |
| P0-12 文案 | 对外 503 文案不再含异常类名、供应商域名、模型名；`details` 白名单只放 `reason/label/advice/retry_after_seconds` | `src/backend/research/runtime.py` `_model_unavailable_error()`；`grep httpx\|deepseek.com` 在 message 断言中为 0 |
| P0-12 可观测 | `/api/v1/health` 新增 `model_circuit`（state/failure_count/retry_after_seconds）；能力面板在熔断时给 `DEGRADED` +「冷却结束后自动恢复，无需操作」+ `probe=circuit` | `src/backend/app.py`；`src/backend/research/capabilities.py`；`CircuitBreaker.snapshot()` |
| P0-12 前端 | `ApiError` 优先使用服务端 `details.label + advice`，不再靠错误码猜；构建产物已含该分支 | `src/frontend/src/services/api.js:45-48`；`dist/assets/index-C_DnVkBJ.js` |
| 仍开放 | 多供应商 / 多降级路径（需新凭证与商务决策）；按供应商分别记熔断与 quota 文案 | 见 `M7-verify.md` 第六节 |
| P1-27 ✅ | 价格两处漂移：`PricingPage.js` 与 `AboutPage.js` 各写一份价格表（M6b 已对齐后端真实商品，仍是两份数据） | 建议后端返回商品目录、前端只渲染 |
| P1-28 ✅ | `/api/v1/knowledge/*` 三端点已删除，能力改由 `POST /research/projects/{id}/sources/discover` 暴露（带所有权 + 证据等级） | `grep -rn "knowledge/" src/frontend/src --include=*.js` = 0 |

回归：`pytest test_research_r1 test_research_r2 test_routers test_middleware -q` → **328 passed, 1 skipped**（123s）；`npm run build:frontend` 成功。

## M6 修订记录（2026-12-05 凌晨）

| 变更 | 内容 | 证据 |
|---|---|---|
| P0-06 **关闭** | 知识库三个端点补齐 `Depends(get_current_user)`：此前匿名即可驱动对 5 个外部学术源的并发扇出；M5 已删 `api/proxy.js`，至此「开放转发 + 开放扇出」两半都收掉 | `src/backend/routers/knowledge.py`；`test_knowledge.py` 5 项（匿名 401 ×3 + refresh 401 + 登录 200）；`pytest src/backend/tests/test_routers` → 59 passed |
| P0-10 **关闭** | 论文工作台 ✕ 被顶出视口：overlay 居中 + 卡片无高度上限（内容 1367px / 视口 900px）⇒ ✕ 落到 top:-218px；改为顶部对齐 + 卡片内滚动 + header 常驻 | `PaperWorkbenchDialog.js`（`paper-wb-overlay` + `.paper-wb-body`）、`components.css`；实测 ✕ top **-218 → 40**，点 ✕ 可关闭 |
| 新增观察 | `/api/v1/knowledge/*` 在 `src/frontend` 里 **0 调用**（唯一引用是不参与构建的 `prototypes/interactive-prototype.html`），与 PRD FR-06 在研究域的实现重叠，存废待定 | `grep -rn "knowledge/" src/frontend/src --include=*.js` = 0；`M6-verify.md` 第五节 |

## M5 修订记录（2026-12-04 深夜）

| 编号 | 处置 | 证据 |
|---|---|---|
| 新增 P1-25 | **图表能力整块缺失**：`/api/v1/research/charts` 路由、图表服务、渲染器都不存在，前端也没有图表入口；而 `R2_DELIVERY.md:56`、`R2_INTERFACE_SPEC.md:101` 声明该契约已交付，`scripts/research_e2e.mjs:239` 还把开关硬注入 `true` | 全仓 `grep scatter_density` 只命中 `models/enums.py`；`config.py:138` `ENABLE_VERIFIED_CHARTS=False`；E2E 第 15 阶段先 404，补端点后 503；闸门开关已改 `false` |
| 新增 P1-26 | **六个端到端断言与代码不一致**（密码模式文案、能力 pill 文案、能力面板 aria-label、头部 loading 态、图表面板整段）：`dist/` 长期缺失导致浏览器段从未执行，`HEAD` 里就已对不上 | `research_e2e.mjs:915` `getByText('+ 使用密码登录')` vs `AuthPage.js:29`；`rw-chart-panel` 在 `src/frontend` 0 命中 |
| P0-08 | **readyz 已修**（四项可判定检查），备份项仍开放 | `src/backend/core/readiness.py`；`python tmp/m5/readyz-check.py` → VERDICT PASS；`test_release_chain.py` 11 passed |
| 新增 P0-15 | 开放代理 `api/proxy.js`（转发任意请求头 + 未校验 `__p` 拼接 + ngrok 兜底）**已删除** | `api/proxy.js` 已不存在；`vercel.json` rewrite 不再排除 `proxy$`；`test_open_proxy_function_is_gone` |
| 新增 P1-16 | `validate_production()` 在托管环境漏配 `ENVIRONMENT` 时整组校验被静默跳过 | 已由 readyz `config` 项断言；`test_config_check_flags_hosted_environment_without_production` |
| 新增 P1-17 | 健康巡检三步全 `continue-on-error`，其中一步检查已下线的 Railway | `production-health.yml` 重写，`test_production_health_can_actually_fail` |
| 新增 P2-18 | `scripts/point_backend.py` 可把生产链退回隧道且无提示 | 默认 `SystemExit`，需 `--force-legacy-tunnel`；`test_point_backend_refuses_legacy_topology_by_default` |
| 关闭 | 「发布不可复现」的一半：本机 `npm ci` + `npm run build:frontend` 已能产出可验证的 `dist/`；E2E 契约用例不再误报 exit 2 | `dist/assets/index-CEBVUPd6.js`；`test_e2e_contract.py` 浏览器用例 skipped |

## M9 修订记录（2026-12-05 凌晨）

| 编号 | 处置 | 证据 |
|---|---|---|
| P1-30 **关闭** | 工作区新增「来源与证据」卡片（`#rw-sec-sources`）：`GET /projects/{id}/sources` + `POST .../sources/discover` + `POST .../sources` 三个端点接到界面；可检索外部源、逐条「存为来源」、已保存列表回显；步骤条 8→**9** 步（「来源」插在「上传」与「确认范围」之间），诗笺用 `POEM_BY_STEP` 显式映射避免错位 | `src/backend/research/evidence_service.py`（`list_sources`）；`ResearchWorkspace.js`；`M9-verify.md` |
| 修真实 bug ×2 | ① `button(label, {onClick})` 第二参必须是对象，按位置传函数会让按钮渲染出来但不绑事件；② `ResearchWorkspace()` 末尾 `els = {…}` 整体重赋（`:2653`）覆盖了建卡时写入的 `els.sourceResults`，`renderSources()` 在首行静默 return，面板成空壳 | `M9-verify.md` 第四节 |
| 回归 | `pytest test_routers test_research_r2 -q` → **130 passed, 1 skipped**（124s）；`npm run build:frontend` → `dist/assets/index-CgIReeVS.js` | 本轮 |
| 仍未做 | 来源详情抽屉、批量采纳、`limit` 分页；诊断侧引用尚未读项目来源列表（「来源 → 论断」闭环留 M3 剩余项） | `M9-verify.md` 第六节 |

## M10 修订记录（2026-12-05 上午）

| 编号 | 处置 | 证据 |
|---|---|---|
| 「引用不可读」**关闭** | 诊断项新增 `source_links / citation_anchors / unmatched_citations / source_gap`：从 `quote/problem/reason` 抽 DOI 与作者-年份，与项目来源对账；界面把 `shortId` 灰胶囊换成「项目来源（N）」条目 + 粒度胶囊，对不上时显示「引用的文献不在项目来源里」 | `src/backend/research/claim_links.py`（新增）；`contracts.py`；`task_service.py:list_findings`；`FindingCard.js`；`DiagnosisReport.js`；`M10-verify.md` |
| 修真实 bug ×3 | ① 建测试种子时 `research_findings.version_id` 外键要求先有 `Document`+`DocumentVersion`，而两表互指成环，必须 `flush` 两次再回填 `current_version_id`；② `Document.project_id` 需先 flush 项目；③ `FindingRow.task_id` 需先 flush 任务 | `src/backend/tests/test_research_r2/test_claim_links.py` |
| 报告头部 | 「带文献引用的诊断 N 条，其中 M 条对上了项目来源，K 条引用的文献不在项目来源里」 | `DiagnosisReport.js`；`tmp/m10/shots/links-panel.png` |
| 回归 | `pytest test_routers test_research_r2 test_research_r1` → **334 passed, 1 skipped**（153s）；`npm run build:frontend` → `/assets/index-DD098j7H.js` | 本轮 |
| 仍未做 | `source_links` 不进 `get_task`/导出；来源详情抽屉；同作者同年多篇会留 `unmatched` 而非误配 | `M10-verify.md` 第六节 |

## M11 修订记录（2026-12-05 上午）

| 编号 | 处置 | 证据 |
|---|---|---|
| 「导出丢依据」**关闭** | `export_service._diagnosis_section` 接上 `claim_links` 与 `evidence_service.list_sources`：命中写「依据：标题（作者，年）［粒度］」，缺口写「依据：引用的文献不在项目来源里（锚点）」，段尾加来源对账一行与资料口径说明 | `src/backend/research/export_service.py`；`M11-verify.md` |
| 修真实 bug | `DocumentVersion` 无 `project_id`（在 `Document` 上），首版 `version.project_id` 会 `AttributeError`；改为 `db.get(Document, version.document_id).project_id`，取不到时降级为空来源列表 | `test_export_source_links.py` |
| 新增测试 | `test_research_r2/test_export_source_links.py` 3 例（命中 / 缺口 / 格式化） | 3 passed |
| 回归 | `pytest test_routers test_research_r1 test_research_r2` → **337 passed, 1 skipped**（48m21s） | 本轮 |
| 仍未做 | `TaskSnapshot` 不带 `source_links`（冻结契约，需改 contracts 与前端类型）；导出每诊断最多列 3 条来源 | `M11-verify.md` 第五节 |

## M12 修订记录（2026-12-05 上午）

| 编号 | 处置 | 证据 |
|---|---|---|
| P1-21 **关闭** | 面包屑改 `<button class="crumb-link">` + 显式监听（原 `createElement('a', {onClick})` 不生效）；补 `research / asset-collector / about` 三个分支 | 浏览器实测：`.breadcrumb a` = 0，点「首页」→ `#homepage`，research 页 `current=研究工作区` |
| P1-22 **关闭** | Agent 页新建项目改去 `#research`；研究类型页补「先做准备度评估」；计算页结果后补「拿去写作 / 回研究工作区」 | `tmp/m12/nav-check.mjs`：三个跳转全部命中 |
| P1-20 **关闭（前端侧）** | 无最近项目时 CTA 文案改「新建一个课题」，进工作区写 `sm_intent='new-project'`，`loadProjects` 据此不自动选中首个项目并聚焦新建输入框 | 落地后 `listItems=0`、`focused=rw-input`、`sm_intent` 已消费 |
| P1-19 **部分** | 「未命名研究项目」→「未填写研究议题」；四态仍未铺满全站 | 代码级 |
| 修真实 bug ×2 | ① `createElement` 不绑定 `onClick`（`a` 也无 `href`），导致"能看不能点"；② `loadProjects` 是模块级函数，`page` 只存在于页面工厂内，第一版 `page.querySelector` 抛 `ReferenceError` 且静默失效，改用 `els.root` | `M12-verify.md` 第二节 |
| 仍未做 | P1-09 计算页能力开关（按钮仍可点，仅执行时报"暂未开放"）；移动端无面包屑替代导航 | `M12-verify.md` 第四节 |

## M13 修订记录（2026-12-05 上午）

| 编号 | 处置 | 证据 |
|---|---|---|
| P1-17 **关闭** | 新增 `_fetchWithAuthRetry(url, init, path)`：401 → `_tryRefreshToken()` → 带新 token 重试一次；`request()` 与 `download()` 共用同一条路径（`download()` 原来自己拼 Authorization、自己抛错，token 到期时导出单独失效）；终态 401 统一走 `_clearAuthState()` + 单次 `emitGlobalError` | `src/frontend/src/services/api.js`；实测：`401 → refresh 1 次 → 200`，返回 `filename=report.docx`、`bytes=15`，`sm_token` 由 `old-token` 换为 `new-token` |
| P1-18 **关闭** | `store.js` 加 `navToken: 0`；`router.js` 每次 `renderCurrent` 自增并作为 `props.navToken` 传给页面工厂；`_cleanup` 允许返回 Promise（`then/catch` 兜底，异常不外溢）；新增 `src/frontend/src/utils/navGuard.js`（`captureNavToken/isStale`）；`ResearchWorkspace.loadProjects` 在 `await` 后与 `finally` 各判一次 `isStale` | 实测切页后 `navToken 2 → 3`，`currentPage=homepage`；`node --check` 5 文件通过 |
| 新发现并修复 P1-32 | 登录流程用 `localStorage.setItem('sm_token', raw)` 写裸 token，而 `store.js` 的 `watch('auth')` 用 `storage.set` 写 `JSON.stringify`，`storage.get` 用 `JSON.parse` 读 → 裸 token 解析失败返回 null，刷新页面后 `state.auth.isAuthenticated=false`，界面误判「未登录」而请求仍带有效 token | 实测：裸 token 刷新后 `isAuth=false`；修法 `storage.get` 对 `JSON.parse` 失败的值回退为原始字符串，复测 `isAuth=true, token=rawabc` |
| 回归 | `npm run build:frontend` → `/assets/index-CFQIlvzG.js`；23 路由 sweep 全 OK、无 404、`external-reviewer` 入口正常 | 本轮 |
| 仍未做 | 其余前端 P1（P1-16 CSS 分包、P1-19 四态全覆盖、P1-23 引导降级、P1-24 文案清理）与 P2 批次 | `M13-verify.md` 第五节 |

## M14 修订记录（2026-12-05 上午）

| 编号 | 处置 | 证据 |
|---|---|---|
| P1-24 **关闭** | 27 处用户可见解释性括号改写：`pro（更充分）/flash（更快）` 统一为「深读/速览」、`（finding_ids = 已选项）` 改「按已勾选的问题创建修改任务」、导出格式改「Markdown · .md」、诊断目标/维度改「· 必填」「· 至少选一项」；Auth/Settings/Writing/About/ProjectList/DataNotePanel/PaperWorkbenchDialog/DocumentUpload 同步去括号 | 浏览器实测：`#homepage`/`#readiness`/`#about`/`#auth` 解释性括号 **0**；`#computational` 仅剩代码样例内 2 处 |
| P1-09 **关闭** | 计算页初始化探测 `/api/v1/code-execution/packages`，`403/404/501/503` 即 `runBtn.disabled=true` + `.computational-cap-note`「代码执行当前未开放，运行按钮已停用。需要时联系管理员开启。」 | 实测 501 响应下 `runDisabled=true`、note 文案命中 |
| 工程词外露 | `AgentPage.js` 的 `uvicorn app:app --reload` 命令整句删除改「服务暂时连不上，请稍后重试。」；`ComputationalPage.js` 的 `CODE_EXECUTION_ENABLED` 改「包管理能力当前未开启，请联系管理员。」 | `grep -rn "uvicorn|CODE_EXECUTION_ENABLED" src/frontend/src` → 0 |
| 回归 | `npm run build:frontend` → `/assets/index-CE_dRBI4.js`；23 路由 sweep 全 OK；`api-check.mjs` 401→refresh→200 与 `navToken` 均正常 | 本轮 |
| 仍未做 | P1-16 CSS 分包、P1-19 四态全覆盖、P1-23 引导 6 屏→1 屏；P2 批次 22 条 | `M14-verify.md` 第四节 |

## M15 修订记录（2026-12-05 上午）

| 编号 | 处置 | 证据 |
|---|---|---|
| P1-01 **关闭** | 注入预算从「3 条 × 200 字」改为「5 条 × 400 字」：`agent_service.py:617` 取消 `min(3, …)` 硬顶；`rag_service` 摘要行改按 `settings.RAG_SNIPPET_CHARS`（默认 400，下限 120）截断，前缀「摘要（节选）：」并显式省略号 | `src/backend/config.py`（新增 `RAG_SNIPPET_CHARS`）；`test_rag_snippet_budget.py` 4 passed |
| 回归 | `pytest test_rag_material_level test_rag_title_match` → 11 passed；`ruff check` 三文件通过 | 本轮 |
| 仍未做 | P1-02 两套检索栈互通（需数据模型决策，约 2 人日）、P1-05 长文 partial 覆盖率告知、P1-16 CSS 分包、P1-19 四态全覆盖、P1-23 引导降级、P2 22 条 | `M15-verify.md` 第五节 |

## M16 小修（2026-12-05 上午）

| 编号 | 处置 | 证据 |
|---|---|---|
| P2-13 **关闭** | 删除 `store.state.cnkiResults` 及其 watch：全仓仅定义 + 持久化两处，无任何读写点（`grep -rn cnkiResults src/frontend/src` 修前 2 命中/修后 0） | `src/frontend/src/app/store.js` |
| 回归 | `npm run build:frontend` → `/assets/index-J2X7GsuH.js`；23 路由 sweep 全 OK | 本轮 |

## M17 修订记录（2026-12-05 下午）

| 编号 | 变更 | 证据 |
| --- | --- | --- |
| P1-05 | ✅ 关闭：partial 现在给出「差多少 / 为什么 / 怎么办」 | `task_runner._partial_reason`、`DiagnosisReport` partial 分支、`test_partial_reason.py` 9 passed |
| P1-16 | ❌ 评估后不做：手工拆 + media 延迟会让首帧布局抖动，已回退单文件 | `M17-verify.md` 第二节、A/B 差异表、`styles/legacy/` |
| P1-33 | 新增：首屏 CSS 142 KB 需构建期 code-split / 去未使用 CSS，不可手工拆 | `M17-verify.md` 第二节结论 |
| — | 过程事故：用 `git show HEAD:` 重建样式表冲掉未提交改动，已用拆分前构建产物恢复并 A/B 验证一致 | `original-bundle.css`、A/B 0 差异 |

## M18 修订记录（2026-12-05 傍晚）

| 编号 | 变更 | 证据 |
| --- | --- | --- |
| P1-23 | ✅ 关闭：引导 6 屏 → 1 屏，到输入框点击数 7 → 2 | `Onboarding.js` STEPS 单屏、`tmp/m18/onboarding.png`、Playwright 断言 |
| P2-15 | ✅ 关闭：4 处提示性问句改陈述，破坏性确认保留 | 三页 `innerText` 问号 0 |
| P2-16 | ✅ 关闭：页脚品牌句改写，与 H1 / About 分工 | `LandingPage.js` 页脚 |
| P2-09 | ◐ 部分关闭：确认框归还焦点 + 标题 id 唯一；四套遮罩统一与 tab 方向键未做 | `ConfirmDialog.js` |
| — | 遗留：全站仍有 3 处问号，均为破坏性/计费确认，保留 | `grep -rn "？" src/frontend/src` |

## M19 修订记录（2026-12-05 傍晚，交付前）

| 项 | 状态 | 证据 |
|---|---|---|
| P2-14 错误信封归一 | 关闭 | `src/frontend/src/services/errorEnvelope.js` + `api.js` 三处 fetch 统一归一 |
| P2-10 全局错误钩子 | 关闭 | `src/frontend/src/utils/globalErrors.js` + `api.js` 转发 `app:error`；`window.__smErrors` 留存 50 条 |
| P2-08 preconnect | 关闭 | `index.html` 删除自指 preconnect |
| P1-14 前端冒烟 | 关闭 | `scripts/smoke.mjs` + `npm run test:smoke`，9 页 + 3 个 390px 全过 |
| P2-20 首屏主题开关 | 关闭 | `LandingPage.js` 导航新增纸本/墨纸切换 |
| P2-19 步骤条阶段指示 | 关闭 | `ResearchWorkspace.js` 的 `STEP_PHASES` 四段指示（9 锚点保留） |
| P1-03 依据可展开 | 关闭 | `FindingCard.js` 药丸改按钮 + `.rw-ref-full` 展开块 |
| P2-22 PRD 隐私章 | 已存在 | `docs/prd/ScholarMind_PRD_v2.0.md:225` §9 |
| P1-12 / P1-06 / P1-11 / P2-21 | 未做 | 见 `M19-verify.md` §二，各附原因与建议 |
