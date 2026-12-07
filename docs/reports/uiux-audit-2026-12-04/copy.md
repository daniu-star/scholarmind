# ScholarMind 文案审计与「电影化克制语气」规范

> 审计人：文案打磨师 · 2026-12-04
> 范围：`src/frontend/src/pages/*.js`、`src/frontend/src/components/**`、`src/frontend/src/utils/constants.js`、`src/frontend/src/services/*.js`、`src/frontend/index.html`
> 方法：grep 抽取全部中文字符串 + 逐页读渲染上下文（确认按钮/空态/错误态位置），再判定类型与严重度。
> 本文件只做诊断与改写，**不改任何 src/ 代码**。

严重度定义：
- **P0**：直接损害信任或专业感（元话语泄漏、绝对化承诺、问句当标题、自我介绍开场、价格/数字自相矛盾）。
- **P1**：啰嗦、重复、命名漂移，用户会皱眉但能忍。
- **P2**：可读性打磨，逐条清。

---

## 1 问题清单（原文 / file:line / 类型 / 严重度 / 建议改写 / 理由）

### 1.1 LandingPage（`src/frontend/src/pages/LandingPage.js`）

| 原文 | file:line | 类型 | 严重度 | 建议改写 | 理由 |
|---|---|---|---|---|---|
| 融入 RAG 知识检索、多 Agent 协作与学科化研究流程，陪你从选题到成文，每一步都有据可依。 | `src/frontend/src/pages/LandingPage.js:47` | 营销堆砌 + 拟人 | P1 | 检索、协作、写作在同一条流程里完成。 | "陪你"是拟人，"融合……流程"是技术自述，用户读不到收益。 |
| 接入 CNKI、WoS、Scopus、PubMed 等学术数据库，基于向量检索为你的研究提供精准文献支撑，杜绝幻觉与空谈。 | `src/frontend/src/pages/LandingPage.js:89` | 形容词堆砌 + 绝对化承诺 | **P0** | 可检索 CNKI、WoS、Scopus、PubMed，每条结论标注来源。 | "精准"是形容词，"杜绝幻觉"是不可证的绝对承诺，属合规风险。 |
| RAG 知识检索，让每一句话都有据可依 | `src/frontend/src/pages/LandingPage.js:87` | 同义重复 + 过度承诺 | P1 | 文献可追溯 | "每一句话"绝对化；且"有据可依"在本页出现 3 次（:47 / :87 / HomePage:66）。 |
| 让学术研究，回归思考本身 | `src/frontend/src/pages/LandingPage.js:45` | 品牌句 | 保留 | 保留（作为 hero 唯一一句） | 这是全站最好的一句，问题在于 :205 又抄了一遍。 |
| 让学术研究，回归思考本身。智能学术研究助手，为科研工作者提供全流程支持。 | `src/frontend/src/pages/LandingPage.js:205` | 同句二次渲染 | P1 | 删副句，只留机构名 + 备案 | hero 已说过，footer 再说不增加信息，只显得词穷。 |
| 多 Agent 协作，专业分工各司其职 | `src/frontend/src/pages/LandingPage.js:104` | 同义重复 | P2 | 六个环节，各有一个 Agent | "专业分工"与"各司其职"是同一件事说两遍。 |
| 循环审稿优化，打磨至顶刊水平 | `src/frontend/src/pages/LandingPage.js:128` | 绝对化承诺 | **P0** | 多轮审稿与修改 | "顶刊水平"是不可承担的结果承诺。 |
| 基于 9 维度量化评分驱动，7-13 Agent 多轮循环精炼论文，直至达到 CSSCI 顶刊发表水平。 | `src/frontend/src/pages/LandingPage.js:130` | 数字自相矛盾 + 承诺 | **P0** | 9 个维度评分，多轮修改，直至评分达标。 | "7-13 Agent"与 :152"13 Agent"、AboutPage:37"五大 Agent"、HomePage:65"五位 Agent"四套数字互相打架。 |
| 开始使用 | `src/frontend/src/pages/LandingPage.js:49` | 按钮泛动词 | P1 | 选学科 | 主 CTA 应说清下一步发生什么。 |
| 了解更多 | `src/frontend/src/pages/LandingPage.js:50` | 空泛按钮 | P2 | 看研究流程 | 同上。 |
| 选择你的学科，开启研究之旅 | `src/frontend/src/pages/LandingPage.js:170` | 营销腔 | P1 | 选一个学科 | "研究之旅"是旅游文案；且与 HomePage:86"开启学术研究之旅"重复。 |
| 语言、逻辑、格式全方位优化 | `src/frontend/src/pages/LandingPage.js:154` | 形容词堆砌 | P2 | 语言、逻辑、格式 | "全方位"可删，删后信息不减。 |
| 产品使用 | `src/frontend/src/pages/LandingPage.js:32` | 名词化 CTA | P2 | 进入工作区 | 按钮用动词。 |

### 1.2 HomePage（`src/frontend/src/pages/HomePage.js`）

| 原文 | file:line | 类型 | 严重度 | 建议改写 | 理由 |
|---|---|---|---|---|---|
| "学问之道，无他，求其放心而已" ——《孟子·告子上》 | `src/frontend/src/pages/HomePage.js:16` | 与产品无关的引经据典 | **P0** | 删 | 用户是硕博与青椒，不需要在工具首页被引一句孟子；这是"文艺装饰"而非信息。 |
| 让学术研究更从容 | `src/frontend/src/pages/HomePage.js:14` | 形容词 + 空泛 | P1 | 从选题到成文 | "从容"不可验证，且与 Landing hero 争同一句话。 |
| 选择学科开始 | `src/frontend/src/pages/HomePage.js:15` | 短语碎片 | P2 | 选学科 | 缺宾语，读起来像截断。 |
| 学术研究全流程赋能 | `src/frontend/src/pages/HomePage.js:61` | 营销词 | **P0** | 六个环节 | "赋能"是 B 端黑话，科研用户反感度高。 |
| 接入 CSSCI 文献库，回答有据可依 | `src/frontend/src/pages/HomePage.js:66` | 重复口头禅 | P2 | 检索 CSSCI 文献 | "有据可依"第 3 次出现。 |
| 可视化研究流程编排与状态机驱动 | `src/frontend/src/pages/HomePage.js:67` | 技术黑话 | P1 | 研究流程可视化 | "状态机驱动"是给工程师看的。 |
| 上传审稿 · 一键生成 · Pipeline 驱动 | `src/frontend/src/pages/HomePage.js:104` | 营销词 + 黑话 | **P0** | 上传审稿，生成初稿 | "一键"与"Pipeline 驱动"并列，自相矛盾（一键 vs 流水线工序）；此句在 ResearchTypePage:96 又完整复制一次。 |
| 选择上方学科 → 研究类型 → 准备度评估 → 与 Agent 对话，开启学术研究之旅 | `src/frontend/src/pages/HomePage.js:86` | 保姆式导航复述 | P1 | 四步：学科、类型、准备度、对话 | 页面本身就在展示这四步，文字再念一遍是冗余。 |
| 研究员/审查员/架构师/综述员/润色员五位 Agent 流水线 | `src/frontend/src/pages/HomePage.js:65` | 数字不一致 | P1 | 五位 Agent 分工协作 | "五位"与 AboutPage:37"五大"、LandingPage:152"13 Agent"冲突。 |
| ScholarMind v3.0.0 · 智能学术研究助手 | `src/frontend/src/pages/HomePage.js:125` | 形容词 | P2 | ScholarMind v3.0.0 | "智能"是 2024 年后已失效的卖点词。 |

### 1.3 ReadinessPage（`src/frontend/src/pages/ReadinessPage.js`）

| 原文 | file:line | 类型 | 严重度 | 建议改写 | 理由 |
|---|---|---|---|---|---|
| 你目前处于研究的哪个阶段？ | `src/frontend/src/pages/ReadinessPage.js:35` | **问句当副标题** | **P0** | 选一个阶段 | 用户已点进这一页，问题本身就说明他要做什么；问句把选择成本转嫁给用户。 |
| 研究准备度 | `src/frontend/src/pages/ReadinessPage.js:34` | 术语生硬 | P1 | 研究进度 | "准备度"是量表术语，不用于日常科研语境。 |
| 刚确定研究方向，正在寻找选题 | `src/frontend/src/pages/ReadinessPage.js:8` | 同构句式 | P2 | 方向已定，选题未定 | 四张卡都是"正在……"句式，读起来像同一句复制四遍。 |
| 论文初稿完成，需要进行修改润色 | `src/frontend/src/pages/ReadinessPage.js:11` | 与 label 重复 | P2 | 有初稿，待修改 | label 已是"修改阶段"，desc 再说一遍。 |
| 或直接选择一位AI助手开始对话 | `src/frontend/src/pages/ReadinessPage.js:74` | 命名不一致 + 冗余 | P1 | 或直接找一位 Agent | "AI助手"与全站"Agent/专家/工作台"不统一；"直接"可删；中英文间缺空格。 |

### 1.4 ResearchTypePage（`src/frontend/src/pages/ResearchTypePage.js`）

