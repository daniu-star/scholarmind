# 03-copy.md — 文案审查（Copy Lead）

全站把能力清单当价值主张：首屏讲技术栈，不讲用户拿到什么。更硬的是与事实冲突的数字和承诺——5/6/13 个 Agent、4/5 个学科、About 页凭空多出的免费档、后端跑不通的素材收集师。处理顺序为先灭火，再换首屏，最后收敛术语。

## 问题清单

| 级别 | 原文（截断 30 字） | 位置 | 问题 | 替换文案 |
|---|---|---|---|---|
| P0 | 学术研究全流程赋能 | `HomePage.js:75` | 命中 00-facts §7 禁用词「赋能」 | 从选题到定稿，六个环节 |
| P0 | 13 Agent 协作循环精炼 | `LandingPage.js:192` | Agent 数四套并存：13 在此、6 在 `LandingPage.js:143-148`、5 在 `HomePage.js:79` 与 `AboutPage.js:38`、8 在 `constants.js:14-102` | 6 位 Agent，13 步流程 |
| P0 | 找纸纹、纹样、底图，标注来源与许可 | `HomePage.js:118` | 承诺的功能不可用：`prompt_builder.py:116` 的 VALID_AGENTS 不含 asset_collector，`agent_service.py:206` 直接报未知类型 | 修复前不露出；恢复后写「整理你选的图，标明来源」 |
| P0 | 免费试用 ¥0 / 从个人到企业 | `AboutPage.js:61` | 价格页四档全付费，无免费档与企业档；About 自列价格与价格页构成双源，`AboutPage.js:80` 自己已声明「以价格页为准」 | 删免费档与自列价格，只留「4 档套餐，见价格页」 |
| P0 | 让学术研究，回归思考本身 | `LandingPage.js:57` | 首屏主标题是抽象口号，没回答「这是什么工具」；`AboutPage.js:20` 逐字复用 | 见「首屏方案」 |
| P0 | 融合 RAG 知识检索、多 Agent 协作与学科化研究流程… | `LandingPage.js:58` | 三个内部术语堆叠，用户无法解码；收尾「陪你…每一步」为自嗨 | 见「首屏方案」 |
| P0 | 选择你的学科，开启研究之旅 | `LandingPage.js:210` | 下方只有 4 张学科卡（`LandingPage.js:213-216`），`AboutPage.js:40` 却写「五大学科」 | 选学科，进入对应流程 |
| P1 | RAG 知识检索，让每一句话都有据可依 | `LandingPage.js:119` | 「让每一…」是禁用项「让每一个」的变体；与首屏副标题重复同一承诺 | 每句都能点回原文 |
| P1 | 多 Agent 协作，专业分工各司其职 | `LandingPage.js:136` | 「专业分工」与「各司其职」同义反复 | 六个环节，一位 Agent 一岗 |
| P1 | 按 9 个维度给出审稿意见…修改进 diff | `LandingPage.js:162` | 中文界面裸用英文 diff；「每条说明理由」与「逐条」重复 | 修改前后对照，逐条采纳或拒绝 |
| P1 | 四大引擎驱动学术研究的全流程智能化 | `AboutPage.js:35` | 引擎、全流程、智能化三个词空转，零信息量 | 查、写、审、改，四件事 |
| P1 | 选择上方学科 → 研究类型 → 准备度评估… | `HomePage.js:100` | 把页面顺序复述一遍；「上方」绑定布局，改版即失效 | 先选学科，再定研究类型 |
| P1 | 上传审稿 · 一键生成 · Pipeline 驱动 | `HomePage.js:125` | Pipeline 是工程词；三个动作用点并列且无主语 | 上传旧稿 / 生成新稿 / 按流程改稿 |
| P2 | 先确定研究阶段，后面只看对应的建议 | `ReadinessPage.js:35` | 「后面只看」承诺了未实现的过滤；4 档（`ReadinessPage.js:8-11`）与 3 档（`constants.js:121-125`）两套模型并存 | 先确认你在哪一步，再从那里开始 |
| P2 | 产品使用 / 了解更多 | `LandingPage.js:27` | 名词短语与空指向动词当 CTA，点击后无预期 | 开始研究 / 看它怎么工作 |

## 术语表

| 概念 | 唯一叫法 | 出现过的别名 |
|---|---|---|
| 登录后的主界面 | 工作台 | 首页（`TopNav.js:20`）、ScholarMind · 工作台（`router.js:67`）、回到工作台（`App.js:38`） |
| 论文写作模块 | 写作工作台 | 论文工作台（`HomePage.js:124`、`LandingPage.js:271`、`PaperWorkbenchDialog.js:48`）；点进去标题却是写作工作台（`WritingWorkspace.js:56`） |
| 上传与诊断模块 | 研究工作区 | 工作区（`ResearchWorkspace.js:2437`、`WorkspaceStates.js:1`）；研究空间为文档说法，代码零命中 |
| 视觉素材 | 素材 | 图片素材（`AssetGallery.js:89`）、纸纹/纹样/底图（`HomePage.js:118`）、资源为文档说法，代码零命中 |
| 对话角色 | Agent | AI 助手（`ReadinessPage.js:74`）、智能体（`router.js:76`）、助手（`ReadinessPage.js:89`） |
| 研究步骤判断 | 研究准备度 | 准备度（`ReadinessPage.js:43`）、研究阶段（`ReadinessPage.js:35`）；研究类型是另一概念（`ReadinessPage.js:41`） |
| 模型档位 | Flash / Pro | Flash 模型（`PricingPage.js:13`）、Pro 模型（`PricingPage.js:16`）、Pro 深度模型（`AboutPage.js:89`） |
| 论文评审 | 外审 | 多轮审稿（`LandingPage.js:160`）、循环审稿（`AboutPage.js:41`）；审查员是另一个 Agent（`constants.js:7`），两者同读作 reviewer |
| 产品自我定位 | 学术研究工作台 | 智能学术研究平台（`AboutPage.js:18`）、智能学术研究助手（`HomePage.js:146`、`SettingsPage.js:170`） |

## 首屏方案

现在：h1「让学术研究，回归思考本身」，副标题罗列 RAG、多 Agent、学科化研究流程，收尾「陪你从选题到成文，每一步都有据可依」。首屏三个可点元素并列（开始使用、了解更多、主题切换），没有说清产品做什么、与通用对话工具有何差别、依据在哪里。

应该：把全站唯一可验证的差异——结论能回到原文——提到第一行，技术栈退到第二屏；首屏只留一个主 CTA，主题切换移到导航。这句主张的现成素材就在页脚：`LandingPage.js:265`「选题、取证、写作、外审，一条能回到原文的研究流程」是全页信息密度最高的一句，被放在了最不该放的位置。

主标题：从选题到定稿，每句都有出处

副标题：选题、综述、写作、审稿由六位 Agent 分工，每条结论标出依据
