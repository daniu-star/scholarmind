from typing import Optional
from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict
from pathlib import Path

# ── 绝对路径锚点（P0 Task 5.1/5.2）──────────────────────────
# PROJECT_ROOT 指向 src/backend/ 目录，与启动 cwd 无关。
# 所有 data 目录字段在 Settings.model_post_init 中基于 PROJECT_ROOT 解析为绝对 Path。
PROJECT_ROOT: Path = Path(__file__).resolve().parent
WORKSPACE_ROOT: Path = PROJECT_ROOT.parent.parent
DATA_ROOT: Path = PROJECT_ROOT / "data"


def _is_placeholder_key(value: str) -> bool:
    """判断敏感配置值是否为占位符（未配置真实值）

    P0 修复: 通用化占位符识别，覆盖以下模式（不区分大小写）：
    - 空字符串
    - YOUR_ 开头或包含
    - _HERE 包含
    - XXXX 包含
    - your-domain.com 包含
    - example.com 包含
    - placeholder 包含
    - changeme 包含
    - dev-auto- 开头（自动生成的开发密钥）
    """
    if value is None:
        return True
    if not isinstance(value, str):
        return False
    v = value.strip()
    if not v:
        return True
    lower = v.lower()
    if (
        lower.startswith("your_")
        or "your_" in lower
        or "_here" in lower
        or "xxxx" in lower
        or "your-domain.com" in lower
        or "example.com" in lower
        or "placeholder" in lower
        or "changeme" in lower
        or lower.startswith("dev-auto-")
    ):
        return True
    # 全 x（如 xxxxxxxxxxxxxx）
    stripped = v.replace("-", "").replace("_", "")
    if stripped and set(stripped) == {"x"}:
        return True
    return False