| 原文 | file:line | 类型 | 严重度 | 建议改写 | 理由 |
|---|---|---|---|---|---|
| 选择你的研究类型，以便ScholarMind提供更精准的引导 | `src/frontend/src/pages/ResearchTypePage.js:53` | 元话语 + 形容词 | **P0** | 选研究类型 | "以便……提供更精准的引导"是在解释系统行为，不是给用户的信息；"精准"是形容词。 |
| 上传审稿 · 一键生成 · Pipeline 驱动 | `src/frontend/src/pages/ResearchTypePage.js:96` | 跨页同句复制 | P1 | 上传审稿，生成初稿 | 与 HomePage:104 完全相同，同一条信息两处渲染。 |
| ④ 开始研究 | `src/frontend/src/pages/ResearchTypePage.js:63` | 步骤名不同构 | P2 | ④ 对话 | ①②③是名词（学科/类型/准备度），④是动词短语。 |
| 设计新型算法或优化现有算法 | `src/frontend/src/pages/ResearchTypePage.js:16` | 解释常识 | P2 | 删 desc，只留名称 | "算法研究"的 desc 在解释"什么是算法研究"。 |

### 1.5 ComputationalPage（`src/frontend/src/pages/ComputationalPage.js`）

| 原文 | file:line | 类型 | 严重度 | 建议改写 | 理由 |
|---|---|---|---|---|---|
| 你好！我是计算社会科学助手，擅长 Python 爬虫、数据分析、可视化和机器学习建模。 | `src/frontend/src/pages/ComputationalPage.js:160` | **自我介绍式开场** + 叹号 | **P0** | 计算社会科学 · 爬虫、分析、可视化、建模 | 用户不是来认识助手的，是来跑代码的；"你好！我是……擅长……"是客服话术。 |
| 你可以： | `src/frontend/src/pages/ComputationalPage.js:161` | 保姆式提示 | **P0** | 删 | "你可以"后面接的三条全是界面复述。 |
| · 在右侧编辑器中直接编写并运行 Python 代码 | `src/frontend/src/pages/ComputationalPage.js:162` | **保姆式解释（复述界面）** | **P0** | 删 | 右侧就是编辑器，用户看得见；写出来只显得系统不信任用户。 |
| · 在下方描述你的研究需求，我会生成对应的代码 | `src/frontend/src/pages/ComputationalPage.js:163` | 保姆式 + 拟人 | **P0** | 删 | 同上。 |
| · 点击建议卡片快速开始 | `src/frontend/src/pages/ComputationalPage.js:164` | 保姆式 | **P0** | 删 | 三张卡片就在气泡下面，可点即懂。 |
| 参考 HuggingFace 交互范式 | `src/frontend/src/pages/ComputationalPage.js:49` | 内部设计说明 | **P0** | 删 | 这是设计稿里的对标说明，不该出现在能力清单里；用户不知道也不关心。 |
| 能力说明 | `src/frontend/src/pages/ComputationalPage.js:92` | 元话语标题 | P1 | 删标题，直接列四条 | 标题在解释"下面这块是什么"。 |
| 会话信息 / 会话 ID: / 执行次数: | `src/frontend/src/pages/ComputationalPage.js:102,104,107` | 元信息裸露 | P1 | 本会话 · 已运行 N 次 | UUID 对用户无意义；"执行次数"应说人话。 |
| 新建对话 / 导出对话 / 会话信息 | `src/frontend/src/pages/ComputationalPage.js:118,127,102` | 命名不一致 | P1 | 统一为"会话" | 同页"对话"与"会话"混用。 |
| 点击「运行」执行代码，或与左侧 Agent 对话生成代码 | `src/frontend/src/pages/ComputationalPage.js:266` | 复述界面 | P1 | 尚未运行 | 空格页只需说状态，不必指导点击；且"左侧 Agent"与右栏左右颠倒（Agent 在中栏）。 |
| 这个环境暂未开放代码执行，需要时请联系管理员开通。 | `src/frontend/src/pages/ComputationalPage.js:372` | 口语 + 推责 | P1 | 当前环境未开放代码执行 | "这个环境"口语，"联系管理员"把成本丢给用户。 |
| （无法获取包列表 — 代码执行功能可能未启用） | `src/frontend/src/pages/ComputationalPage.js:409` | 内部状态泄漏 + 破折号 | P1 | 尚未启用代码执行 | 括号里是给开发看的猜测。 |
| 包管理功能需要后端启用 CODE_EXECUTION_ENABLED。请在服务器配置中启用后重试。 | `src/frontend/src/pages/ComputationalPage.js:412` | **环境变量名泄漏给终端用户** | **P0** | 包管理尚未启用 | 终端用户无法改服务器配置；暴露环境变量名既无用又暴露架构。 |
| Pro 模式需要付费订阅，当前使用 Flash 免费试用 | `src/frontend/src/pages/ComputationalPage.js:208` | 计费表述含糊 | P1 | Pro 需要订阅；当前为免费额度 | "免费试用"会被理解为有时限的试用期。 |

### 1.6 AgentPage（`src/frontend/src/pages/AgentPage.js`）+ `constants.js`

| 原文 | file:line | 类型 | 严重度 | 建议改写 | 理由 |
|---|---|---|---|---|---|
| 请问您对何议题感兴趣？ | `src/frontend/src/pages/AgentPage.js:60` | **问句当弹窗标题** | **P0** | 选一个研究议题 | 弹窗一进来就是问句 + "请问您……"敬语，像问卷开场。 |
| 请问您想研究什么议题？ / 请描述您的研究思路 / 请描述您的论文主题 / 请输入您要综述的研究方向 / 请描述您的润色或降重需求 | `src/frontend/src/pages/AgentPage.js:1030-1034` | 问句/祈使混排 + 敬语 | **P0** | 选研究议题 / 写研究思路 / 定论文主题 / 定综述方向 / 提润色需求 | 五个标题三种句式；"请"字重复五次。 |
| 告诉我您想探讨的研究议题，我将基于您的学科背景 为您生成针对性的引导选项。 | `src/frontend/src/pages/AgentPage.js:64,66` | 自我介绍 + 拼接错误 | **P0** | 输入议题，或从下方选择 | 两句拼接处多一个空格、少一个逗号；"我将……为您生成"是系统自述。 |
| meta.role（如"9 维度专业论文外审专家（总分 100），涵盖……九个维度"） | `src/frontend/src/pages/AgentPage.js:410` 与 `:422`（另有 `:929`） | **同句两次渲染** | **P0** | 页头保留；欢迎区删 | 同一段专家描述在 chat-header-subtitle 与 chat-welcome-role 各渲染一次，用户连读两遍。 |
| 智能学术研究助手 | `src/frontend/src/pages/AgentPage.js:187` | 形容词 + 命名漂移 | P1 | 学术研究 Agent | 与"助手/专家/Agent/工作台"混用。 |
| 上传或粘贴研究文档，我会帮你分析 | `src/frontend/src/pages/AgentPage.js:190` | 拟人 + "帮" | P2 | 上传或粘贴文档，分析要点 | "我会帮你"是客服语气。 |
| 输入任何问题，开始对话... | `src/frontend/src/pages/AgentPage.js:193` | 绝对化 + 英文省略号 | P2 | 输入问题 | "任何"承诺不了；"..."应为中文省略号。 |
| 请在下方输入框中填写您的回答 | `src/frontend/src/pages/AgentPage.js:115` | 复述界面 | P1 | 请在此填写 | 输入框就在下方。 |
| 请输入或选择一个议题后再继续 | `src/frontend/src/pages/AgentPage.js:150` | 冗长校验语 | P2 | 请选择或输入议题 | 校验提示要短。 |
| ＋ 新建研究项目 | `src/frontend/src/pages/AgentPage.js:254` | 全角符号 | P2 | 新建研究项目 | 全角＋与站点其它图标不统一。 |
| 对话 / 文献与文件 / 任务 / 论文版本（计数写死为 当前,0,1,0） | `src/frontend/src/pages/AgentPage.js:231-234` | 命名不一致 + 假数据 | **P0** | 会话 / 资料 / 任务 / 文稿 | 同页 :276-278 又用"任务/资料/协作"，:574-578 又用"对话/项目/进度/资料/首页"——**同一导航三套命名**；计数是硬编码常量，会长期骗人（结构问题，交代码诊断师）。 |
| 已收到问题 / 分析研究意图 / 检索相关资料 / 组织学术回答 | `src/frontend/src/pages/AgentPage.js:295` | 假进度（假设内部流程） | P1 | 保留为真实事件流即可 | 这四个步骤名是前端写死的，与后端实际长度无关，出现即失真。 |
| 状态跟随对话实时更新 | `src/frontend/src/pages/AgentPage.js:317` | 元话语 | P2 | 删 | 在解释 UI 会自己刷新。 |
| 选择一个方向开始，或直接输入您的问题 | `src/frontend/src/pages/AgentPage.js:475` 与 `:938` | 复述界面 + 同句两次 | P1 | 选一个方向，或直接输入 | 空态提示；同句在"新对话"里再渲染一次。 |
| 点击切换 Fast / Pro 推理模式 | `src/frontend/src/pages/AgentPage.js:500` | 复述交互 + 命名漂移 | P1 | 切换推理深度 | "点击"是给鼠标看的；"Fast/Pro"与 :501"Pro 深度推理"、ComputationalPage"Flash/Pro"、ResearchWorkspace"flash/pro"四套写法。 |
| Enter 发送 · Shift + Enter 换行 · 输入 / 使用命令 | `src/frontend/src/pages/AgentPage.js:536` | 合理，但过长 | P2 | Enter 发送 · Shift+Enter 换行 | 保留功能说明，去掉"输入 / 使用命令"（无对应实现即为假承诺）。 |
| 后端服务未启动，请在终端执行 cd src/backend && uvicorn app:app --reload | `src/frontend/src/pages/AgentPage.js:884` | **开发指令泄漏** | **P0** | 服务暂不可用，请稍后重试 | 线上用户没有终端；这条把内部仓库结构与启动命令贴到用户脸上。 |
| 请求失败，请检查后端是否启动 / 加载失败，请检查后端是否启动 | `src/frontend/src/pages/AgentPage.js:888,1021` | 同上 | **P0** | 加载失败，请重试 | 把排障责任推给用户。 |
| 请选择您的方向 / 确认选择 | `src/frontend/src/pages/AgentPage.js:857,859` | 敬语 + 泛动词 | P2 | 选一个方向 / 确认 | — |
| 项目知识库 · N 篇 | `src/frontend/src/pages/AgentPage.js:493` | 术语堆叠 | P2 | 已引用 N 篇 | "项目知识库"是内部概念。 |
| 当前议题：<strong>…</strong> 更换 | `src/frontend/src/pages/AgentPage.js:1087,1102` | 尚可 | 保留 | 议题：… 更换 | 信息清晰。 |
| （constants.js）我暂未有思路 / 我已经有思路 / 我已经写好了论文架构 | `src/frontend/src/utils/constants.js:111-113` | 第一人称 + 同构 | P1 | 暂无思路 / 已有思路 / 已有架构 | 选项标签写"我……"占三行，且与 ReadinessPage:8-11 的"探索/规划/写作/修改"是两套阶段模型（需产品定一套）。 |
| （constants.js）让AI引导您逐步构建研究方案 | `src/frontend/src/utils/constants.js:111` | 人称混用 | P1 | 由 Agent 逐步构建研究方案 | 同文件内"您/你"混用。 |
| （constants.js）学术选题与问题建构专家，帮助你明确研究方向、建构问题边界、发现研究空白 | `src/frontend/src/utils/constants.js:18` | 名词堆砌 | P1 | 选题与问题建构 | "明确/建构/发现"三个动词连排，信息互相覆盖。 |

