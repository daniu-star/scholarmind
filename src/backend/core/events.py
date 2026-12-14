"""
ScholarMind 应用生命周期事件管理
提供 async startup/shutdown 函数供 app.py 的 lifespan 调用
"""
from __future__ import annotations

import secrets
from pathlib import Path
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from ..config import settings
from .logging_config import configure_logging, get_logger

logger = get_logger(__name__)

# 项目根目录与 Alembic 配置位置
PROJECT_ROOT = Path(__file__).resolve().parent.parent.parent
ALEMBIC_INI = Path(__file__).resolve().parent.parent / "alembic.ini"


async def _ensure_schema_columns(engine) -> None:
    """自动补全数据库中缺失的列。

    使用原始 SQL 直接执行 ALTER TABLE，避免 SQLAlchemy inspector 兼容性问题。
    任何异常都被静默捕获，不阻止应用启动。
    """
    from sqlalchemy import text as sa_text

    # 列定义：(表名, 列名, SQL类型, 默认值)
    migrations = [
        ("users", "email", "VARCHAR(128)", None),
        ("users", "email_verified", "BOOLEAN", "FALSE"),
        ("users", "failed_login_attempts", "INTEGER", "0"),
        ("users", "locked_until", "TIMESTAMP WITH TIME ZONE", None),
        # 试用额度拆分（见 m8_trial_credit_split）：SERVERLESS_MODE 不跑 Alembic，
        # 冷启动时用 ADD COLUMN IF NOT EXISTS 兜底，保证插入语句不会因缺列失败。
        ("user_quotas", "trial_generation_credits", "INTEGER", "0"),
        ("user_quotas", "trial_revision_credits", "INTEGER", "0"),
    ]

    # 新表兜底：SERVERLESS_MODE 跳过 Alembic，老库上不会存在 llm_configs。
    # 用 CREATE TABLE IF NOT EXISTS 而不是 Base.metadata.create_all，
    # 避免在托管库上意外重建其它表。
    create_tables = [
        (
            "research_finding_states",
            """CREATE TABLE IF NOT EXISTS research_finding_states (
                task_id VARCHAR(64) NOT NULL,
                finding_id VARCHAR(64) NOT NULL,
                owner_id INTEGER NOT NULL,
                state VARCHAR(16) NOT NULL DEFAULT 'pending',
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
                PRIMARY KEY (task_id, finding_id)
            )""",
        ),
        (
            "llm_configs",
            """CREATE TABLE IF NOT EXISTS llm_configs (
                id INTEGER PRIMARY KEY,
                provider VARCHAR(32) NOT NULL DEFAULT 'deepseek',
                base_url VARCHAR(256) NOT NULL DEFAULT '',
                model_flash VARCHAR(128) NOT NULL DEFAULT '',
                model_pro VARCHAR(128) NOT NULL DEFAULT '',
                api_key_encrypted TEXT NOT NULL DEFAULT '',
                api_key_hint VARCHAR(16) NOT NULL DEFAULT '',
                disable_thinking BOOLEAN NOT NULL DEFAULT FALSE,
                updated_by INTEGER,
                updated_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP
            )""",
        ),
    ]

    try:
        async with engine.connect() as conn:
            for table_name, ddl in create_tables:
                try:
                    await conn.execute(sa_text(ddl))
                    await conn.commit()
                    logger.info(f"schema_auto_fix: ensured table {table_name}")
                except Exception:
                    pass
            for table, col, col_type, default_val in migrations:
                default_clause = f" DEFAULT {default_val}" if default_val else ""
                try:
                    sql = f'ALTER TABLE {table} ADD COLUMN IF NOT EXISTS {col} {col_type}{default_clause}'
                    await conn.execute(sa_text(sql))
                    await conn.commit()
                    logger.info(f"schema_auto_fix: ensured {table}.{col} exists")
                except Exception:
                    # PostgreSQL 旧版不支持 IF NOT EXISTS，回退标准语法
                    try:
                        sql2 = f'ALTER TABLE {table} ADD COLUMN {col} {col_type}{default_clause}'
                        await conn.execute(sa_text(sql2))
                        await conn.commit()
                        logger.info(f"schema_auto_fix: added {table}.{col}")
                    except Exception:
                        pass  # 列已存在或其他非致命错误

            # 试用额度搬家：拆分前免费档用户的试用额度记在 shared_pipeline_credits，
            # 拆分后应落在 trial_revision_credits（幂等：搬完就把 shared 清零）。
            try:
                await conn.execute(sa_text(
                    "UPDATE user_quotas "
                    "SET trial_revision_credits = shared_pipeline_credits, "
                    "    shared_pipeline_credits = 0 "
                    "WHERE plan = 'free' AND shared_pipeline_credits > 0 "
                    "  AND trial_revision_credits = 0"
                ))
                await conn.commit()
            except Exception:
                pass

            # 设备指纹+信任设备表（Alembic 未迁移时的兜底建表）
            # 兼容 SQLite 和 PostgreSQL：使用 IF NOT EXISTS + 通用数据类型
            try:
                await conn.execute(sa_text("""
                    CREATE TABLE IF NOT EXISTS user_devices (
                        id INTEGER PRIMARY KEY AUTOINCREMENT,
                        user_id INTEGER NOT NULL,
                        device_fingerprint VARCHAR(128) NOT NULL,
                        device_name VARCHAR(128),
                        trusted BOOLEAN DEFAULT FALSE,
                        trusted_until TIMESTAMP,
                        last_login_at TIMESTAMP,
                        last_login_ip VARCHAR(45),
                        created_at TIMESTAMP
                    )
                """))
                await conn.commit()
                logger.info("schema_auto_fix: ensured user_devices table exists")
            except Exception:
                # PostgreSQL 用 SERIAL 替代 AUTOINCREMENT，回退重建
                try:
                    await conn.execute(sa_text("""
                        CREATE TABLE IF NOT EXISTS user_devices (
                            id SERIAL PRIMARY KEY,
                            user_id INTEGER NOT NULL,
                            device_fingerprint VARCHAR(128) NOT NULL,
                            device_name VARCHAR(128),
                            trusted BOOLEAN DEFAULT FALSE,
                            trusted_until TIMESTAMP,
                            last_login_at TIMESTAMP,
                            last_login_ip VARCHAR(45),
                            created_at TIMESTAMP
                        )
                    """))
                    await conn.commit()
                    logger.info("schema_auto_fix: ensured user_devices table exists (postgres)")
                except Exception as e:
                    logger.warning(f"schema_auto_fix: user_devices creation failed: {e}")

            # 添加唯一约束和索引（IF NOT EXISTS 不被所有版本支持，try-except 兜底）
            for sql_stmt in (
                "CREATE UNIQUE INDEX IF NOT EXISTS uq_user_device ON user_devices(user_id, device_fingerprint)",
                "CREATE INDEX IF NOT EXISTS idx_user_devices_user_trusted ON user_devices(user_id, trusted)",
            ):
                try:
                    await conn.execute(sa_text(sql_stmt))
                    await conn.commit()
                except Exception:
                    pass
    except Exception as e:
        logger.warning(f"schema_auto_fix non-fatal failure: {e}")


