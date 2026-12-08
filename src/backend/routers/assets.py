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