### 1.7 WritingWorkspace（`src/frontend/src/pages/WritingWorkspace.js`）

| 原文 | file:line | 类型 | 严重度 | 建议改写 | 理由 |
|---|---|---|---|---|---|
| 你好！在写作工作台中，你可以在左侧撰写论文，同时右侧与 Agent 对话寻求帮助。选中左侧文本后点击「引用」可将内容发送给 Agent 分析。 | `src/frontend/src/pages/WritingWorkspace.js:167` | **自我介绍 + 保姆式 + 叹号** | **P0** | 选中正文点「引用」，可让 Agent 读这一段。 | 一句话里复述了左栏、右栏、按钮三处界面；"你好！"是客服开场。 |
| 在此撰写你的学术论文... / 支持 Markdown 语法：/ # 一级标题 / ## 二级标题 / **粗体** *斜体* | `src/frontend/src/pages/WritingWorkspace.js:21-29` | **把语法教学塞进正文模板** | **P0** | 正文留空，或仅一行"从标题开始写" | 这段模板会被当成用户内容保存、导出、送去润色，语法教学混在论文里是事故。 |
| 请选择导出 Word 文档所使用的期刊格式： | `src/frontend/src/pages/WritingWorkspace.js:328` | 冗长 | P1 | 选择期刊格式 | 标题已说"选择期刊格式"，正文重一遍。 |
| 导出 MD / Markdown 文件已导出 | `src/frontend/src/pages/WritingWorkspace.js:84,305` | 命名不一致 | P2 | 导出 Markdown / 已导出 Markdown | 同一格式两种叫法。 |
| 已保存到云端，换设备也能继续写 | `src/frontend/src/pages/WritingWorkspace.js:446` | 卖点混进状态提示 | P2 | 已保存 | toast 只报结果，"换设备也能继续写"是营销。 |
| 未检测到 Markdown 标题，建议使用 # 添加层级结构 | `src/frontend/src/pages/WritingWorkspace.js:708` | 说教 | P2 | 无标题层级 | 检测面板该报事实，不该教 Markdown。 |
| 未检测到引用，学术论文应包含充分的文献引用 | `src/frontend/src/pages/WritingWorkspace.js:746` | 说教 | P1 | 未检测到引用 | "学术论文应……"在给科研人员上课。 |
| 网络中断，草稿已保存在本机 / 云端保存失败，草稿已保存在本机 | `src/frontend/src/pages/WritingWorkspace.js:449` | 良好 | **保留** | 保留 | 说清了失败点与数据落点，是正确的错误恢复文案。 |

### 1.8 ResearchWorkspace（`src/frontend/src/pages/ResearchWorkspace.js`）——元话语重灾区

| 原文 | file:line | 类型 | 严重度 | 建议改写 | 理由 |
|---|---|---|---|---|---|
| 上传 → 确认范围 → 全文诊断 → 问题与依据 → 选择目标 → 采纳修改 → 导出。任务在服务端执行，页面异常不会取消任务。 | `src/frontend/src/pages/ResearchWorkspace.js:2122` | **元话语/系统自述** | **P0** | 上传、确认范围、诊断、修改、导出 | 前半句是有用的流程摘要，后半句是给 QA 看的一致性声明；用户不需要知道"页面异常"这种假设。 |
| 左侧没有项目时先新建。项目用于隔离文档、诊断任务与导出成果；页面不会在看空列表时伪造示例数据。 | `src/frontend/src/pages/ResearchWorkspace.js:2182` | **元话语（自证诚实）** | **P0** | 先新建一个项目 | "不会伪造示例数据"是在向审计者解释，用户读到只会想"难道本来会？" |
| ……该按钮已禁用，不会假装成功；可在左侧"功能状态"查看原因。 | `src/frontend/src/pages/ResearchWorkspace.js:1542` | **元话语** | **P0** | 当前不可用；左侧可查看原因 | "不会假装成功"是开发自辩。 |
| ……按钮已禁用，不会静默降级成其它格式。 | `src/frontend/src/pages/ResearchWorkspace.js:1759` | 元话语 | P1 | 当前不可用 | 同上。 |
| 诊断只在你确认的维度与目标内进行；不选择内部角色，任务由服务端编排。 | `src/frontend/src/pages/ResearchWorkspace.js:2197` | 架构自述 | **P0** | 诊断只覆盖你选的维度与目标 | "内部角色""服务端编排"是架构图语言。 |
| 目标会作为任务的 objective 字段提交；过短的目标会降低诊断质量。 | `src/frontend/src/pages/ResearchWorkspace.js:2217` | **字段名泄漏** | **P0** | 目标越具体，诊断越准 | 把 API 字段名写进表单提示。 |
| 模式只影响服务端编排深度；费用与耗时由服务端决定。 | `src/frontend/src/pages/ResearchWorkspace.js:2252` | 元话语 + 计费含糊 | P1 | 深度模式耗时更长、费用更高 | "由服务端决定"等于没回答；计费必须给出可预期信息。 |
| 导出不会修改文档；重复导出会带新的 Idempotency-Key。 | `src/frontend/src/pages/ResearchWorkspace.js:2355` | **协议名词泄漏** | **P0** | 导出不修改文档 | "Idempotency-Key"用户不该看到。 |
| 当前只支持 generic；其它格式后端会返回 422 UNSUPPORTED_JOURNAL_STYLE。 | `src/frontend/src/pages/ResearchWorkspace.js:2333` | **HTTP 错误码泄漏** | **P0** | 当前仅支持通用学术格式 | 用户不需要 HTTP 码与枚举名。 |
| 任务状态已变化（STATE_REVISION_MISMATCH），请先刷新任务快照再重试。 | `src/frontend/src/pages/ResearchWorkspace.js:1306` | 错误码泄漏 | P1 | 任务状态已变化，请刷新后重试 | 同上；保留"刷新后重试"的恢复路径。 |
| 创建 revision 任务（finding_ids = 已选项） | `src/frontend/src/pages/ResearchWorkspace.js:1604` | **内部实现当 tooltip** | **P0** | 生成修改建议 | 按钮禁用原因不该是接口参数。 |
| 在上方勾选诊断项后点击「为所选 N 项生成修改建议」。每份提案覆盖它自己的那些诊断项；需要只采纳一条时请用该卡片上的单条按钮。 | `src/frontend/src/pages/ResearchWorkspace.js:1694` | **复述界面（长段）** | **P0** | 勾选诊断项后生成修改建议 | 68 个字讲清一个空态，用户读两遍才懂。 |
| 诊断项会在任务结束后一次性返回。当前列表为空不等于没有问题。 | `src/frontend/src/pages/ResearchWorkspace.js:1644` | 元话语 + 免责 | P1 | 诊断完成后显示结果 | 后半句是律师话术，可并入"结果不代表论文无需修改"一句。 |
| 后端未返回 finding。该结果只覆盖已分析内容，不代表论文无需修改。 | `src/frontend/src/pages/ResearchWorkspace.js:1652` | 元话语 | P1 | 本结果只覆盖已解析内容 | "后端未返回 finding"是日志语言。 |
| 将把浏览器里约 N 字的内容作为 .md 文件上传到当前项目，并替换当前诊断文档。原 localStorage 内容不会被删除。 | `src/frontend/src/pages/ResearchWorkspace.js:822` | 技术名词 + 必要风险 | P1 | 将本机草稿（约 N 字）上传为 .md 并替换当前诊断文档；本机草稿保留。 | localStorage 术语可藏；"不会被删除"必须留。 |
| 下载会带上你的登录凭证，链接请勿外传。 | `src/frontend/src/pages/ResearchWorkspace.js:1810` | 安全提示 | **保留** | 链接含你的登录凭证，请勿外传。 | 属于必须保留的安全告知。 |
| 取消会终止服务端任务，且无法继续该任务的产出。若只是想停止页面刷新，请改用「断开本地流」。 | `src/frontend/src/pages/ResearchWorkspace.js:1265` | 破坏性 + 恢复路径 | **保留** | 精简为：取消将终止任务，产出不可继续；仅停止刷新请用「断开连接」。 | 不可逆操作说明必须保留，但可压到 40 字内。 |
| 会应用整份提案并生成新的文档版本。原文档不会被覆盖；若原文已被改动，本次采纳会被拒绝并说明原因。 | `src/frontend/src/pages/ResearchWorkspace.js:1165` | 不可逆 + 冲突策略 | **保留** | 原文档不覆盖；原文若已改动，采纳会被拒绝。 | 冲突与保留策略必须说清。 |
| 只会应用你勾选的补丁，并生成一个新的文档版本；未勾选的补丁不会生效。 | `src/frontend/src/pages/ResearchWorkspace.js:1122` | 范围澄清 | **保留** | 只应用勾选的补丁，生成新版本。 | 采纳范围必须精确。 |
| 项目「…」会从列表里隐藏；文档、诊断记录与导出成果都保留，不会删除。 | `src/frontend/src/pages/ResearchWorkspace.js:1433` | 归档语义 | **保留** | 保留 | 归档 ≠ 删除，必须说清。 |
| 归档这个项目？ | `src/frontend/src/pages/ResearchWorkspace.js:1432` | 问句（破坏性确认） | **保留（折扣）** | 归档项目 | 见 §6.2：破坏性确认里的问句可以留，但不该带"？"当标题。 |
| 上传与数据笺不受影响，可以先把文档准备好；开通会员后即可开始全文诊断。 | `src/frontend/src/pages/ResearchWorkspace.js:1541` | 计费边界 | **保留** | 保留 | 明确免费能力边界，属计费透明。 |
| 已选 N / M 项；逐项勾选后可一次生成整份修改建议。 | `src/frontend/src/pages/ResearchWorkspace.js:1587` | 过长 | P1 | 已选 N / M | 分号后是无用解释。 |
| 尚未读取到诊断项。 | `src/frontend/src/pages/ResearchWorkspace.js:1588` | 状态含糊 | P1 | 诊断结果尚未返回 | "读取"是机器动作。 |
| 先打开一个项目。 / 先上传并选定一个文档版本。 | `src/frontend/src/pages/ResearchWorkspace.js:1923,1925` | 碎片句 | P2 | 请先打开项目 / 请先选定文档版本 | — |
| 聚焦左侧新建项目输入框 | `src/frontend/src/pages/ResearchWorkspace.js:2138` | 元描述 tooltip | P2 | 新建项目 | tooltip 不该描述焦点行为。 |
| N 项功能受限 / 功能就绪 / N 项能力简化 / 功能状态未上报 | `src/frontend/src/pages/ResearchWorkspace.js:1387,1388,1390,1383` | 名词漂移 | P2 | 统一为"能力"或"功能" | "功能/能力"同页混用。 |
| flash（更快，覆盖更浅）/ pro（更充分，耗时更长）/ 通用学术格式（generic） | `src/frontend/src/pages/ResearchWorkspace.js:2241,2242,2331` | 括号补充 + 标识泄漏 | P2 | 快速 / 深度 / 通用学术格式 | 括注里塞英文标识。 |