async def startup(app: FastAPI) -> None:
    """应用启动初始化

    在 app.py 的 lifespan 中调用：
        async with asynccontextmanager(lifespan)(app):
            await startup(app)
            yield
            await shutdown(app)
    """
    # P1 Task 14：在 configure_logging 前创建 logs/ 目录，供 RotatingFileHandler 落盘
    # 无服务器运行时（Vercel 等）工作目录只读，mkdir 会直接 500；落盘降级为仅 stdout。
    try:
        Path("logs").mkdir(parents=True, exist_ok=True)
    except OSError as exc:  # pragma: no cover - 只读文件系统
        logger.warning(f"logs_dir_unavailable error={exc}")
    configure_logging()
    # Task 16.3: dev 环境自动生成临时 JWT 密钥（生产环境已由 validate_production 拦截）
    # 必须在 validate_production() 之前执行：dev 环境填充空值，生产环境留空触发校验失败。
    if not settings.JWT_SECRET_KEY:
        if settings.ENVIRONMENT != "production":
            settings.JWT_SECRET_KEY = secrets.token_urlsafe(32)
            logger.warning("JWT_SECRET_KEY not set, generated temporary key for dev environment")
        # 生产环境落入下方 validate_production() 抛 RuntimeError
    # P0 修复：生产环境安全校验移至 startup 事件（避免模块导入时副作用）
    settings.validate_production()
    if settings.PAYMENT_ENABLED and settings.ALIPAY_APP_ID:
        from ..services.payment_gateway import validate_alipay_configuration

        payment_status = validate_alipay_configuration()
        logger.info(
            "payment_configuration_valid "
            f"provider={payment_status['provider']} "
            f"mode={payment_status['mode']} "
            f"rsa_bits={payment_status['rsa_bits']}"
        )
    logger.info(f"ScholarMind API starting up version={settings.VERSION} environment={settings.ENVIRONMENT}")

    # FR-06 / P0-03：注册来源解析适配器（DOI → Crossref）。此前生产从未注册，
    # 导致 resolve_citations 恒为 unresolved；失败只记日志，不阻止启动。
    try:
        from ..research.source_lookup import install_default_adapters

        install_default_adapters()
    except Exception as exc:  # pragma: no cover - 装配失败不应阻塞启动
        logger.warning(f"source_lookup_install_failed error={exc}")

    # 确保目录存在
    settings.ensure_dirs()

    # 创建异步数据库引擎和会话工厂
    from ..db.session import create_async_engine_from_url, create_async_sessionmaker_from_engine

    engine = create_async_engine_from_url()
    session_factory = create_async_sessionmaker_from_engine(engine)

    # 存储到 app.state
    app.state.db_engine = engine
    app.state.db_session_factory = session_factory
    # LLM 连通性标志：由后台探测线程设置（健康检查读取此字段）。
    # 托管环境（Vercel 等）里 fire-and-forget 任务会随调用结束被回收，
    # 探测永远跑不完 —— 此时保持 None 表示「未探测」，而不是谎报 False。
    app.state.llm_reachable = None if settings.SERVERLESS_MODE else False
    app.state.llm_failure_reason = None

    # 开发环境：使用 Alembic 迁移（替代 Base.metadata.create_all）
    # 服务器托管模式（Vercel 等）：表结构由部署时迁移，冷启动不再跑 Alembic。
    if settings.SERVERLESS_MODE:
        pass
    else:
        try:
            from alembic.config import Config as AlembicConfig
            from alembic import command

            alembic_cfg = AlembicConfig(str(ALEMBIC_INI))
            command.upgrade(alembic_cfg, "head")
            logger.info("Alembic migration applied successfully")
        except Exception as e:
            logger.warning(f"Alembic migration failed, falling back to create_all: {e}")
            from ..db.session import init_db
            await init_db(engine)
            logger.info("ORM tables created/verified (fallback)")

    # 自动修复缺失的数据库列（Alembic 不可用时，create_all 不会修改已有表）
    await _ensure_schema_columns(engine)

    # 应用库内的 LLM 凭证：管理员在设置页改过就覆盖环境变量（冷启动必须重放，
    # 否则 serverless 每个新实例都会退回环境变量里的旧值）。
    try:
        from ..services import llm_config_service

        async with session_factory() as _cfg_session:
            applied = await llm_config_service.hydrate(_cfg_session)
        if applied:
            logger.info("llm_config_hydrated_from_database")
    except Exception as e:
        logger.warning(f"llm_config_hydrate_failed error={e}")

    # 初始化预设技能（seeder）
    await _seed_preset_skills(session_factory)

    # 初始化现有的 DatabaseService（爬虫相关）
    from ..services.db_service import get_db_service
    get_db_service()
    logger.info("Database service (legacy SQLite) initialized")

    # VectorService 后台预热（fire-and-forget，不阻塞 startup）
    # 首次启动需下载 paraphrase-multilingual-MiniLM-L12-v2 (~470MB)，
    # 即便走 hf-mirror.com 镜像仍需 30-60s。改为后台线程预热：
    # startup 立即完成 → 端口秒级监听 → 对话功能立即可用；
    # RAG 检索在模型加载完后自动可用（首次 RAG 调用若未就绪会触发懒加载）。
    import threading
    from ..services.vector_service import get_vector_service

    def _prewarm_vector() -> None:
        try:
            vector = get_vector_service()
            if vector.is_ready:
                logger.info("ChromaDB vector service initialized (background prewarm)")
            else:
                logger.warning("ChromaDB vector service not available (degraded mode)")
        except Exception as e:
            logger.warning(f"VectorService prewarm failed: {e}. RAG will lazy-init on first use.")

    if settings.DISABLE_VECTOR_PREWARM:
        # 测试/CI/浏览器 E2E：torch 与 sentence-transformers 首次导入会占用数分钟
        # 并把事件循环饿住（真实踩到 /api/v1/health 90s 超时）。这里直接跳过预热，
        # RAG 仍会按需懒加载，生产默认不开启该开关。
        logger.info("VectorService prewarm disabled by DISABLE_VECTOR_PREWARM")
    else:
        threading.Thread(target=_prewarm_vector, daemon=True, name="vector-prewarm").start()
        logger.info("VectorService prewarm dispatched to background thread")

    # 安装 Pipeline LLM Bridge（将后端 llm_client 注入到两个技能的 Pipeline）
    try:
        from ..utils.pipeline_llm_bridge import install_bridge_to_skills
        install_bridge_to_skills()
    except Exception as e:
        logger.warning(f"Failed to install pipeline LLM bridge: {e}")

    # ── DeepSeek LLM 连通性后台探测（fire-and-forget，不阻塞 startup）──
    # 健康检查的 llm_reachable 字段依赖此探测结果。探测用 1-token 请求，
    # 30s 超时；首次失败后 60s 重试一次。成功则置 app.state.llm_reachable = True。
    import asyncio
    from ..utils.llm_client import llm_client

    async def _probe_deepseek() -> None:
        async def _try_probe() -> bool:
            try:
                resp = await asyncio.wait_for(
                    llm_client.chat(
                        system="ok",
                        user="ping",
                        temperature=0.0,
                        max_tokens=1,
                        model=settings.DEEPSEEK_MODEL,
                    ),
                    timeout=30.0,
                )
                # 能拿到响应即视为可达
                app.state.llm_reachable = bool(resp and (resp.content or resp))
                app.state.llm_failure_reason = None
                logger.info(f"deepseek_probe_ok model={settings.DEEPSEEK_MODEL} reachable={app.state.llm_reachable}")
                return app.state.llm_reachable
            except asyncio.TimeoutError:
                app.state.llm_failure_reason = "探测超时（>30s），DeepSeek API 未响应"
                logger.warning(f"deepseek_probe_timeout (>30s), llm_reachable stays False reason={app.state.llm_failure_reason}")
                return False
            except Exception as e:
                status_code = getattr(e, "status_code", None)
                err_str = str(e)
                if status_code == 402 or "insufficient balance" in err_str.lower():
                    reason = "余额不足（HTTP 402），请前往 platform.deepseek.com 充值"
                elif status_code == 401:
                    reason = "认证失败（HTTP 401），请检查 API Key"
                elif status_code == 429:
                    reason = "请求频率超限（HTTP 429）"
                else:
                    reason = f"{type(e).__name__} (HTTP {status_code}): {err_str}"
                app.state.llm_failure_reason = reason
                logger.warning(f"deepseek_probe_failed type={type(e).__name__} status={status_code} err={e} reason={reason} llm_reachable stays False")
                return False

        # 首次探测
        if await _try_probe():
            return
        # 首次失败，60s 后重试一次（Railway 冷启动后 DNS/网络可能需要时间恢复）
        logger.info("deepseek_probe_first_failed_retry_in_60s")
        await asyncio.sleep(60)
        await _try_probe()

    if settings.SERVERLESS_MODE:
        # 无服务器环境没有长驻事件循环：起后台探测只会拿到 False 的假阴性，
        # 真连通性以真实对话请求为准，这里明确留空。
        logger.info("deepseek_probe_skipped serverless_mode=true")
    else:
        asyncio.create_task(_probe_deepseek())
        logger.info("DeepSeek connectivity probe dispatched to background task")

    # ── PaymentPoller 启动（后台 24/7 订单追踪） ──
    try:
        from ..services.payment_poller import init_payment_poller
        poller = init_payment_poller(session_factory)
        await poller.start()
        app.state.payment_poller = poller
        logger.info("PaymentPoller started (background order tracking)")
    except Exception as e:
        logger.warning(f"Failed to start PaymentPoller: {e}")

    logger.info(
        "ScholarMind startup complete",
        database=settings.DATABASE_URL.split("://")[0],
    )


