"""管理员维护 LLM 服务凭证。

端点
----
- ``GET    /api/v1/admin/llm-config``       读取当前生效配置（Key 只回后四位）
- ``PUT    /api/v1/admin/llm-config``       保存并立即生效（Key 可留空表示不变）
- ``DELETE /api/v1/admin/llm-config``       删除库内配置 → 回退环境变量
- ``POST   /api/v1/admin/llm-config/probe`` 用给定或已存的凭证发一次最小请求

为什么独立成一个路由而不是塞进 ``/settings``：这些字段是**服务端凭证**，
一旦泄露等于交出计费账户；独立文件便于审计「谁能写 LLM 配置」这一条边界。
"""

from __future__ import annotations

from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from ..core.dependencies import get_db, require_admin
from ..core.logging_config import get_logger
from ..models.orm import AdminAuditLog
from ..services import llm_config_service as svc

logger = get_logger(__name__)

router = APIRouter(prefix="/admin/llm-config", tags=["admin-llm-config"])


class LlmConfigIn(BaseModel):
    provider: str = Field(default="deepseek", description="deepseek | custom（仅作展示标签）")
    base_url: str = Field(default="", max_length=256, description="OpenAI 兼容 base_url")
    model_flash: str = Field(default="", max_length=128)
    model_pro: str = Field(default="", max_length=128)
    # None = 不修改；"" = 清空；其它 = 设为新值
    api_key: Optional[str] = Field(default=None, max_length=512)
    disable_thinking: bool = False


class ProbeIn(BaseModel):
    """自检入参：留空的字段取当前已存配置。"""

    base_url: Optional[str] = None
    model: Optional[str] = None
    api_key: Optional[str] = None
    disable_thinking: Optional[bool] = None


async def _audit(
    db: AsyncSession,
    *,
    admin_id: int,
    action: str,
    detail: dict,
    request: Request,
) -> None:
    """审计失败不能影响主流程：凭证已更新但日志写失败是可接受的。"""
    try:
        db.add(
            AdminAuditLog(
                admin_id=admin_id,
                action=action,
                target_type="llm_config",
                target_id="1",
                ip_address=(request.client.host if request.client else None),
                detail=detail,
            )
        )
        await db.commit()
    except Exception as e:
        logger.warning(f"llm_config_audit_failed action={action} error={e}")


@router.get("")
async def read_config(
    admin_id: int = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    effective = await svc.get_effective(db)
    logger.info(f"llm_config_read by admin={admin_id} source={effective.source}")
    return {"success": True, "data": effective.public_dict()}


@router.put("")
async def write_config(
    payload: LlmConfigIn,
    request: Request,
    admin_id: int = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    provider = (payload.provider or "").strip().lower()
    if provider not in svc.ALLOWED_PROVIDERS:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"不支持的底座：{provider}（可选 {'/'.join(svc.ALLOWED_PROVIDERS)}）",
        )
    base_url = (payload.base_url or "").strip().rstrip("/")
    if not base_url.startswith(("http://", "https://")):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Base URL 必须以 http:// 或 https:// 开头")
    if not payload.model_flash.strip():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "快速模型名不能为空")
    model_pro = payload.model_pro.strip() or payload.model_flash.strip()

    if payload.api_key is not None and payload.api_key.strip():
        if len(payload.api_key.strip()) < 8:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "API Key 过短，请检查是否复制完整")

    effective = await svc.save(
        db,
        provider=provider,
        base_url=base_url,
        model_flash=payload.model_flash,
        model_pro=model_pro,
        api_key=payload.api_key,
        disable_thinking=payload.disable_thinking,
        admin_id=admin_id,
    )
    await _audit(
        db,
        admin_id=admin_id,
        action="llm_config_update",
        detail={
            "provider": provider,
            "base_url": base_url,
            "model_flash": effective.model_flash,
            "model_pro": effective.model_pro,
            "key_changed": payload.api_key is not None,
            "api_key_hint": effective.api_key_hint,
        },
        request=request,
    )
    logger.info(f"llm_config_updated by admin={admin_id} provider={provider}")
    return {"success": True, "data": effective.public_dict()}


@router.delete("")
async def reset_config(
    request: Request,
    admin_id: int = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    effective = await svc.clear(db)
    await _audit(
        db,
        admin_id=admin_id,
        action="llm_config_reset",
        detail={"reverted_to": effective.source},
        request=request,
    )
    logger.info(f"llm_config_reset by admin={admin_id}")
    return {"success": True, "data": effective.public_dict()}


@router.post("/probe")
async def probe_config(
    payload: ProbeIn,
    admin_id: int = Depends(require_admin),
    db: AsyncSession = Depends(get_db),
):
    """保存前自检：后端替管理员先发一次请求，避免「保存成功但一聊就 401」。"""
    effective = await svc.get_effective(db)

    base_url = (payload.base_url or effective.base_url or "").strip().rstrip("/")
    model = (payload.model or effective.model_flash or "").strip()
    disable_thinking = (
        effective.disable_thinking if payload.disable_thinking is None else payload.disable_thinking
    )

    if payload.api_key and payload.api_key.strip():
        api_key = payload.api_key.strip()
    elif effective.source == "database":
        row = await svc.load_row(db)
        api_key = svc.decrypt_api_key(row.api_key_encrypted) if row else ""
    else:
        api_key = effective_api_key_from_settings()

    result = await svc.probe(
        base_url=base_url,
        api_key=api_key,
        model=model,
        disable_thinking=disable_thinking,
    )
    logger.info(
        f"llm_config_probe by admin={admin_id} ok={result.get('ok')} model={model} "
        f"detail={str(result.get('detail'))[:120]}"
    )
    return {"success": True, "data": result}


def effective_api_key_from_settings() -> str:
    from ..config import settings

    return settings.DEEPSEEK_API_KEY or ""
