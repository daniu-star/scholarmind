"""LLM 服务凭证：落库、加密、运行时生效、连通性自检。

设计取舍
--------
1. **为什么落库**：线上（Vercel）改环境变量必须重新部署，而换 Key 是运维动作，
   不该以一次全站发布为代价。管理员在设置页改完立即生效。
2. **为什么默认回退到环境变量**：``llm_configs`` 没有行就表示「沿用环境变量」。
   删掉配置 = 回退，不需要重启、也不需要改代码。这也是 360 临时接入的撤除开关。
3. **为什么不回传明文**：接口只返回 ``api_key_hint``（后四位）。密文用 Fernet，
   密钥由 ``JWT_SECRET_KEY`` 经 SHA256 派生 —— 复用已有密钥，不新增需要轮换的秘密。
4. **为什么要在 startup 重新应用**：serverless 冷启动是全新进程，``settings`` 已经
   从环境变量装载过一轮；不重新应用就会用旧值发请求。
"""

from __future__ import annotations

import base64
import hashlib
import logging
from dataclasses import dataclass
from datetime import datetime, timezone
from typing import Optional

from cryptography.fernet import Fernet, InvalidToken
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..config import settings
from ..models.orm import LlmConfig

logger = logging.getLogger(__name__)

# 允许写入的底座标识。custom 用于任何 OpenAI 兼容网关。
# 这里只是给人看的标签，运行时只认 DEEPSEEK_* 三件套（base_url / key / model）。
ALLOWED_PROVIDERS = ("deepseek", "custom")
PROVIDER_LABELS = {
    "deepseek": "DeepSeek 官方",
    "custom": "OpenAI 兼容网关",
}
# 历史行里的旧标识（如第三方网关）统一显示成「自定义」，不阻断读取。
_LEGACY_PROVIDER_LABELS = {"zhinao": "custom", "360": "custom", "zhinao360": "custom"}

# 进程启动时的「环境变量基线」。清空数据库配置时回到这里，
# 而不是回到「更早的某次运行时 mutation」。
_ENV_BASELINE: dict[str, object] = {}


def _baseline() -> dict[str, object]:
    """懒捕获环境变量基线（首次调用时 settings 尚未被任何配置覆盖）。"""
    if not _ENV_BASELINE:
        _ENV_BASELINE.update(
            {
                "DEEPSEEK_API_KEY": settings.DEEPSEEK_API_KEY,
                "DEEPSEEK_BASE_URL": settings.DEEPSEEK_BASE_URL,
                "DEEPSEEK_MODEL": settings.DEEPSEEK_MODEL,
                "DEEPSEEK_MODEL_FLASH": settings.DEEPSEEK_MODEL_FLASH,
                "DEEPSEEK_MODEL_PRO": settings.DEEPSEEK_MODEL_PRO,
                "LLM_DISABLE_THINKING": settings.LLM_DISABLE_THINKING,
            }
        )
    return _ENV_BASELINE


def _fernet() -> Fernet:
    """从 JWT_SECRET_KEY 派生 Fernet 密钥（32 字节 → urlsafe base64）。"""
    secret = (settings.JWT_SECRET_KEY or "scholarmind-dev-secret").encode("utf-8")
    digest = hashlib.sha256(b"scholarmind-llm-config:" + secret).digest()
    return Fernet(base64.urlsafe_b64encode(digest))


def encrypt_api_key(plain: str) -> str:
    return _fernet().encrypt(plain.encode("utf-8")).decode("ascii")


def decrypt_api_key(cipher: str) -> str:
    """解密失败返回空串：换过 JWT_SECRET_KEY 的旧密文应视为「未配置」，
    让管理员重新填一次，而不是让整个服务起不来。"""
    if not cipher:
        return ""
    try:
        return _fernet().decrypt(cipher.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError):
        logger.warning("llm_config_decrypt_failed（密钥已轮换？请重新填写）")
        return ""


def mask_api_key(plain: str) -> str:
    """只露出后四位；太短的 key 全遮，避免泄露。"""
    if not plain:
        return ""
    if len(plain) <= 8:
        return "*" * len(plain)
    return f"…{plain[-4:]}"