async def shutdown(app: FastAPI) -> None:
    """应用优雅关闭"""
    logger.info("ScholarMind API shutting down")

    # 关闭 CNKI 服务（通过 app.state 访问）
    cnki = getattr(app.state, "cnki_service", None)
    if cnki is not None:
        try:
            await cnki.close()
        except Exception as e:
            logger.warning(f"Failed to close CNKI service: {e}")

    # 关闭 Redis 连接
    try:
        from ..utils.redis_client import close_redis
        await close_redis()
    except Exception as e:
        logger.warning(f"Failed to close Redis: {e}")

    # 卸载 Pipeline LLM Bridge
    try:
        from ..utils.pipeline_llm_bridge import uninstall_bridge_from_skills
        uninstall_bridge_from_skills()
    except Exception as e:
        logger.warning(f"Failed to uninstall pipeline LLM bridge: {e}")

    # 关闭旧版 DB 服务
    try:
        from ..services.db_service import get_db_service
        get_db_service().close()
    except Exception:
        pass

    # 关闭 PaymentPoller
    poller = getattr(app.state, "payment_poller", None)
    if poller is not None:
        try:
            await poller.stop()
            logger.info("PaymentPoller stopped")
        except Exception as e:
            logger.warning(f"Failed to stop PaymentPoller: {e}")

    # 关闭异步数据库连接池
    if hasattr(app.state, "db_engine") and app.state.db_engine is not None:
        await app.state.db_engine.dispose()
        logger.debug("ORM database engine disposed")

    logger.info("ScholarMind shutdown complete")


async def _seed_preset_skills(
    session_factory: async_sessionmaker[AsyncSession],
) -> None:
    """初始化预设技能数据（幂等）"""
    try:
        from ..db.repository.skill import SkillRepository
        from ..services.skills_service import PRESET_SKILLS

        async with session_factory() as session:
            repo = SkillRepository(session)

            # 将 PRESET_SKILLS 转换为 ORM 兼容格式
            presets = []
            for s in PRESET_SKILLS:
                presets.append({
                    "skill_id": s["id"],
                    "display_name": s["display_name"],
                    "description": s.get("description", ""),
                    "category": s.get("category", "custom"),
                    "enabled": s.get("enabled", True),
                    "agents": s.get("agents", []),
                    "triggers": s.get("triggers", []),
                    "rules": s.get("rules", ""),
                    "is_preset": True,
                })

            inserted = await repo.seed_preset_skills(presets)
            if inserted > 0:
                logger.info(f"Preset skills seeded count={inserted}")
            await session.commit()
    except Exception as e:
        logger.warning(f"Failed to seed preset skills: {e}")