### 1.9 PricingPage / AboutPage（`src/frontend/src/pages/PricingPage.js`、`AboutPage.js`）

| 原文 | file:line | 类型 | 严重度 | 建议改写 | 理由 |
|---|---|---|---|---|---|
| ¥39/月（Pro 个人版） vs ¥39.9（全功能月度） vs ¥59.9（全功能 Pro 月度） | `src/frontend/src/pages/AboutPage.js:61` / `PricingPage.js:14,15` | **价格自相矛盾** | **P0** | 以 PricingPage 为唯一价目源，AboutPage 引用同源数据 | 同站两套价格与档位名，是计费信任的硬伤（结构问题，需代码侧统一）。 |
| 一键论文生成 Pipeline 1 次 | `src/frontend/src/pages/PricingPage.js:12` | 营销词 + 黑话 | **P0** | 论文生成 1 次 | "一键"与"Pipeline"互相拆台。 |
| 全功能月度全部权益 | `src/frontend/src/pages/PricingPage.js:15` | 权益需自行推导 | P1 | 列出与月度档的差异项 | 用户要横向比对，不该让他回溯上一张卡。 |
| ¥39.9/30天 | `src/frontend/src/pages/PricingPage.js:23` | 计费单位含糊 | P1 | ¥39.9/月 | "/30天"制造"是不是按自然月"的疑问。 |
| 有效期 30 天 / 永久有效，使用后扣除 | `src/frontend/src/pages/PricingPage.js:14,12` | 计费条款 | **保留** | 保留 | 计费口径必须精确。 |
| 支持按月 / 按年订阅（年付享 8 折优惠），亦可按量计费。 | `src/frontend/src/pages/AboutPage.js:75` | 计费条款 | **保留** | 保留 | 折扣与计费方式必须明示。 |
| 创建订单失败：请先登录 | `src/frontend/src/pages/PricingPage.js:56` | 双原因合并 | P1 | 请先登录 | 把两种失败塞进一条提示。 |
| 请完成支付 / 我已完成支付 / 正在确认… / 支付成功，权益已经到账 / 等待审核中 | `src/frontend/src/pages/PricingPage.js:67,71,79,83,87` | 支付流程 | 保留（可微调） | 保留；"权益已经到账"改"已到账" | 支付确认必须无歧义。 |
| ScholarMind 智能学术研究平台 | `src/frontend/src/pages/AboutPage.js:17` | 形容词 | P2 | ScholarMind | — |
| 让学术研究，回归思考本身。融合 RAG 知识检索、多 Agent 协作与学科化研究流程，从选题到成文的全程智能伙伴。 | `src/frontend/src/pages/AboutPage.js:19` | **跨页第三次复制** | **P0** | 删，改为一句事实（团队 / 定位 / 联系） | LandingPage:47、:205 已各说一次，AboutPage 第三次。 |
| 四大引擎驱动学术研究的全流程智能化 | `src/frontend/src/pages/AboutPage.js:34` | 营销词 | **P0** | 四件事：检索、协作、流程、审稿 | "引擎驱动""智能化"两个词都不携带信息。 |
| 五大 Agent 各司其职，从选题、检索、写作到审稿，智能分工、协同推进。 | `src/frontend/src/pages/AboutPage.js:37` | 数字冲突 + 形容词 | **P0** | 五个 Agent 分工完成选题、检索、写作、审稿 | 与"13 Agent""五位 Agent"冲突；"智能分工、协同推进"是套话。 |
| 对接 CNKI 学术资源与向量检索，每一处论证都有真实文献可溯。 | `src/frontend/src/pages/AboutPage.js:38` | 绝对化承诺 | P1 | 论证可回溯到具体文献 | "每一处"不可证。 |
| 五大学科专属研究范式，依据学科特性定制研究路径与写作规范。 | `src/frontend/src/pages/AboutPage.js:39`，与 `:85` 重复 | 重复 | P1 | 五大学科各有研究路径与写作规范 | 同页两处几乎同句。 |
| 为学术研究深度定制的差异化能力 | `src/frontend/src/pages/AboutPage.js:82` | 元话语标题 | P1 | 删副标题 | 标题在解释自己。 |
| 按需选择，从个人到企业，总有一档适合你 | `src/frontend/src/pages/AboutPage.js:57` | 营销话术 | P2 | 个人版 / 团队版 / 企业版 | — |
| 论文美学排版 …… 一键导出符合投稿要求的 Word 文档。 | `src/frontend/src/pages/AboutPage.js:86` | 营销词 + 承诺 | P1 | 按期刊模板导出 Word | "符合投稿要求"是结果承诺。 |
| 一快一深，按需切换。 | `src/frontend/src/pages/AboutPage.js:84` | 对仗营销 | P2 | 按需切换 | — |

### 1.10 AuthPage（`src/frontend/src/pages/AuthPage.js`）