@dataclass
class EffectiveConfig:
    """当前真正生效的 LLM 配置（数据库优先，否则环境变量）。"""

    provider: str
    base_url: str
    model_flash: str
    model_pro: str
    api_key_hint: str
    has_api_key: bool
    disable_thinking: bool
    source: str  # "database" | "environment"
    updated_at: Optional[datetime] = None

    def public_dict(self) -> dict:
        return {
            "provider": self.provider,
            "provider_label": PROVIDER_LABELS.get(
                self.provider, PROVIDER_LABELS.get(_LEGACY_PROVIDER_LABELS.get(self.provider, ""), "自定义")
            ),
            "base_url": self.base_url,
            "model_flash": self.model_flash,
            "model_pro": self.model_pro,
            "api_key_hint": self.api_key_hint,
            "has_api_key": self.has_api_key,
            "disable_thinking": self.disable_thinking,
            "source": self.source,
            "updated_at": self.updated_at.isoformat() if self.updated_at else None,
        }


def _apply_to_runtime(
    *,
    base_url: str,
    api_key: str,
    model_flash: str,
    model_pro: str,
    disable_thinking: bool,
    provider: str = "",
) -> None:
    """把配置写进全局 settings，并让 llm_client 丢弃已缓存的连接。

    ``LLMClient._client`` 是懒加载缓存（``utils/llm_client.py``）；不清空的话
    旧 key / 旧 base_url 会一直被复用，界面显示「已更改」但请求仍走旧凭证。
    """
    from ..utils.llm_client import llm_client

    # provider 只落库做展示，运行时没有对应开关：改底座就是改 base_url + key。
    settings.DEEPSEEK_BASE_URL = base_url
    settings.DEEPSEEK_API_KEY = api_key
    settings.DEEPSEEK_MODEL_FLASH = model_flash
    settings.DEEPSEEK_MODEL_PRO = model_pro
    settings.DEEPSEEK_MODEL = model_flash
    settings.LLM_DISABLE_THINKING = disable_thinking

    llm_client._client = None
    llm_client._model = model_flash
    logger.info(
        "llm_config_applied base_url=%s model_flash=%s model_pro=%s thinking_disabled=%s",
        base_url,
        model_flash,
        model_pro,
        disable_thinking,
    )


def _apply_baseline() -> None:
    baseline = _baseline()
    _apply_to_runtime(
        base_url=str(baseline["DEEPSEEK_BASE_URL"]),
        api_key=str(baseline["DEEPSEEK_API_KEY"]),
        model_flash=str(baseline["DEEPSEEK_MODEL_FLASH"]),
        model_pro=str(baseline["DEEPSEEK_MODEL_PRO"]),
        disable_thinking=bool(baseline["LLM_DISABLE_THINKING"]),
        provider="deepseek",
    )


async def load_row(db: AsyncSession) -> Optional[LlmConfig]:
    result = await db.execute(select(LlmConfig).where(LlmConfig.id == 1))
    return result.scalar_one_or_none()


async def get_effective(db: AsyncSession) -> EffectiveConfig:
    row = await load_row(db)
    if row and (row.api_key_encrypted or row.base_url):
        return EffectiveConfig(
            provider=row.provider or "custom",
            base_url=row.base_url or "",
            model_flash=row.model_flash or "",
            model_pro=row.model_pro or "",
            api_key_hint=row.api_key_hint or "",
            has_api_key=bool(row.api_key_encrypted),
            disable_thinking=bool(row.disable_thinking),
            source="database",
            updated_at=row.updated_at,
        )
    return EffectiveConfig(
        provider="deepseek",
        base_url=settings.DEEPSEEK_BASE_URL,
        model_flash=settings.DEEPSEEK_MODEL_FLASH,
        model_pro=settings.DEEPSEEK_MODEL_PRO,
        api_key_hint=mask_api_key(settings.DEEPSEEK_API_KEY or ""),
        has_api_key=bool(settings.DEEPSEEK_API_KEY),
        disable_thinking=bool(settings.LLM_DISABLE_THINKING),
        source="environment",
        updated_at=None,
    )