class Settings(BaseSettings):
    # ── 版本号(统一管理,避免多处硬编码) ──────────────────
    VERSION: str = "3.0.0"

    # ── 环境配置 ────────────────────────────────────────────
    ENVIRONMENT: str = "development"  # "development" | "production" | "test"
    BASE_URL: str = "http://localhost:8000"  # P0: 生产环境必须配置为公网域名
    # P0 修复：默认 DEBUG=False（fail-secure），开发环境显式设置 DEBUG=true
    DEBUG: bool = False
    DEEPSEEK_API_KEY: str = ""
    DEEPSEEK_BASE_URL: str = "https://api.deepseek.com"
    DEEPSEEK_MODEL: str = "deepseek-chat"
    # Flash/Pro 双模型配置（前端 toggle 切换，后端根据 request.model 动态选择）
    DEEPSEEK_MODEL_FLASH: str = "deepseek-v4-flash"
    DEEPSEEK_MODEL_PRO: str = "deepseek-v4-pro"

    # ── LLM 底座（OpenAI 兼容网关）────────────────────────────
    # "deepseek" = 官方 https://api.deepseek.com（默认）
    # "zhinao"   = 360 智脑网关 https://api.360.cn/v1
    # 选 zhinao 时下面的 ZHINAO_* 会在 model_post_init 覆盖 DEEPSEEK_*，
    # 各业务读取点（llm_client / agent_service / health）无需改动。
    LLM_PROVIDER: str = "deepseek"
    ZHINAO_API_KEY: str = ""
    ZHINAO_BASE_URL: str = "https://api.360.cn/v1"
    ZHINAO_MODEL: str = "deepseek/deepseek-v4.1-flash"
    ZHINAO_MODEL_FLASH: str = "deepseek/deepseek-v4.1-flash"
    ZHINAO_MODEL_PRO: str = "deepseek/deepseek-v4-pro"
    # 素材生成通道（Seedream / 火山方舟）。留空即「生成能力不可用」，
    # 不报错、不影响检索通道 —— 评审会 3.2 的降级要求。
    SEEDREAM_API_KEY: str = ""
    ARK_API_KEY: str = ""

    # 360 网关的 deepseek 系列默认开思维链：不关的话流式只吐 reasoning_content
    # （llm_client 不读该字段），且短 max_tokens 下 content 为空、finish_reason=length。
    LLM_DISABLE_THINKING: bool = False

    # ── LLM 客户端鲁棒性配置 ────────────────────────────────
    LLM_TIMEOUT: int = Field(default=60, ge=5, le=300, description="LLM 调用超时（秒）")
    LLM_MAX_RETRIES: int = Field(default=3, ge=0, le=10, description="LLM 调用最大重试次数")
    LLM_RETRY_INITIAL_DELAY: float = Field(default=1.0, ge=0.1, le=10.0, description="LLM 重试初始退避（秒）")

    UPLOAD_DIR: str = "data/uploads"
    SKILLS_DIR: str = "data/skills"
    # External skill roots are read-only sources. They are registered at runtime
    # and are only injected into a chat when explicitly selected.
    SKILL_SOURCE_DIRS: list[str] = [
        "C:/Users/13067/.trae-cn/skills",
    ]
    CHARTS_DIR: str = "data/charts"
    CONVERSATIONS_DIR: str = "data/conversations"

    MAX_FILES_PER_SESSION: int = 15
    MIN_FILES_PER_SESSION: int = 1
    MAX_FILE_SIZE_MB: int = 20

    # ── 研究模块（PRD v1.0 R0，FR-03/FR-04/§9）────────────────────────
    # 这些值是产品契约，改动必须同步 docs/prd 与验收矩阵。
    RESEARCH_ENABLED: bool = True
    # 单文件 20MiB（FR-03）；整段 multipart 留 2MiB 表单开销余量。
    RESEARCH_MAX_FILE_MB: int = 20
    RESEARCH_MAX_MULTIPART_BYTES: int = 22 * 1024 * 1024
    # R1 容量：每项目 50 文件、每用户 1GiB。
    RESEARCH_MAX_FILES_PER_PROJECT: int = 50
    RESEARCH_MAX_USER_STORAGE_BYTES: int = 1024 * 1024 * 1024
    # 解析与分析上限（FR-04/FR-05）。
    RESEARCH_MAX_PAGES: int = 200
    RESEARCH_MAX_CODEPOINTS: int = 200_000
    # 预算（§9）：每用户并发 1、系统总并发 3、排队 300s、任务 1200s。
    RESEARCH_MAX_CONCURRENT_PER_USER: int = 1
    RESEARCH_MAX_CONCURRENT_SYSTEM: int = 3
    RESEARCH_QUEUE_TIMEOUT_SECONDS: int = 300
    # 任务租约：worker 崩溃后，其它执行器要等到租约过期才能接管。
    # 恢复演练会把它调小（默认 1200s 与 PRD §9 的单任务 1200s 对齐）。
    RESEARCH_TASK_LEASE_SECONDS: int = 1200
    RESEARCH_TASK_TIMEOUT_SECONDS: int = 1200
    # 单任务调用预算：诊断 160 次、修改 128 次、100000 tokens。
    RESEARCH_REVIEW_MAX_MODEL_CALLS: int = 160
    RESEARCH_REVISION_MAX_MODEL_CALLS: int = 128
    RESEARCH_MAX_TOKENS_PER_TASK: int = 100_000
    # 事件流：客户端落后超过该条数则 410 EVENT_HISTORY_EXPIRED。
    RESEARCH_EVENT_HISTORY_LIMIT: int = 5_000
    # 幂等键强制（PRD §8.2：POST /tasks、/resume、/retry、/apply、/exports
    # 要求 Idempotency-Key）。关闭仅用于兼容旧调用方，不进入正式发布。
    RESEARCH_REQUIRE_IDEMPOTENCY_KEY: bool = True
    # 事件流（SSE）：单次连接最长保持时间与轮询间隔。曾因未在此声明，
    # routers/research.py 只能 getattr 兜底 60s，导致排队中的任务事件流要等
    # 60 秒才吐出第一帧（R0_VERIFICATION.md 偏差 ②）。
    RESEARCH_SSE_MAX_SECONDS: float = 60.0
    RESEARCH_SSE_POLL_SECONDS: float = 0.5
    # 研究域模型默认开启"关闭思维链"。原因（2026-11-20 实测）：deepseek-v4-flash
    # 的推理 token 与正文输出共享 max_tokens；审稿提示词下推理会把 2048
    # 全部吃光，finish_reason=length 且 content 为空，被诚实地判为
    # MODEL_OUTPUT_EMPTY。结构化 JSON 诊断不需要长思维链，关闭后输出稳定。
    # 置 False 可恢复默认行为（仍会在空内容时按 finish_reason 诊断一次）。
    RESEARCH_DISABLE_MODEL_THINKING: bool = True
    # 单次模型调用的正文输出上限。曾硬编码 2048：密集窗口的诊断 JSON 会被
    # 截断（Expecting ',' delimiter），流水线按契约判为不可解析（2026-11-20
    # 真实语料实测）。8192 给结构化输出留出余量；若仍 finish_reason=length，
    # runtime 会自动关闭思维链并把上限翻倍重试（最多两次），再失败才降级。
    RESEARCH_MODEL_MAX_OUTPUT_TOKENS: int = 8192
    # ── R2（T22/T21）：图表独立开放与评估替身 ────────────────────────
    # 只有"数据数值、单位与显示范围"确定性校验全部通过后才允许打开；
    # 关闭时 /capabilities 必须如实报 disabled，图表入口拒绝而不是降级成示例数据。
    ENABLE_VERIFIED_CHARTS: bool = False
    # 图表数据上限，避免把整篇 200 页论文当表格渲染。
    RESEARCH_CHART_MAX_ROWS: int = 5_000
    # 浏览器 E2E / 本地演算用的确定性替身模型。默认关闭；生产环境强制忽略，
    # 且任何用它跑出的结果都不得当作"真实模型质量"结论（T21 要求真人盲评）。
    RESEARCH_MODEL_STUB: bool = False
    # ── FR-06：来源解析适配器（P0-03） ────────────────────────────────
    # 关闭后 resolve_citations 恒返回 unresolved 且 degraded=True（旧行为）。
    # 打开时启动阶段注册 DOI→Crossref 适配器；只解析 DOI，不猜自由文本引用。
    SOURCE_LOOKUP_ENABLED: bool = True
    # Crossref works 端点；自建代理时可覆盖。
    CROSSREF_ENDPOINT: str = "https://api.crossref.org/works"
    # 关闭 ChromaDB/向量服务后台预热。测试与浏览器 E2E 必须置 True：
    # 预热线程会 import torch/sentence-transformers（首次数分钟且持有 GIL），
    # 在这台机器上曾把事件循环饿到「startup complete 后 7 分钟才响应
    # /api/v1/health」，E2E 因健康检查 90s 超时误判为环境缺失。
    # 生产默认 False；RAG 首次真实调用仍会懒加载。
    DISABLE_VECTOR_PREWARM: bool = False
    # 无服务器托管（Vercel 等）：任务由客户端触发 POST /tasks/{id}/run
    SERVERLESS_MODE: bool = False
    # 无服务器环境没有 Redis，高成本端点（如 Agent 对话）默认 fail closed，
    # 会让整个功能 503。开启后面改为进程内限流兜突发；用户级额度仍由
    # EntitlementService 逐次扣减，所以不会因为换了限流实现而放开成本。
    SERVERLESS_LOCAL_RATE_LIMIT: int = 8  # 每分钟每用户
    # ── 研究域私有全文检索：可选的本地 embedding 后端（FR-05）──────────
    # 留空 = 纯词法检索（默认，诚实标注 degraded=True）。填写本机已缓存的
    # sentence-transformers 模型名（如 "BAAI/bge-small-zh-v1.5"）后，检索会在
    # 同一授权范围内改用余弦相似度，并把 retrieval_method 标为 "vector"。
    # 默认 local_files_only：不联网下载；模型缺失时降级词法并记录可解释原因。
    RESEARCH_EMBEDDING_MODEL: Optional[str] = None
    RESEARCH_EMBEDDING_DEVICE: str = "cpu"
    RESEARCH_EMBEDDING_BATCH_SIZE: int = 32
    # 仅在明确允许时联网下载模型；离线/受控环境保持 False。
    RESEARCH_EMBEDDING_ALLOW_DOWNLOAD: bool = False

    # ── 上下文压缩代理（billion-context / ACP，可选）────────────────────
    # 留空 = 直连 DEEPSEEK_BASE_URL（默认，行为与历史版本一致）。
    # 填写后所有模型调用改走本地压缩代理，例如：
    #   LLM_PROXY_BASE_URL=http://127.0.0.1:8790/bili/https://api.deepseek.com/v1
    # 代理按会话（session header）折叠历史，降低长对话的输入 token。
    # 启动方式见 scripts/start_bili_proxy.py 与 docs/reports/BILLION_CONTEXT.md。
    LLM_PROXY_BASE_URL: Optional[str] = None
    # 会话标识头：同值的请求共享压缩状态（billion-context 默认 x-acp-session）。
    LLM_PROXY_SESSION_HEADER: str = "x-acp-session"
    # 压缩会触发代理内部的“侧请求”（总结旧历史），耗时明显长于直连。
    LLM_PROXY_TIMEOUT_SECONDS: float = 180.0

    ALLOWED_EXTENSIONS: set = {"csv", "xlsx", "json", "pdf", "docx", "md", "txt", "r", "py", "ipynb", "tex", "bib"}

    CORS_ORIGINS: list = [
        "https://www.quannengyanjiu.cn",
        "https://quannengyanjiu.cn",
        "http://localhost:5173",
        "http://127.0.0.1:5173",  # Vite 前端
        "http://localhost:8080",
        "http://127.0.0.1:8080",  # 备用
        "http://localhost:8000",
        "http://127.0.0.1:8000",  # 后端直连
    ]
    CORS_ALLOW_ALL_IN_DEV: bool = False  # P0 修复：默认关闭全放通，开发环境显式开启

    # Redis & Celery
    REDIS_URL: str = "redis://localhost:6379/0"
    CELERY_BROKER_URL: str = "redis://localhost:6379/0"
    CELERY_RESULT_BACKEND: str = "redis://localhost:6379/1"

    # 数据库 & 向量数据库
    CHROMA_DIR: str = "data/chroma"
    DB_PATH: str = "data/scholarmind.db"

    # 爬虫配置
    CRAWL_RATE_LIMIT: float = 3.0  # 请求间隔（秒）
    CRAWL_MAX_RETRIES: int = 3  # 最大重试次数
    CRAWL_DATA_RETENTION_DAYS: int = 30  # 数据保留天数

    # RAG 配置
    RAG_TOP_K: int = 5
    # 每条素材注入模型的最大字符数（P1-01：200 字只够一句摘要，读不出方法学）
    RAG_SNIPPET_CHARS: int = 400
    RAG_EMBEDDING_MODEL: str = "paraphrase-multilingual-MiniLM-L12-v2"

    # 数据源 URL
    WANFANG_BASE_URL: str = "https://www.wanfangdata.com.cn"
    WEIPU_BASE_URL: str = "https://qikan.cqvip.com"

    # ── 本地论文库 ──
    LOCAL_PAPERS_DIR: str = "C:/Users/13067/.trae-cn/数据库/论文"
    LOCAL_MD_FILES_DIR: str = "C:/Users/13067/.trae-cn/数据库/md_files"
    LOCAL_ANALYSIS_DIR: str = "C:/Users/13067/.trae-cn/数据库/scholar_analysis"

    # ── CNKI 反爬配置 ──
    CNKI_TLS_IMPERSONATE: str = Field(
        default="chrome124",
        description="curl_cffi TLS 指纹模拟目标 (chrome120/chrome121/chrome123/chrome124)",
    )
    CNKI_MASTER_URL: str = Field(
        default="http://localhost:8100",
        description="cnki-downloader Master 节点地址",
    )
    CNKI_MASTER_ENABLED: bool = Field(
        default=False,
        description="是否启用 cnki-downloader Master 搜索桥接",
    )
    CNKI_CAPTCHA_API_KEY: str = Field(
        default="",
        description="外部打码平台 API Key (capsolver/2captcha)",
    )

    # ── 学术搜索配置 ──
    SEMANTIC_SCHOLAR_API_KEY: Optional[str] = Field(
        default=None,
        description="Semantic Scholar API Key（可选，无 key 使用免费 tier）",
    )
    SEMANTIC_SCHOLAR_BASE_URL: str = Field(
        default="https://api.semanticscholar.org/graph/v1",
        description="Semantic Scholar API 基础 URL",
    )
    ARXIV_BASE_URL: str = Field(
        default="https://export.arxiv.org/api/query",
        description="arXiv API 基础 URL",
    )
    ACADEMIC_SEARCH_TIMEOUT: int = Field(
        default=15,
        ge=5,
        le=60,
        description="学术搜索超时时间（秒）",
    )
    ACADEMIC_SEARCH_MAX_CONCURRENT: int = Field(
        default=5,
        ge=1,
        le=20,
        description="学术搜索最大并发数据源数",
    )
    ACADEMIC_SEARCH_CACHE_TTL: int = Field(
        default=1800,
        ge=60,
        le=7200,
        description="学术搜索缓存 TTL（秒，默认 30 分钟）",
    )

    # ── 新增：异步 ORM 数据库配置 ──────────────────────────
    DATABASE_URL: str = "sqlite+aiosqlite:///data/scholarmind_orm.db"

    # ── 新增：结构化日志配置 ────────────────────────────────
    LOG_LEVEL: str = "INFO"
    LOG_FORMAT: str = "json"  # "json" | "console"

    # ── 新增：速率限制配置 ──────────────────────────────────
    RATE_LIMIT_REQUESTS: int = 60  # 每分钟最大请求数
    RATE_LIMIT_ENABLED: bool = True
    # 限流身份解析：受信任代理 IP（逗号分隔），仅当直连客户端 IP 在此集合内时
    # 才信任 X-Forwarded-For 最左值作为真实客户端 IP；默认仅信任本地回环。
    RATE_LIMIT_TRUSTED_PROXIES: str = "127.0.0.1,::1"

    # ── Task 24: Pipeline 与 Agent 配置项（抽取自硬编码常量）──
    MAX_HISTORY_MESSAGES: int = 40
    PIPELINE_MAX_CONCURRENCY: int = 3
    PIPELINE_TIMEOUT_SECONDS: int = 600
    PIPELINE_ROUND_TIMEOUT_SECONDS: int = 120
    PIPELINE_HEARTBEAT_INTERVAL_SECONDS: int = 15
    PIPELINE_PROGRESS_SYNC_INTERVAL_SECONDS: int = 3

    # ── Paper Review Pipeline 配置 ──────────────────────────
    REVIEW_MAX_CONCURRENCY: int = 2
    REVIEW_TIMEOUT_SECONDS: int = 600
    REVIEW_ROUND_TIMEOUT_SECONDS: int = 120

    # ── P0 Task 1.1：代码执行入口总开关 ─────────────────────
    # 默认 False：生产环境必须显式 CODE_EXECUTION_ENABLED=true 才注册
    # /api/v1/code-execution/* 路由，且即便启用也强制管理员鉴权 + 审计日志。
    CODE_EXECUTION_ENABLED: bool = False

    # ── P0 Task 2.1：支付回调总开关 ─────────────────────────
    # 默认 False：生产环境必须显式 PAYMENT_ENABLED=true 才注册
    # /api/v1/payment/{alipay,wechat}/notify 回调路由。
    # PAYMENT_VERIFY_REQUIRED=True 时强制验签；False 仅用于本地联调。
    PAYMENT_ENABLED: bool = False
    PAYMENT_VERIFY_REQUIRED: bool = True

    # ── P0 Task 1.3：管理员用户名白名单 ─────────────────────
    # require_admin 依赖据此判定；逗号分隔。生产环境通过环境变量配置。
    ADMIN_USERNAMES: str = "admin"

    # ── 认证配置 ──
    # Task 16: 移除 default_factory 自动生成逻辑，改为空字符串默认值。
    # 开发环境由 core/events.py startup 检测空值后生成临时密钥并 warning；
    # 生产环境由 validate_production() 强制校验非空且非占位符。
    JWT_SECRET_KEY: str = Field(
        default="",
        description="JWT 签名密钥：生产环境必须通过环境变量显式设置（dev 环境留空将自动生成临时密钥）",
    )
    JWT_ALGORITHM: str = "HS256"
    JWT_ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24  # 1 天
    JWT_REFRESH_TOKEN_EXPIRE_DAYS: int = 30
    PASSWORD_MIN_LENGTH: int = 8

    # ── 免费配额 ──
    FREE_TIER_TOKEN_LIMIT: int = 1000000  # 1M tokens
    FREE_TIER_MODEL: str = "flash"
    PRO_TIER_TOKEN_LIMIT: int = 10000000  # 10M tokens
    FREE_CHAT_LIMIT: int = 20
    # 新注册用户的一次完整体验：试用期内可跑全文诊断与修改建议，
    # 让用户在“自己的论文”上看到价值，再决定是否购买。
    FREE_TRIAL_DAYS: int = 7
    FREE_TRIAL_PIPELINE_CREDITS: int = 3
    # 试用额度按用途拆开：修改建议 credits 覆盖「采纳修改」，生成 credits 覆盖
    # 「写作/大纲生成」。默认只给修改额度，避免试用被拿去跑写作。
    FREE_TRIAL_GENERATION_CREDITS: int = 0

    # ── 微信支付 ──
    WECHAT_PAY_APP_ID: str = ""
    WECHAT_PAY_MCH_ID: str = ""
    WECHAT_PAY_PRIVATE_KEY: str = ""
    WECHAT_PAY_CERT_SERIAL_NO: str = ""
    WECHAT_PAY_APIV3_KEY: str = ""
    WECHAT_PAY_PLATFORM_PUBLIC_KEY: str = ""
    WECHAT_PAY_PLATFORM_CERT: str = ""
    WECHAT_PAY_NOTIFY_URL: str = "https://your-domain.com/api/v1/payment/wechat/notify"

    # ── 支付宝 ──
    ALIPAY_APP_ID: str = ""
    ALIPAY_PRIVATE_KEY: str = ""
    ALIPAY_PUBLIC_KEY: str = ""
    ALIPAY_NOTIFY_URL: str = "https://your-domain.com/api/v1/payment/alipay/notify"
    ALIPAY_RETURN_URL: str = ""  # 空则由 BASE_URL 拼接
    ALIPAY_SELLER_ID: str = ""
    ALIPAY_SANDBOX: bool = True

    # P1 Task 17：套餐定价已迁移至 services/entitlement_service.py 的 PRODUCTS 字典
    # （amount_cents 字段，单位：分）。config 不再持有 PRO_MONTHLY_PRICE/PRO_YEARLY_PRICE，
    # 消除"价格双源"导致配置与代码不一致的风险。

    # ── 新增：后台任务配置 ──────────────────────────────────
    TASK_BACKEND: str = "background"  # "celery" | "background"

    # ── 邮箱验证码配置（支持 QQ/163/126/Gmail/Outlook 等主流邮箱）──
    # SMTP_HOST 和 SMTP_PORT 留空（不设环境变量）时，从 SMTP_USER 邮箱域名自动检测
    SMTP_HOST: str = Field(default="", description="留空则自动检测")
    SMTP_PORT: int = Field(default=0, description="0=自动检测，465=SSL，587=STARTTLS")
    SMTP_USER: str = Field(default="", description="发件邮箱地址")
    SMTP_PASSWORD: str = Field(default="", description="邮箱授权码")
    SMTP_FROM_NAME: str = "ScholarMind"
    RESEND_API_KEY: str = Field(default="", description="Resend API Key（绕过 Railway SMTP 限制）")
    RESEND_FROM_DOMAIN: str = Field(
        default="", description="Resend 已验证的发件域名（如 quannengyanjiu.cn），留空则使用 resend.dev"
    )
    VERCEL_EMAIL_PROXY_URL: str = Field(
        default="", description="Vercel 邮件代理函数 URL（如 https://www.quannengyanjiu.cn/api/send-email）"
    )
    VERCEL_EMAIL_PROXY_KEY: str = Field(default="", description="Vercel 邮件代理认证密钥")
    VERIFICATION_CODE_EXPIRE_MINUTES: int = 5
    VERIFICATION_CODE_LENGTH: int = 6
    VERIFICATION_CODE_RATE_LIMIT_SECONDS: int = 60

    # ── 支付模式（v2.0: 个人收款码已移除，统一走 API 网关 + 回调 + 轮询）─

    # P0 Task 5.2: env_file 使用基于 PROJECT_ROOT 的绝对路径，不依赖进程 cwd。
    model_config = SettingsConfigDict(
        env_file=str(WORKSPACE_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",  # P0 修复: 兼容 CI/CD 注入的 BUILD_ID 等环境变量
    )

    def model_post_init(self, __context) -> None:
        """P0 Task 5.1: 将所有目录字段解析为绝对路径。

        - UPLOAD_DIR / SKILLS_DIR / CHARTS_DIR / CONVERSATIONS_DIR / CHROMA_DIR / DB_PATH
          若为相对路径，则基于 PROJECT_ROOT 解析为绝对路径（等价于原 cwd=src/backend
          时的相对路径行为）。先 expanduser 展开 ~。
        - DATABASE_URL 若为 sqlite 相对路径，则重建为基于 PROJECT_ROOT 的绝对 URL。
        这样无论从哪个 cwd 启动 uvicorn，所有路径都解析到同一绝对位置。
        """
        super().model_post_init(__context)

        # LLM 底座切换：把所选网关的凭据与模型名覆盖到通用 DEEPSEEK_* 键上，
        # 这样 llm_client / agent_service / health / model_policy 等既有读取点全部生效。
        provider = (self.LLM_PROVIDER or "deepseek").strip().lower()
        # 没有密钥时不要半切换：否则 base_url 指向 360、密钥却是官方的，报错会更难懂。
        # 这也让「删掉 ZHINAO_* 即自动回到官方」成立。
        if provider in ("zhinao", "360", "zhinao360") and self.ZHINAO_API_KEY:
            self.DEEPSEEK_API_KEY = self.ZHINAO_API_KEY
            self.DEEPSEEK_BASE_URL = self.ZHINAO_BASE_URL
            self.DEEPSEEK_MODEL = self.ZHINAO_MODEL
            self.DEEPSEEK_MODEL_FLASH = self.ZHINAO_MODEL_FLASH
            self.DEEPSEEK_MODEL_PRO = self.ZHINAO_MODEL_PRO
            self.LLM_DISABLE_THINKING = True

        _dir_fields = (
            "UPLOAD_DIR",
            "SKILLS_DIR",
            "CHARTS_DIR",
            "CONVERSATIONS_DIR",
            "CHROMA_DIR",
            "DB_PATH",
        )
        for field_name in _dir_fields:
            value = getattr(self, field_name)
            # expanduser 展开 ~ / ~user，避免把 home 目录相对路径误拼到 PROJECT_ROOT 下
            p = Path(value).expanduser()
            if not p.is_absolute():
                p = PROJECT_ROOT / p
            setattr(self, field_name, str(p))

        # SQLite URL 由绝对路径构建（仅处理 sqlite 相对 URL，避免误改 PostgreSQL）
        db_url = self.DATABASE_URL
        if ":///" in db_url:
            prefix, _, path_part = db_url.partition(":///")
            if prefix.startswith("sqlite"):
                p = Path(path_part).expanduser()
                if not p.is_absolute():
                    p = PROJECT_ROOT / p
                # 使用 as_posix() 统一为正斜杠，避免 Windows 反斜杠在 URL 中转义
                self.DATABASE_URL = f"{prefix}:///{p.resolve().as_posix()}"

    def ensure_dirs(self):
        # 无服务器运行时（Vercel 等）根目录只读：目录创建失败不应让应用起不来，
        # 由平台可写目录（如 /tmp）承担缓存类数据，失败仅告警。
        for d in [self.UPLOAD_DIR, self.SKILLS_DIR, self.CHARTS_DIR, self.CONVERSATIONS_DIR, self.CHROMA_DIR]:
            try:
                Path(d).mkdir(parents=True, exist_ok=True)
            except OSError:
                continue
        for extra in (Path(self.DB_PATH).parent,):
            try:
                extra.mkdir(parents=True, exist_ok=True)
            except OSError:
                pass
        if self.DATABASE_URL.lower().startswith("sqlite"):
            db_path = self.DATABASE_URL.partition(":///")[2]
            try:
                Path(db_path).expanduser().parent.mkdir(parents=True, exist_ok=True)
            except OSError:
                pass

    def get_cors_origins(self) -> list:
        """获取 CORS 允许的来源列表

        安全策略:
        - 生产环境(ENVIRONMENT=production)强制只使用 CORS_ORIGINS 白名单
        - 开发环境且 CORS_ALLOW_ALL_IN_DEV=True 时返回 ["*"](仅限非生产)
        - 测试环境使用 CORS_ORIGINS 白名单
        """
        if self.ENVIRONMENT == "production":
            return self.CORS_ORIGINS

        if self.CORS_ALLOW_ALL_IN_DEV and self.ENVIRONMENT != "test":
            return ["*"]

        # 开发环境：白名单 + null origin（file:/// 双击 HTML 本地调试）
        origins = list(self.CORS_ORIGINS)
        if "null" not in origins:
            origins.append("null")
        return origins

    def get_cors_allow_credentials(self) -> bool:
        """获取 CORS allow_credentials 配置

        安全策略：当 allow_origins 为 ["*"] 时强制 False，避免浏览器拒绝+CSRF 风险
        """
        if self.get_cors_origins() == ["*"]:
            return False
        return True

    def validate_production(self) -> None:
        """生产环境安全校验：启动时检查关键配置"""
        if self.ENVIRONMENT != "production":
            return
        errors: list[str] = []
        # Task 16.2: 显式校验非空且非占位符（双保险：_is_placeholder_key 已覆盖空字符串，此处显式化便于排查）
        if not self.JWT_SECRET_KEY or _is_placeholder_key(self.JWT_SECRET_KEY):
            errors.append("JWT_SECRET_KEY 未设置或仍为占位符/自动生成的开发密钥，生产环境必须显式设置")
        if len(self.JWT_SECRET_KEY) < 32:
            errors.append("JWT_SECRET_KEY 长度不足 32 字符，存在被暴力破解风险")
        if self.DEBUG:
            errors.append("DEBUG=True 不应在生产环境启用")
        if self.CORS_ALLOW_ALL_IN_DEV:
            errors.append("CORS_ALLOW_ALL_IN_DEV=True 不应在生产环境启用")
        # P0 修复: DEEPSEEK_API_KEY 占位符校验（保留原有校验，使用通用 _is_placeholder_key）
        if _is_placeholder_key(self.DEEPSEEK_API_KEY):
            errors.append("DEEPSEEK_API_KEY 未设置或仍为占位符，生产环境必须显式设置真实密钥")
        if self.PAYMENT_ENABLED:
            # 支持部分配置：允许只启用支付宝或只启用微信支付（无需同时配置两者）
            alipay_configured = bool(self.ALIPAY_APP_ID)
            wechat_configured = bool(self.WECHAT_PAY_APP_ID)
            if not alipay_configured and not wechat_configured:
                errors.append("支付已启用但未配置任何支付方式，请至少配置支付宝或微信支付凭证")
            # 支付宝凭证校验（仅当配置了支付宝时）
            if alipay_configured:
                alipay_fields = (
                    "ALIPAY_APP_ID",
                    "ALIPAY_PRIVATE_KEY",
                    "ALIPAY_PUBLIC_KEY",
                    "ALIPAY_SELLER_ID",
                )
                alipay_missing = [name for name in alipay_fields if not getattr(self, name)]
                if alipay_missing:
                    errors.append("支付宝凭证不完整: " + ", ".join(alipay_missing))
                if not self.ALIPAY_NOTIFY_URL.startswith("https://"):
                    errors.append("ALIPAY_NOTIFY_URL 必须使用公网 HTTPS")
                if _is_placeholder_key(self.ALIPAY_NOTIFY_URL):
                    errors.append("ALIPAY_NOTIFY_URL 仍为占位符（如 your-domain.com），请配置真实公网域名")
                if _is_placeholder_key(self.ALIPAY_APP_ID):
                    errors.append("ALIPAY_APP_ID 仍为占位符，请配置真实值")
                if _is_placeholder_key(self.ALIPAY_PRIVATE_KEY):
                    errors.append("ALIPAY_PRIVATE_KEY 仍为占位符，请配置真实值")
            # 微信支付凭证校验（仅当配置了微信支付时）
            if wechat_configured:
                wechat_fields = (
                    "WECHAT_PAY_APP_ID",
                    "WECHAT_PAY_MCH_ID",
                    "WECHAT_PAY_PRIVATE_KEY",
                    "WECHAT_PAY_CERT_SERIAL_NO",
                    "WECHAT_PAY_APIV3_KEY",
                )
                wechat_missing = [name for name in wechat_fields if not getattr(self, name)]
                if not (self.WECHAT_PAY_PLATFORM_PUBLIC_KEY or self.WECHAT_PAY_PLATFORM_CERT):
                    wechat_missing.append("WECHAT_PAY_PLATFORM_PUBLIC_KEY/WECHAT_PAY_PLATFORM_CERT")
                if wechat_missing:
                    errors.append("微信支付凭证不完整: " + ", ".join(wechat_missing))
                if not self.WECHAT_PAY_NOTIFY_URL.startswith("https://"):
                    errors.append("WECHAT_PAY_NOTIFY_URL 必须使用公网 HTTPS")
                if _is_placeholder_key(self.WECHAT_PAY_NOTIFY_URL):
                    errors.append("WECHAT_PAY_NOTIFY_URL 仍为占位符（如 your-domain.com），请配置真实公网域名")
                if _is_placeholder_key(self.WECHAT_PAY_APP_ID):
                    errors.append("WECHAT_PAY_APP_ID 仍为占位符，请配置真实值")
                if _is_placeholder_key(self.WECHAT_PAY_PRIVATE_KEY):
                    errors.append("WECHAT_PAY_PRIVATE_KEY 仍为占位符，请配置真实值")
            if not self.PAYMENT_VERIFY_REQUIRED:
                errors.append("生产环境 PAYMENT_VERIFY_REQUIRED 必须为 true")
        # P0 修复: SMTP_PASSWORD 占位符校验（仅当 SMTP_USER 非空时）
        if self.SMTP_USER and _is_placeholder_key(self.SMTP_PASSWORD):
            errors.append("SMTP_PASSWORD 仍为占位符，请配置真实邮箱授权码")
        # P1 修复: 生产环境禁止使用 SQLite
        if "sqlite" in self.DATABASE_URL.lower():
            errors.append("生产环境禁止使用 SQLite，请配置 PostgreSQL DATABASE_URL")
        # P1 修复: 支付回调 URL 显式检测 your-domain.com 占位符 —— 仅在支付启用时校验
        # （_is_placeholder_key 实际已覆盖 your-domain.com 检测，此为冗余兜底；移入 PAYMENT_ENABLED 避免阻断核心功能部署）
        if self.PAYMENT_ENABLED:
            _alipay_cfg = bool(self.ALIPAY_APP_ID)
            _wechat_cfg = bool(self.WECHAT_PAY_APP_ID)
            if _alipay_cfg:
                for url_field in ("ALIPAY_NOTIFY_URL", "ALIPAY_RETURN_URL"):
                    url_value = getattr(self, url_field, "")
                    if url_value and "your-domain.com" in url_value:
                        errors.append(
                            f"{url_field} 仍为 your-domain.com 占位符，请配置真实公网 HTTPS 域名（如 https://api.quannengyanjiu.cn/...）"
                        )
            if _wechat_cfg:
                url_value = getattr(self, "WECHAT_PAY_NOTIFY_URL", "")
                if url_value and "your-domain.com" in url_value:
                    errors.append(
                        "WECHAT_PAY_NOTIFY_URL 仍为 your-domain.com 占位符，请配置真实公网 HTTPS 域名（如 https://api.quannengyanjiu.cn/...）"
                    )
        # P1 修复: 生产环境 CORS_ORIGINS 必须包含真实公网域名，不得仅 localhost
        cors_origins_lower = [o.lower() for o in self.CORS_ORIGINS]
        has_public_origin = any(
            o.startswith("https://") and "localhost" not in o and "127.0.0.1" not in o for o in cors_origins_lower
        )
        if not has_public_origin:
            errors.append(
                "CORS_ORIGINS 在生产环境必须包含真实公网 HTTPS 域名（如 https://quannengyanjiu.cn），不得仅含 localhost"
            )
        if errors:
            raise RuntimeError("生产环境配置校验失败:\n  " + "\n  ".join(errors))


settings = Settings()
# P0/P1 修复: ensure_dirs() 和 validate_production() 移至 core/events.py 的 startup 事件中调用，
# 避免模块导入时的文件系统副作用和生产校验。参见 core/events.py。