| 原文 | file:line | 类型 | 严重度 | 建议改写 | 理由 |
|---|---|---|---|---|---|
| 邮箱 + 密码即可开始，验证码登录为备用方式 | `src/frontend/src/pages/AuthPage.js:25` | 元话语/复述界面 | P1 | 删 | 下面就是两个输入框，不必先声明"有两种方式"。 |
| 邮箱验证码暂不可用（服务端未配置发信通道），请使用密码登录。 | `src/frontend/src/pages/AuthPage.js:123` | **内部实现泄漏 + 括号补充** | **P0** | 邮箱验证码暂不可用，请用密码登录 | "服务端未配置发信通道"是运维语言。 |
| 还没有账号？ / 已有账号？ | `src/frontend/src/pages/AuthPage.js:127,157` | 问句（行业惯例） | **保留（折扣）** | 保留 | 见 §6.2。 |
| 请输入有效的邮箱地址后再发送验证码。 | `src/frontend/src/pages/AuthPage.js:204` | 冗长校验 | P2 | 邮箱格式不正确 | 校验提示 ≤ 10 字。 |
| 验证码会发送到邮箱；若收不到，请改用密码登录。 | `src/frontend/src/pages/AuthPage.js:84` | 错误恢复指引 | **保留** | 验证码将发送到邮箱；收不到可改用密码登录。 | 属必须保留的恢复路径。 |
| 验证码已发送，请查收（含垃圾邮件箱）。 | `src/frontend/src/pages/AuthPage.js:215` | 括号补充（有用） | 保留 | 已发送，请查收（含垃圾邮件） | — |
| 该邮箱已注册，请切换到「登录」并使用密码进入。 | `src/frontend/src/pages/AuthPage.js:290` | 冗长 | P1 | 该邮箱已注册，请改用登录 | — |
| 邮箱或密码不正确。忘记密码可改用验证码登录。 | `src/frontend/src/pages/AuthPage.js:292` | 指引可能不存在 | P1 | 邮箱或密码不正确 | 产品若无"找回密码"，这句会把人送进死路（需产品确认）。 |
| 您的邮箱地址 | `src/frontend/src/pages/AuthPage.js:36` | 人称混用 | P2 | 邮箱 | 全站"你/您"混用。 |

### 1.11 SettingsPage（`src/frontend/src/pages/SettingsPage.js`）+ TopNav / Landing 主题名

| 原文 | file:line | 类型 | 严重度 | 建议改写 | 理由 |
|---|---|---|---|---|---|
| 同一主题四个名字：深色星空 / 学术暖暗色 / 深色风 / 温润新禅意 vs 雅黄麻纸 / 火山学术 vs 火山风 | `src/frontend/src/pages/LandingPage.js:10-16`、`SettingsPage.js:48-54,163`、`src/frontend/src/components/TopNav.js:174-180` | **命名不一致（同一对象 4 套名）** | **P0** | 一套名字，一处定义 | 用户在三个入口看到同一主题的不同名字，会怀疑设置没生效。 |
| 清除所有 Agent 对话历史，此操作不可撤销 | `src/frontend/src/pages/SettingsPage.js:89` | 破坏性提示 | **保留** | 清除后不可恢复 | 不可逆操作必须明示。 |
| 确定要清除所有对话历史吗？此操作不可撤销。 | `src/frontend/src/pages/SettingsPage.js:98` | 问句（破坏性确认） | **保留（折扣）** | 将清除全部对话历史，不可恢复。 | 破坏性确认允许问句。 |
| 管理应用配置 | `src/frontend/src/pages/SettingsPage.js:30` | 复述标题 | P2 | 删 | "设置"标题下再说"管理配置"。 |
| 重新查看 ScholarMind 功能介绍与使用指引 / 重新查看新手引导 | `src/frontend/src/pages/SettingsPage.js:113,117` | 说明与按钮同义 | P2 | 重看新手引导 | 两句话一件事。 |
| 一般无需修改；留空即使用默认服务。 | `src/frontend/src/pages/SettingsPage.js:141` | 元话语（必要） | 保留 | 留空使用默认服务 | 风险提示保留，前半句删。 |
| 假难度选项：服务地址（高级） | `src/frontend/src/pages/SettingsPage.js:132` | 标签冗长 | P2 | 服务地址 | "（高级）"可移入说明。 |
| ScholarMind — 基于 RAG + LangGraph 的智能学术研究助手 | `src/frontend/src/pages/SettingsPage.js:168` | 技术栈自述 | P1 | ScholarMind v3.0.0 | 用户不读 LangGraph；技术栈放"关于"折叠区。 |
| 技术栈 / 前端 / 版本 三项并列 | `src/frontend/src/pages/SettingsPage.js:171-183` | 内部信息 | P2 | 只留版本 | 暴露技术栈无收益。 |
| 进入任一研究项目后，可在这里查看运行中的任务 | `src/frontend/src/components/TopNav.js:155` | 说明前置条件 | P1 | 打开项目后可查看任务 | "进入任一研究项目后"语序绕。 |
| 全局搜索功能即将上线 | `src/frontend/src/components/TopNav.js:168` | 假入口 | P1 | 删按钮（未实现） | 承诺了不存在的功能（结构问题）。 |
| 选择学科 → 研究类型 → 准备度 → AI助手，开始你的学术研究之旅 | `src/frontend/src/components/TopNav.js:244` | 导航复述 + 命名漂移 | P1 | 从选学科开始 | 与 HomePage:86 同句变体；"AI助手"另起一个名字。 |

### 1.12 Onboarding / ConfirmDialog（`src/frontend/src/components/Onboarding.js`、`ConfirmDialog.js`）

| 原文 | file:line | 类型 | 严重度 | 建议改写 | 理由 |
|---|---|---|---|---|---|
| 欢迎使用 ScholarMind | `src/frontend/src/components/Onboarding.js:17` | 客服开场 | P1 | ScholarMind 做什么 | "欢迎使用"占掉唯一个首屏标题位。 |
| ScholarMind 是基于 RAG + LangGraph 的智能学术研究助手，帮助你完成从选题、文献综述、论文架构到润色降重的全流程研究工作。 | `src/frontend/src/components/Onboarding.js:18` | 技术栈 + 全流程复述 | **P0** | 一句话说清：从选题到成文，每一步有据可查。 | 新手引导第一句最贵，却用来念技术栈。 |
| 首页提供三个学科入口，选择后进入对应的研究类型与 Agent 流程。每个学科都有定制化的 Agent 角色与建议。 | `src/frontend/src/components/Onboarding.js:24` | **数量错误 + 复述界面** | **P0** | 首页有四个学科入口 | 实际 `constants.js:94-99` 是四个学科（工科/理科/人文社科/交叉学科）；文案说"三个"。 |
| 根据研究准备度，你将与不同的 Agent 对话。每位 Agent 各司其职，协同完成研究流程。 | `src/frontend/src/components/Onboarding.js:34` | 元话语 | P1 | 五个 Agent，按阶段接手 | — |
| 告别基础柱状图与饼图。ScholarMind 提供 11 种 Origin 风格的高级图表，满足 CSSCI/SSCI 期刊发表标准。 | `src/frontend/src/components/Onboarding.js:56` | 贬低同行 + 数字/承诺 | **P0** | 11 种出版级图表 | "告别基础……"是营销对比；"满足发表标准"是承诺；且 `constants.js:116-129` CHART_TYPES 实际为 12 项。 |
| 顶部导航栏提供主题切换、帮助与设置入口。Agent 对话页支持历史记录、新建对话、Flash/Pro 模式切换。计算社会科学模块提供 Python 代码编辑器与运行环境。 | `src/frontend/src/components/Onboarding.js:67` | 界面地图式罗列 | P1 | 删，或只留"设置里可重开引导" | 用户已经站在界面前，再念一遍导航结构。 |
| 4 种主题（深色/浅色/洁白/温暖） | `src/frontend/src/components/Onboarding.js:69` | **数量错误** | **P0** | 7 种主题 | `LandingPage.js:10-16` 有 7 个主题；`TopNav.js:174-180` 也是 7 个。 |
| 跳过引导 / 上一步 / 下一步 / 完成 | `src/frontend/src/components/Onboarding.js:169-176` | 按钮 | 保留 | 保留 | 标准流程动词，无需改。 |
| 确认操作 / 确认 / 取消 | `src/frontend/src/components/ConfirmDialog.js:45-48` | 泛动词 | P1 | 由调用方传具体动词（删除/归档/采纳） | 默认值"确认操作"什么都没说。 |

### 1.13 Paper 对话框与 research 组件（`src/frontend/src/components/Paper*.js`、`components/research/*.js`）

