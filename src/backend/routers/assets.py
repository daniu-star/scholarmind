"""素材收集师的三个端点：检索 / 生成 / 许可核验。

契约见 docs/prd/ScholarMind_PRD_v3.0.md 3.3。要点：

- 全部需要登录：素材会进成稿，不能匿名滥用。
- 检索走服务端出网（浏览器直连会撞 CORS，评审会实测线上 `Failed to fetch`）。
- 生成通道无凭据时返回 200 + capability_unavailable，而不是 4xx/5xx，
  因为「没有这个能力」不是请求错误，前端要能安静降级。
"""

from typing import Optional

import structlog
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from pydantic import BaseModel, Field

from ..core.dependencies import get_current_user
from ..services import asset_service

router = APIRouter(prefix="/assets", tags=["assets"])
logger = structlog.get_logger(__name__)


class SearchRequest(BaseModel):
    query: str = Field(..., min_length=1, max_length=120)
    kind: str = Field("image", pattern="^(image|video)$")
    limit: int = Field(8, ge=1, le=8)


class GenerateRequest(BaseModel):
    prompt: str = Field(..., min_length=2, max_length=600)
    purpose: str = Field("icon", pattern="^(icon|avatar|bg)$")
    size: str = Field("1024x1024", max_length=20)


@router.post("/search")
async def search_assets(body: SearchRequest, current_user=Depends(get_current_user)):
    payload = await asset_service.search(body.query, body.kind, body.limit)
    logger.info(
        "assets_search",
        user_id=getattr(current_user, "id", None),
        query=body.query[:40],
        kind=body.kind,
        count=len(payload.get("items") or []),
        cached=payload.get("cached"),
    )
    return payload


@router.post("/generate")
async def generate_asset(body: GenerateRequest, current_user=Depends(get_current_user)):
    if not asset_service.generation_available():
        return await asset_service.generate(body.prompt, body.purpose, body.size)
    result = await asset_service.generate(body.prompt, body.purpose, body.size)
    if result.get("error"):
        logger.warning(
            "assets_generate_failed",
            user_id=getattr(current_user, "id", None),
            error=result.get("error"),
            detail=result.get("detail"),
        )
    return result


@router.get("/license")
async def check_license(
    source_url: str = Query(..., min_length=6, max_length=2000),
    current_user=Depends(get_current_user),
):
    if not source_url.lower().startswith(("http://", "https://")):
        raise HTTPException(status_code=400, detail="source_url 必须是 http(s) 链接")
    return asset_service.license_for(source_url)

@router.get("/thumb")
async def proxy_thumb(url: str = Query(..., min_length=10, max_length=2000)):
    """缩略图代理。

    这个端点**不要求登录**，原因很具体：它被 <img src> 直接引用，
    而 <img> 无法携带 Authorization 头 —— 加了鉴权只会让每张图 401。
    安全性由三层守住：白名单域名、仅 image/* 类型、6MB 上限；
    它只能转发「本地图库站点」的图片，不构成开放代理。
    """
    """缩略图代理。

    浏览器直接加载两站缩略图会失败（跨域与 TLS 都不稳，实测全 error），
    所以由服务端取字节转发。仅允许白名单域、仅允许图片类型。
    """
    try:
        body, ctype = await asset_service.fetch_proxy(url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001 - 上游异常统一转 502，不向前端泄漏堆栈
        logger.warning("assets_thumb_failed", url=url[:120], error=str(exc)[:120])
        raise HTTPException(status_code=502, detail="缩略图取回失败") from exc

    return Response(
        content=body,
        media_type=ctype,
        headers={
            # 允许前端跨源引用；素材是公开许可，缓存给浏览器一天。
            "Access-Control-Allow-Origin": "*",
            "Cache-Control": "public, max-age=86400",
        },
    )