async def save(
    db: AsyncSession,
    *,
    provider: str,
    base_url: str,
    model_flash: str,
    model_pro: str,
    api_key: Optional[str],
    disable_thinking: bool,
    admin_id: int,
) -> EffectiveConfig:
    """写入（或更新）唯一一行配置，并立刻应用。

    ``api_key`` 为 None 表示「不改动现有 key」，空串表示「清空 key」。
    """
    row = await load_row(db)
    if row is None:
        row = LlmConfig(id=1, api_key_encrypted="", api_key_hint="")
        db.add(row)

    if api_key is None:
        plain_key = decrypt_api_key(row.api_key_encrypted)
    else:
        plain_key = api_key.strip()

    row.provider = provider
    row.base_url = base_url.strip().rstrip("/")
    row.model_flash = model_flash.strip()
    row.model_pro = model_pro.strip()
    row.disable_thinking = disable_thinking
    row.api_key_encrypted = encrypt_api_key(plain_key) if plain_key else ""
    row.api_key_hint = mask_api_key(plain_key)
    row.updated_by = admin_id
    row.updated_at = datetime.now(timezone.utc).replace(tzinfo=None)

    await db.commit()
    await db.refresh(row)

    _apply_to_runtime(
        base_url=row.base_url,
        api_key=plain_key,
        model_flash=row.model_flash,
        model_pro=row.model_pro,
        disable_thinking=bool(row.disable_thinking),
        provider=row.provider or "custom",
    )
    return await get_effective(db)


async def clear(db: AsyncSession) -> EffectiveConfig:
    """删除配置行 → 回退到环境变量基线（360 撤除就是这一步）。"""
    row = await load_row(db)
    if row is not None:
        await db.delete(row)
        await db.commit()
    _apply_baseline()
    return await get_effective(db)


async def hydrate(db: AsyncSession) -> bool:
    """startup / 冷启动时把库里的配置应用到运行时。返回是否命中了库配置。"""
    try:
        row = await load_row(db)
    except Exception as e:  # 表还没建（老库未迁移）时不能让应用起不来
        logger.warning(f"llm_config_hydrate_skipped error={e}")
        return False
    if row is None:
        return False
    plain_key = decrypt_api_key(row.api_key_encrypted)
    if not plain_key and not row.base_url:
        return False
    if not plain_key:
        # 库里有 base_url 却没有 key：不能拿环境基线的 key 去撞一个不同的网关。
        # 两者必须同源，否则请求会以 401/404 的形式失败，而界面显示「已配置」。
        logger.warning(
            "llm_config_hydrate_skipped reason=missing_api_key base_url=%s",
            row.base_url,
        )
        return False
    _apply_to_runtime(
        base_url=row.base_url or str(_baseline()["DEEPSEEK_BASE_URL"]),
        api_key=plain_key,
        model_flash=row.model_flash or str(_baseline()["DEEPSEEK_MODEL_FLASH"]),
        model_pro=row.model_pro or str(_baseline()["DEEPSEEK_MODEL_PRO"]),
        disable_thinking=bool(row.disable_thinking),
        provider=row.provider or "custom",
    )
    return True


async def probe(
    *,
    base_url: str,
    api_key: str,
    model: str,
    disable_thinking: bool,
    timeout: float = 30.0,
) -> dict:
    """用给定凭证发一次最小请求，验证 key / 底座 / 模型名是否三者匹配。

    不复用 ``llm_client``：它缓存的是「当前生效配置」，而自检要验证的是
    「即将保存的配置」，两者在保存前并不相同。
    """
    import time

    from openai import AsyncOpenAI

    if not api_key:
        return {"ok": False, "detail": "缺少 API Key"}
    if not base_url:
        return {"ok": False, "detail": "缺少 Base URL"}
    if not model:
        return {"ok": False, "detail": "缺少模型名"}

    started = time.monotonic()
    client = AsyncOpenAI(api_key=api_key, base_url=base_url, timeout=timeout, max_retries=0)
    try:
        extra_body = {"thinking": {"type": "disabled"}} if disable_thinking else None
        completion = await client.chat.completions.create(
            model=model,
            messages=[{"role": "user", "content": "ping"}],
            max_tokens=8,
            extra_body=extra_body,
        )
        elapsed = int((time.monotonic() - started) * 1000)
        choice = completion.choices[0]
        return {
            "ok": True,
            "latency_ms": elapsed,
            "model": completion.model,
            "finish_reason": choice.finish_reason,
            "detail": f"连通 · {elapsed}ms",
        }
    except Exception as e:  # 把上游原因原样带回，管理员才知道改哪里
        return {"ok": False, "detail": f"{type(e).__name__}: {str(e)[:300]}"}
    finally:
        await client.close()