| 原文 | file:line | 类型 | 严重度 | 建议改写 | 理由 |
|---|---|---|---|---|---|
| 一键生成论文 | `src/frontend/src/components/PaperGenerationDialog.js:33` | 营销词 | **P0** | 生成论文 | "一键"在需要填 5 个字段的弹窗上自相矛盾。 |
| 基于 13 Agent 循环式论文精炼 Pipeline（v7.0 GAN 对抗评分），将研究主题打磨至顶刊发表水平 | `src/frontend/src/components/PaperGenerationDialog.js:36` | 技术自述 + 结果承诺 | **P0** | 13 个 Agent 多轮修改，直至评分达标 | 括号里塞版本号与 GAN，"顶刊发表水平"不可承诺。 |
| 启动 Pipeline / 启动中... / 正在启动 13 Agent Pipeline... / Pipeline 已启动！ID: a1b2c3d4e5f6... | `src/frontend/src/components/PaperGenerationDialog.js:72,130,133,155` | 中英混杂 + 叹号 + 内部 ID | **P0** | 开始生成 / 正在启动 / 已启动 | 用户不需要 pipeline_id；"Pipeline"不是界面词。 |
| 论文修改链条 | `src/frontend/src/components/PaperReviewDialog.js:32` | 自造名词 | P1 | 修改论文 | — |
| 7 Agent 循环式审稿优化：约束注入 → 外审专家 → 意见路由 → 并行修改 → 风格守卫 → 指令守卫 → 格式输出 | `src/frontend/src/components/PaperReviewDialog.js:35` | **内部流水线当副标题** | **P0** | 7 个 Agent 分轮审稿与修改 | 七个环节用箭头串起来，是架构图不是用户语言。 |
| 粘贴论文全文（至少 10 个字符） | `src/frontend/src/components/PaperReviewDialog.js:39` | 技术限制当 placeholder | P1 | 粘贴论文全文 | "10 个字符"是校验规则，应放错误态而非占位符。 |
| 论文工作台 | `src/frontend/src/components/PaperWorkbenchDialog.js:48` | 命名不一致 | P1 | 论文处理 | "工作台"在 AgentPage 指聊天区，此处指弹窗，同一词两个所指。 |
| 上传论文附件进行审稿优化，或输入研究主题一键生成论文 | `src/frontend/src/components/PaperWorkbenchDialog.js:51` | 二选一复述 + 营销词 | P1 | 两种方式：上传审稿、生成论文 | 下面就是两个 Tab，无需在副标题里念。 |
| 启动审稿 Pipeline | `src/frontend/src/components/PaperWorkbenchDialog.js:111` | 中英混杂 | P1 | 开始审稿 | — |
| 未登录时不会读取或写入任何研究数据；页面也不会假装成功。 | `src/frontend/src/components/research/WorkspaceStates.js:84` | **元话语（自证诚实）** | **P0** | 登录后可继续 | 前半句是数据安全承诺（可留），后半句是自辩。 |
| 正在读取研究域能力与项目… | `src/frontend/src/components/research/WorkspaceStates.js:60` | 内部术语 | P1 | 正在加载… | "研究域能力"是模块名。 |
| 下列功能当前受限，相关按钮会禁用并说明原因；其余功能可正常使用。 | `src/frontend/src/components/research/WorkspaceStates.js:146` | 说明界面机制 | P1 | 部分功能暂不可用 | 禁用与说明是界面行为，不必预告。 |
| 查看全部 N 项可用功能 | `src/frontend/src/components/research/WorkspaceStates.js:197` | 冗余 | P2 | 查看 N 项可用功能 | — |
| 项目用于隔离文档与诊断任务。 | `src/frontend/src/components/research/ProjectList.js:22` | 元话语 | P1 | 删副标题 | 在解释"项目是什么"这一数据模型。 |
| 创建项目后即可上传文档；空列表不会伪造示例数据。 | `src/frontend/src/components/research/ProjectList.js:90` | **元话语（自证诚实）** | **P0** | 新建项目后即可上传文档 | "不会伪造示例数据"是给审计者的话。 |
| 归档项目「…」，归档后不再显示在列表中，文档与成果仍保留 | `src/frontend/src/components/research/ProjectList.js:124` | 破坏性说明（过长） | 保留（压缩） | 归档后不在列表显示，文档与成果保留 | 语义必须留，压到 20 字内。 |
| 结论只对已分析内容成立；覆盖率之外的部分不构成"通过"。 | `src/frontend/src/components/research/DiagnosisReport.js:39` | 风险提示 | **保留** | 结论只覆盖已分析内容 | 属于"结论边界"的必要限定。 |
| 后端只完成了部分分析。未覆盖的段落/维度不会被自动视为通过，导出与修改建议会沿用该限制。 | `src/frontend/src/components/research/DiagnosisReport.js:56` | **"后端"泄漏** + 重复限定 | P1 | 部分内容未分析，不会被当作通过 | 前三个字删掉即可。 |
| 后端未发现重大问题。该结论只覆盖已分析内容，不等于论文达到发表标准。 | `src/frontend/src/components/research/DiagnosisReport.js:84` | 同上 | P1 | 未发现重大问题；结论仅覆盖已分析内容 | 后半句是必要免责，前半"后端"是日志语言。 |
| 后端尚未给出质量判定。 | `src/frontend/src/components/research/DiagnosisReport.js:87` | 日志语言 | P2 | 尚无质量判定 | — |
| 后端返回的 findings 为空。空列表是真实结果，页面不会用示例问题填充。 | `src/frontend/src/components/research/DiagnosisReport.js:166` | **元话语（双重自证）** | **P0** | 本次诊断未返回问题 | "findings""示例问题填充"都是内部视角。 |
| 取当前版本的表格，给出可复核的表格与墨线图；分类轴保留原文标签，非数值列如实跳过。 | `src/frontend/src/components/research/DataNotePanel.js:306` | 说明实现策略 | P1 | 从当前文档提取表格并绘制 | "可复核""如实跳过"是设计承诺，用户读不出差别。 |
| 此卷无表，可继续诊断 | `src/frontend/src/components/research/DataNotePanel.js:316` | 自造量词 | **P0** | 当前文档无表格 | "卷"在别处指文档版本，量词混用制造新概念。 |
| 多张表时显式选择，不做自动猜测 | `src/frontend/src/components/research/DataNotePanel.js:335` | 元话语（自夸克制） | P1 | 选择表格 | — |
| 修改建议是待采纳补丁，不会自动改写文档；应用时服务端会再次校验基准版本与原文哈希。 | `src/frontend/src/components/research/RevisionDiff.js:108` | 元话语 + 哈希 | P1 | 修改建议不会自动改写文档，采纳后生成新版本 | "哈希校验"是实现细节，"不会被自动改写"必须留。 |
| 默认保护数字、日期、人名、直接引语与引文；应用时若基准版本或原文哈希变化，服务端会以 409 VERSION_CONFLICT 拒绝，不会静默覆盖。 | `src/frontend/src/components/research/RevisionDiff.js:265` | 错误码泄漏（含必要保护说明） | **P0** | 默认保护数字、日期、人名与引文；原文变化时采纳会被拒绝 | 保护清单必须留，"409 VERSION_CONFLICT"必须删。 |
| 文档在提案生成后已变化（409 VERSION_CONFLICT）。本提案不能安全应用，请基于最新版本重新诊断并生成新的修改建议。 | `src/frontend/src/components/research/RevisionDiff.js:274` | 错误码泄漏 + 冗长 | P1 | 文档已更新，本提案不再适用，请重新诊断 | 恢复路径保留，错误码删。 |
| 新版本：xxx · 应用补丁 N 个 · 变更记录成果 yyy。请在上方文档列表确认新版本后再导出。 | `src/frontend/src/components/research/RevisionDiff.js:297` | ID 裸露 | P1 | 已生成新版本，确认后导出 | 三个 ID 对用户无用。 |
| 任务在服务端执行，离开本页不会取消；回来会继续显示进度。 | `src/frontend/src/components/research/TaskStream.js:71` | 元话语（后半有用） | P1 | 离开本页任务继续执行 | 保留"不会取消"这一反直觉事实，删"服务端执行"。 |
| 最多保留最近 200 条；序号用于续订。 | `src/frontend/src/components/research/TaskStream.js:138` | 技术说明 | P2 | 最近 200 条 | "序号用于续订"是实现。 |
| 第 N 次尝试 · revision xxx | `src/frontend/src/components/research/TaskStream.js:166` | 内部版本号 | P1 | 第 N 次尝试 | state_revision 用户无感。 |
| 补充说明（提交为 answers.user_note，可留空） | `src/frontend/src/components/research/TaskStream.js:209` | **字段名泄漏** | **P0** | 补充说明（可留空） | API 字段名不该进 placeholder。 |
| 取消会终止服务端任务；仅在用户明确确认后执行（tooltip） | `src/frontend/src/components/research/TaskStream.js:179` | 元话语 | P1 | 取消将终止任务，不可续 | 后半句是给开发者看的验收说明。 |
| 只停止本页刷新，服务端任务继续执行 | `src/frontend/src/components/research/TaskStream.js:195` | 语义澄清 | **保留** | 只停止刷新，任务继续 | 两个相似按钮必须区分。 |
| 带 expected_state_revision 重试 / 提交 expected_state_revision 与补充说明 | `src/frontend/src/components/research/TaskStream.js:201,217` | 参数泄漏 | **P0** | 重试 / 恢复任务 | 同上。 |
| 未检测到标题，建议使用 Markdown 标题（#、##、###）组织文档结构 | `src/frontend/src/utils/writingChecker.js:252` | 说教 | P1 | 无标题层级 | 检测面板报事实即可。 |
| 当前内容较短，学术论文通常需要更充分的论述 | `src/frontend/src/utils/writingChecker.js:282` | 对用户讲课 | **P0** | 篇幅偏短 | 用户是青椒，不需要被告知"论文要写长"。 |
| 未检测到引用标记，学术论文应包含充分的文献引用（如 [1]） | `src/frontend/src/utils/writingChecker.js:287` | 说教 | **P0** | 无引用标记 | 同上；理由见 §6.3。 |
| 内容为空，请开始撰写你的学术论文 | `src/frontend/src/utils/writingChecker.js:242` | 复述界面 | P2 | 尚无内容 | — |
| 一键生成论文 / 一键生成 | `src/frontend/src/components/PaperGenerationDialog.js:33`、`PaperWorkbenchDialog.js:59`、`src/frontend/src/pages/HomePage.js:104` | 营销词 | P1 | 生成论文 | 与"Pipeline"并列时尤其刺眼；同一动作在工具栏与弹窗两种叫法。 |
| ScholarMind - 智能学术研究助手（`<title>`） | `src/frontend/index.html:6` | 形容词 + 半角连字符 | P2 | ScholarMind · 中文学术研究 Agent | 浏览器标签是最常驻的一行字。 |

### 1.14 服务层错误文案（`src/frontend/src/services/*.js`）

| 原文 | file:line | 类型 | 严重度 | 建议改写 | 理由 |
|---|---|---|---|---|---|
| 网络连接中断，请稍后重试。 | `src/frontend/src/services/api.js:41` | 良好 | **保留** | 保留 | 说清原因 + 给动作，是全站错误文案的基准。 |
| 登录已过期，请重新登录 | `src/frontend/src/services/api.js:165` | 良好 | **保留** | 保留 | — |
| 导出失败（{status}） | `src/frontend/src/services/api.js:210` | 状态码直出 | P1 | 导出失败，请重试 | 用户看到 "导出失败（500）" 只会更慌。 |
| 后端未提供逐条提案创建接口；请创建 kind=revision 的任务生成修改建议。 | `src/frontend/src/services/researchApi.js:349` | **内部实现泄漏（P0 级）** | **P0** | 暂不支持逐条生成，请整份生成修改建议 | 接口名 + kind 枚举直接抛给用户。 |
| 实时进度连接中断，正在自动重试… | `src/frontend/src/services/researchApi.js:502` | 良好 | **保留** | 保留 | 说明自动恢复，不必用户操作。 |
| 当前浏览器不支持读取事件流（ReadableStream 不可用）。 | `src/frontend/src/services/researchApi.js:509` | **Web API 名泄漏** | **P0** | 当前浏览器不支持实时进度，可手动刷新 | 用户无法据此行动（换浏览器？升级？）。 |

---

## 2 逐页摘要：最伤的三条 + 这一页该说什么

| 页面 | 这一页到底该说什么（主信息） | 最伤 3 条（file:line） |
|---|---|---|
| LandingPage | 一句话讲清"从选题到成文，每一步有据可查"，其余全落事实。 | ①`LandingPage.js:89`"杜绝幻觉与空谈"（绝对化承诺）②`:130`"顶刊发表水平" + 数字与别处冲突 ③`:205` 品牌句二次渲染 |
| HomePage | 四个学科入口 + 六环节流程图，别的一句不要。 | ①`:16` 孟子引文 ②`:61`"全流程赋能" ③`:104`"一键生成 · Pipeline 驱动" |
| ReadinessPage | 四个阶段选项，点一个就走。 | ①`:35` 问句当副标题 ②`:34`"研究准备度"术语生硬 ③`:74`"或直接选择一位AI助手"命名漂移 |
| ResearchTypePage | 五种研究类型，选一个进入对话。 | ①`:53`"以便……提供更精准的引导" ②`:96` 与 HomePage 同句复制 ③`:63` 步骤名不同构 |
| ComputationalPage | 左边写需求、中间对话、右边跑代码；一句都别解释。 | ①`:160-164` 自我介绍 + "你可以"三条保姆提示（含"在右侧编辑器中直接编写"）②`:412` 泄漏 `CODE_EXECUTION_ENABLED` ③`:49`"参考 HuggingFace 交互范式" |
| AgentPage | 一个议题、一段对话。 | ①`:410/:422/:929` 同一段 expert 描述渲染两次 ②`:884`"请在终端执行 uvicorn…" ③`:231-234` 导航三套命名 + 硬编码计数 |
| WritingWorkspace | 左边写、右边问。 | ①`:167`"你好！在写作工作台中，你可以……" ②`:21-29` Markdown 语法教学写进正文模板 ③`:746`"学术论文应包含充分的文献引用"（说教） |
| ResearchWorkspace | 项目 → 文档 → 诊断 → 修改 → 导出，一步一句。 | ①`:2122`"页面异常不会取消任务" ②`:2182`"不会伪造示例数据" ③`:1694` 68 字空态 + `:2355` Idempotency-Key、`:2333` 422 枚举（同源问题） |
| AuthPage | 邮箱 + 密码，进去。 | ①`:123`"服务端未配置发信通道" ②`:25`"验证码登录为备用方式"（复述界面）③`:292` 指引了可能不存在的找回路径 |
| PricingPage | 三档价格与差异项，一句话说清怎么算钱。 | ①`:12`"一键论文生成 Pipeline 1 次" ②`:15`"全功能月度全部权益" 需自行推导差异 ③`:23`"¥39.9/30天" 与 AboutPage:61"¥39/月"冲突 |
| SettingsPage | 设置项本身，不解释设置。 | ①`:48-54 / :163` 主题四套名 ②`:30`"管理应用配置" 复述标题 ③`:168`"基于 RAG + LangGraph"技术栈自述 |
| AboutPage | 谁做的、做什么、怎么收费、联系方式。 | ①`:19` 与 LandingPage:47 第三次复制同一段 ②`:34`"四大引擎驱动……智能化" ③`:37`"五大 Agent" 与 13 Agent 冲突 |

---

## 3 改写原则（10 条，可检查）

1. **陈述句**：一句话只陈述事实或给出选项。全站问号只允许出现在两类地方（破坏性确认、账号切换），见 §6.2。
2. **问句改陈述或直接给选项**：标题写"选研究阶段"，不写"你处于哪个阶段？"。
3. **删自我介绍**：不写"我是 ××× 助手/专家，擅长……"。角色名 + 能力名词并列即可。
4. **删"你可以/请注意/需要说明的是/点击即可"**：界面能自证的，一律不写。
5. **一条信息只出现一次**：同一句在页头/空态/引导里重复出现即为 bug；数字（Agent 数、学科数、主题数、价格）只允许一处定义。
6. **按钮用动词**：动作 + 对象，≤6 字（选学科 / 新建项目 / 采纳已选 / 断开连接）。禁止"确认操作""了解更多""开始使用"。
7. **标题 ≤12 字，正文单行 ≤40 字**：超出就拆行或删半句；空态说明一律 ≤20 字。
8. **数字与事实优先于形容词**：写"13 个 Agent"不写"多 Agent 智能协作"；写"9 个维度"不写"全方位"。
9. **不解释界面本身**：不写"在右侧编辑器中"、"点击上方按钮"、"页面不会……"。界面不成立时改界面，不改文案。
10. **零营销词、零叹号、零 emoji**：禁词表见 §4.3；错误态与空态尤其不能出现品牌语。

可检查项（交给代码诊断师做 lint）：全站 `？` 计数应 ≤15 且仅在白名单文件；`！`、`一键`、`赋能`、`无缝`、`极致`、`精准`、`全方位`、`智能` 出现次数应为 0；所有 `title`/`aria-label` 中不得出现 `_`、`=`、`Pipeline`、`API`、`revision`、状态码。

---

## 4 术语表与 CTA

### 4.1 全局术语表（一个概念一个词）

| 概念 | 推荐词 | 禁用/待清理 | 出现处 |
|---|---|---|---|
| 对话单元 | **会话** | 对话、聊天、session | `ComputationalPage.js:118,127`、`AgentPage.js:231,574` |
| 执行体 | **Agent** | 智能体、助手、专家、研究员、角色 | `AgentPage.js:187`、`ReadinessPage.js:74`、全站 meta.role |
| 承载研究的容器 | **项目** | 工作区、课题、空间 | `AgentPage.js:574`、`ProjectList.js:17` |
| 待办执行体 | **任务** | 作业、job、pipeline、编排 | `TaskStream.js:69`、`ComputationalPage.js:231` |
| 深度档位 | **快速 / 深度** | Fast、Pro、Flash、flash、深度推理模式 | `AgentPage.js:500`、`ResearchWorkspace.js:2241`、`ComputationalPage.js:208` |
| 文档单元 | **文档** | 资料、文件、稿件、卷 | `AgentPage.js:276`、`DataNotePanel.js:316` |
| 工作区入口 | **研究工作区** | 工作台、写作工作台、研究域 | `PaperWorkbenchDialog.js:48`、`WorkspaceStates.js:60` |
| 诊断结果 | **诊断项** | finding、问题、条目 | `DiagnosisReport.js:166`、`FindingCard.js` |
| 修改产物 | **修改建议** | 提案、补丁、revision、patch | `RevisionDiff.js:108` |
| 导出格式 | **Markdown / Word** | MD、.md、docx | `WritingWorkspace.js:84`、`DocumentUpload.js:95` |
| 主题名 | **深空 / 暖纸 / 雪原 / 墨夜**（示例） | 深色星空、学术暖暗色、深色风、温润新禅意、雅黄麻纸、火山学术、火山风 | `LandingPage.js:10-16`、`SettingsPage.js:48-54,163`、`TopNav.js:174-180` |

### 4.2 CTA 词表

| 层级 | 用词 | 禁用 |
|---|---|---|
| 主 CTA | 选学科 / 开始对话 / 生成论文 / 开始诊断 / 采纳已选 | 开始使用、立即体验、一键开始、去试试 |
| 次 CTA | 看流程 / 更换议题 / 重新诊断 / 断开连接 / 取消 | 了解更多、查看详情、点击这里 |
| 危险/不可逆 | 取消任务 / 删除项目 / 清除历史 / 归档项目 | 确定、继续、执行、好的 |

### 4.3 禁用词表（出现即改）
一键、赋能、无缝、极致、精准、全方位、智能化、驱动、闭环、生态、伙伴、之旅、从容、有据可依（作为口头禅时）、陪你、帮你、让我、我不会假装。

---

## 5 「电影化克制语气」示范

基调：陈述句、动宾结构、短句、每段 ≤40 字，不提技术栈、不承诺结果、不解释界面。基准来自 `LandingPage.js:45`"让学术研究，回归思考本身"。

**① Landing hero**
> 从选题到成文。
> 每一步，都能回到原文。

（18 字。删掉"智能学术研究助手""全流程支持""RAG 多 Agent"。第二行是可验证的承诺：引文可回溯。）

**② Agent 空态**
> 还没有开始。
> 输入议题，或从下方选一个方向。

（22 字。0 问句。不写"你好！我是……""你可以……"。保留唯一的两个动作。）

**③ 研究工作区标题**
> 研究工作区
> 项目 · 文档 · 诊断 · 修改 · 导出

（17 字。用五个名词替代"上传 → 确认范围 → 全文诊断 → 问题与依据 → 选择目标 → 采纳修改 → 导出。"的 8 步长句，也删掉"任务在服务端执行"。）

### 反面 vs 正面：为什么

**错误示范**（`ComputationalPage.js:160-164` 原样）
> 你好！我是计算社会科学助手，擅长 Python 爬虫、数据分析、可视化和机器学习建模。
> 你可以：
> · 在右侧编辑器中直接编写并运行 Python 代码

**正确示范**
> 计算社会科学 · 爬虫、分析、可视化、建模

**为什么**：原句做了三件用户不需要的事——(1) 用"你好！我是……擅长……"把系统当成一个人来介绍，用户此刻只想知道"这里能干什么"；(2) 用"你可以："开启一个列表，把界面已经表达的操作再讲一遍，等于承认界面不自明；(3) "在右侧编辑器中"是空间指路，一旦布局改动（这在移动端必然发生）就变成假话。改写后只保留**能力名词**，与右侧真实存在的功能一一对应，字数从 60+ 降到 18，且不会随布局过期。

---

## 6 反思与不可删清单

### 6.1 看着啰嗦但必须保留（建议只压字数，不删语义）

| 类别 | 条目 | 处理方式 |
|---|---|---|
| 数据安全 / 凭证 | `ResearchWorkspace.js:1810`"下载会带上你的登录凭证，链接请勿外传。" | 原样保留 |
| 不可逆操作 | `SettingsPage.js:89/:98` 清除历史不可撤销；`ResearchWorkspace.js:1265` 取消=终止且产出不可续；`TaskStream.js:179` 取消终止任务 | 保留"不可恢复/不可续"四字，删其余修饰 |
| 冲突与范围 | `ResearchWorkspace.js:1165` 原文档不覆盖、原文改动则拒绝；`:1122` 只应用勾选补丁；`RevisionDiff.js:265` 保护数字/日期/人名/引文 | 全保留，只删错误码 |
| 计费 | `PricingPage.js:12/:14/:23` 永久有效、有效期、按量；`AboutPage.js:75` 年付 8 折；`ResearchWorkspace.js:1541` 免费能力边界 | 全保留；/30天 → /月 |
| 结论边界 | `DiagnosisReport.js:39/:56/:84` 结论只覆盖已分析内容、不等于达发表标准 | 全保留，删"后端"二字 |
| 恢复指引 | `api.js:41` 网络中断重试；`researchApi.js:502` 自动重试中；`AuthPage.js:84` 收不到验证码改用密码；`RevisionDiff.js:274` 重新诊断 | 全保留 |
| 上传限制 | `DocumentUpload.js:136` 单文件上限、码点、格式、份数 | 保留数字，删解释性从句 |
| 归档语义 | `ResearchWorkspace.js:1433`、`ProjectList.js:124` 归档 ≠ 删除 | 保留，压到 20 字 |

### 6.2 用户"不要问句 / 不要解释"需要打折扣的 2 种情况

1. **破坏性操作的确认语必须保留询问语义**：`SettingsPage.js:98`"确定要清除所有对话历史吗？"、`ResearchWorkspace.js:1432`"归档这个项目？"。用户要求"不要问句"针对的是**把选择成本转嫁给用户的标题**（"你处于哪个阶段？"），而确认弹窗的问句是**知情同意机制**，删掉会降低安全性。折中：标题仍可写成陈述句"清除全部对话历史"，问句只留在正文一行，且必须带"不可恢复"。
2. **计费、权限、结论边界的解释不能砍**：如 `ResearchWorkspace.js:1541`"上传与数据笺不受影响……开通会员后即可开始全文诊断"、`DiagnosisReport.js:39`"覆盖率之外的部分不构成通过"。这类"解释"是**风险与计费告知**，不是冗余信息；把它们精简成"需开通会员"会直接损失信任，并可能构成计费披露不足。折中：保留事实，删掉其中的技术名词（findings、哈希、VERSION_CONFLICT、Idempotency-Key）。

另有第 3 类需要警惕但不属于"打折扣"：**认证页的"还没有账号？/已有账号？"**（`AuthPage.js:127,157`）是行业惯例的形式，语义上是切换链接而非提问，保留但可改为"没有账号，去注册"。

### 6.3 哪些"精简"会损失信任（不要动）

- `WritingWorkspace.js:449`"网络中断，草稿已保存在本机"——这类**失败点 + 数据落点**的双信息句，删一半就从"可依赖"变成"未知"。
- `DocumentUpload.js:222`"部分解析：诊断只会覆盖已解析内容，未解析部分不计入结论。"——限定语删掉后，用户会以为全文都被审过。
- `RevisionDiff.js:318`"采纳后会生成一份新版本；失败时原文档不受影响，并会说明原因。"——这是采纳动作的**风险对价**，比任何营销语都更能建立信任。
- `TaskStream.js:195`"只停止本页刷新，服务端任务继续执行"——两个近义按钮的唯一区分，删了就是制造误操作。
- `PricingPage` 全部计费口径——此处"啰嗦"= 合规。

### 6.4 产品结构问题（不是文案问题，交设计师 / 代码诊断师）

| 问题 | 证据 | 归属 |
|---|---|---|
| Agent 数量四套口径（7-13 / 13 / 五大 / 五位） | `LandingPage.js:130,152`、`AboutPage.js:37`、`HomePage.js:65`、`PaperGenerationDialog.js:36`、`PaperReviewDialog.js:35`（7 Agent） | 代码诊断师：应单一来源配置 |
| 学科数说 3 实际 4 | `Onboarding.js:24` vs `constants.js:94-99` | 代码诊断师 |
| 图表数说 11 实际 12 | `Onboarding.js:56` vs `constants.js:116-129` | 代码诊断师 |
| 主题数说 4 实际 7，且同一主题四种名字 | `Onboarding.js:69`、`LandingPage.js:10-16`、`SettingsPage.js:48-54,163`、`TopNav.js:174-180` | 设计师命名 + 代码诊断师合并 |
| 价格双源且档位名不同 | `AboutPage.js:61` vs `PricingPage.js:14,15` | 产品/计费：必须单一价目源 |
| AgentPage 导航三套命名 + 硬编码计数（当前/0/1/0） | `AgentPage.js:231-234,276-278,574-578` | 代码诊断师：计数接真实数据 |
| 假进度四步写死 | `AgentPage.js:295` | 代码诊断师：改为真实事件流 |
| 两套阶段模型（探索/规划/写作/修改 vs 我暂无思路/已有思路/已有架构） | `ReadinessPage.js:8-11` vs `constants.js:110-114` | 产品：先定一套 |
| "全局搜索即将上线"假入口 | `TopNav.js:168` | 代码诊断师：未实现先下架 |
| 写作正文模板里塞 Markdown 教学 | `WritingWorkspace.js:21-29` | 代码诊断师 + 设计师：模板应留空或仅一行 |
| 研究工作区 8 步流程过长 | `ResearchWorkspace.js:1348,2122` | 设计师：先拆步骤分组，文案只是症状 |
| Markdown 语法提示与检测面板说教重叠 | `WritingWorkspace.js:708,746`、`writingChecker.js:252,282,287` | 设计师：检测面板只报缺陷与定位，不授课 |

---

### 附：本次审计的总体判断

ScholarMind 的文案问题不是"写得不好看"，而是**三种声音在同一页里打架**：产品营销腔（"赋能""一键""顶刊水平"）、工程自述腔（"服务端编排""Idempotency-Key""不会假装成功"）、客服腔（"你好！我是……你可以……"）。三者都在替用户说话，唯独没有"研究者在工作"这一种声音。

建议一次性切换到一个声部：**陈述句 + 名词短语 + 动词按钮**，把"我们做了什么"换成"你能拿到什么"，把"系统怎么保证"换成"哪一步可回溯"。字数自然下降 40%，而不可删的安全、计费、结论边界条款反而更显眼。
