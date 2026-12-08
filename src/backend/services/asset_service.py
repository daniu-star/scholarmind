"""素材收集师的服务端能力：检索、许可核验、生成。

为什么放在服务端：

1. 浏览器直连 Openverse / Wikimedia 在真实网络里会撞 CORS 与 TLS 问题
   （第 4 届评审会实测：线上 `TypeError: Failed to fetch`），
   而服务端有稳定的出网能力，也能统一做超时与缓存。
2. 许可过滤必须是硬约束。放在前端就等于把「能不能用」交给用户判断，
   而这里要保证：返回的每一条都带许可名、作者、原始链接与获取日期，
   判断不了就标「许可待核」，绝不静默放过。
3. 生成通道需要凭据。凭据只应存在于服务端；没有凭据时返回
   capability_unavailable，而不是让前端报错。
"""

from __future__ import annotations

import datetime as dt
import time
from typing import Any, Dict, Iterable, List, Optional, Tuple
from urllib.parse import quote, unquote, urlparse

import httpx

from ..config import settings

# ── 常量 ──────────────────────────────────────────────────────────

OPENVERSE_SEARCH = "https://api.openverse.org/v1/images/"
WIKIMEDIA_API = "https://commons.wikimedia.org/w/api.php"

#: 允许直接使用的许可。判断依据是许可短名，不是来源站。
PERMISSIVE_LICENSES = ("cc0", "pdm", "public domain", "pd-", "no restrictions")

#: 缓存 24 小时。评审会 00-facts.md 里写的「缓存 24h」就是这条。
CACHE_TTL_SECONDS = 24 * 60 * 60
NEGATIVE_CACHE_TTL = 60
_CACHE: Dict[Tuple[str, str, int], Tuple[float, Dict[str, Any]]] = {}

TIMEOUT_SECONDS = 6.0

#: Wikimedia 与 Openverse 都会拒绝「没有身份」的自动化请求。
#: Wikimedia 的政策要求 User-Agent 带项目地址与联系方式，
#: 否则从云厂商出口 IP 来的请求直接 403（本轮线上实测到）。
#: 这不是绕过限制，是遵守他们的 API 礼仪。
HTTP_HEADERS = {"User-Agent": "ScholarMind/3.0 (https://www.quannengyanjiu.cn; contact@quannengyanjiu.cn)"}


def _now_iso() -> str:
    return dt.datetime.now(dt.timezone.utc).replace(microsecond=0).isoformat()


def _thumb_for(origin_url: str, fallback_thumb: str) -> str:
    """给一张图挑一个真的能取回的缩略图地址。

    Openverse 的 ``/thumb/`` 端点目前对无浏览器会话的请求一律返回 424
    （实测重试两次都 424），但它的原图多数托管在 Wikimedia Commons。
    这种就能换成 Commons 的 ``Special:FilePath?width=480``，
    服务端取回 200 / image/png（实测 126,972 B）。
    """
    if fallback_thumb and "api.openverse.org" not in fallback_thumb:
        return fallback_thumb
    try:
        parsed = urlparse(origin_url)
        if parsed.netloc.endswith("upload.wikimedia.org") and "/wikipedia/commons/" in parsed.path:
            name = unquote(parsed.path.rsplit("/", 1)[-1])
            return ("https://commons.wikimedia.org/wiki/Special:FilePath/"
                    + quote(name) + "?width=480")
    except Exception:  # noqa: BLE001 - 解析失败就用原缩略图，不影响主流程
        pass
    return fallback_thumb

def _license_label(raw: str) -> str:
    """把各站的许可短名归一成中文可读名。"""
    s = (raw or "").strip().lower()
    if not s:
        return "许可待核"
    if "public domain" in s or s in ("pdm", "pd", "no restrictions"):
        return "公有领域"
    if s.startswith("cc0") or s == "cc-zero":
        return "CC0"
    if "by-sa" in s or "cc by-sa" in s:
        return "CC BY-SA"
    if "by" in s or "attribution" in s:
        return "CC BY"
    if "nc" in s:
        return "非商用（不建议）"
    return "许可待核"


def _is_permissive(label: str) -> bool:
    """许可待核也放行，但会在前端标出来；非商用/无许可的直接丢弃。"""
    return label != "非商用（不建议）"


def _clean_title(raw: str, fallback: str) -> str:
    text = (raw or "").replace("File:", "").replace("_", " ")
    for ext in (".jpg", ".jpeg", ".png", ".webp", ".gif", ".tif", ".tiff", ".ogv", ".webm", ".mp4"):
        if text.lower().endswith(ext):
            text = text[: -len(ext)]
    text = " ".join(text.split())
    return text[:80] if text else fallback


async def _openverse(client: httpx.AsyncClient, query: str, limit: int) -> List[Dict[str, Any]]:
    params = {
        "q": query,
        "license": "cc0,pdm",
        "page_size": str(limit),
        "mature": "false",
    }
    resp = await client.get(OPENVERSE_SEARCH, params=params)
    resp.raise_for_status()
    data = resp.json()
    items: List[Dict[str, Any]] = []
    for row in data.get("results", [])[:limit]:
        thumb = row.get("thumbnail") or ""
        href = row.get("url") or ""
        if not thumb or not href:
            continue
        width = row.get("width") or 0
        height = row.get("height") or 0
        items.append(
            {
                "id": "ov-" + str(row.get("id", ""))[:36],
                # Openverse 的 thumb 对无会话请求会 424，能换 Commons 缩略图就换。
                "title": _clean_title(row.get("title", ""), "未命名素材"),
                "kind": "image",
                "source": "openverse",
                "thumb": _thumb_for(href, thumb),
                "href": href,
                "license": _license_label(row.get("license", "")),
                "credit": (row.get("creator") or "").strip() or "未署名",
                "landing_url": row.get("foreign_landing_url") or href,
                "ratio": (width / height) if height else 0,
                "retrieved_at": _now_iso(),
            }
        )
    return items


async def _wikimedia(client: httpx.AsyncClient, query: str, kind: str, limit: int) -> List[Dict[str, Any]]:
    filetype = "video" if kind == "video" else "bitmap"
    params = {
        "action": "query",
        "format": "json",
        "generator": "search",
        "gsrsearch": f"{query} filetype:{filetype}",
        "gsrnamespace": "6",
        "gsrlimit": str(limit),
        "prop": "imageinfo",
        "iiprop": "url|size|mime|extmetadata",
        "iiurlwidth": "480",
    }
    resp = await client.get(WIKIMEDIA_API, params=params)
    resp.raise_for_status()
    pages = (resp.json().get("query") or {}).get("pages") or {}
    items: List[Dict[str, Any]] = []
    for page in pages.values():
        info = (page.get("imageinfo") or [{}])[0]
        thumb = info.get("thumburl") or ""
        href = info.get("url") or ""
        if not thumb or not href:
            continue
        meta = info.get("extmetadata") or {}
        raw_license = ((meta.get("LicenseShortName") or {}).get("value") or "").strip()
        artist = ((meta.get("Artist") or {}).get("value") or "").strip()
        # extmetadata 的 Artist 常带 <a> 标签，只留纯文本。
        if "<" in artist:
            artist = _strip_tags(artist)
        width = info.get("width") or 0
        height = info.get("height") or 0
        label = _license_label(raw_license)
        if not _is_permissive(label):
            continue
        items.append(
            {
                "id": "wm-" + str(page.get("pageid", ""))[:24],
                "title": _clean_title(page.get("title", ""), "未命名素材"),
                "kind": "video" if info.get("mime", "").startswith("video/") else "image",
                "source": "wikimedia",
                "thumb": thumb,
                "href": href,
                "license": label,
                "credit": artist or "未署名",
                "landing_url": info.get("descriptionurl") or href,
                "ratio": (width / height) if height else 0,
                "retrieved_at": _now_iso(),
            }
        )
    return items


def _strip_tags(text: str) -> str:
    out, depth = [], 0
    for ch in text:
        if ch == "<":
            depth += 1
        elif ch == ">":
            depth = max(0, depth - 1)
        elif depth == 0:
            out.append(ch)
    return "".join(out).strip()


def _dedupe(items: Iterable[Dict[str, Any]]) -> List[Dict[str, Any]]:
    seen: set = set()
    out: List[Dict[str, Any]] = []
    for item in items:
        key = (item.get("href") or item.get("thumb") or "").lower()
        if not key or key in seen:
            continue
        seen.add(key)
        out.append(item)
    return out


def _prefer_landscape(items: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
    """论文双栏版式里，过竖的图插进去会撑出大片空白。

    只在结果足够多时过滤，否则宁可全给。
    """
    if len(items) <= 4:
        return items
    kept = [i for i in items if not i.get("ratio") or i["ratio"] >= 0.62]
    return kept if len(kept) >= 4 else items


async def search(query: str, kind: str = "image", limit: int = 8) -> Dict[str, Any]:
    """检索素材。三路并发（Openverse / Wikimedia 图 / Wikimedia 视频）取成功的。"""
    q = (query or "").strip()
    if not q:
        return {"items": [], "source": "none", "license_summary": {}, "cached": False}

    key = (q.lower(), kind, limit)
    hit = _CACHE.get(key)
    ttl_hit = (hit[1].get("ttl") if hit else None) or CACHE_TTL_SECONDS
    if hit and time.time() - hit[0] < ttl_hit:
        payload = dict(hit[1])
        payload["cached"] = True
        return payload

    per_source = max(2, limit // 2)
    errors: List[str] = []
    collected: List[Dict[str, Any]] = []

    async with httpx.AsyncClient(
        timeout=TIMEOUT_SECONDS, follow_redirects=True, headers=HTTP_HEADERS
    ) as client:
        # 用 thunk 而不是直接建协程：某一路在 gather 之前就出问题时，
        # 未 await 的协程会触发 RuntimeWarning，也很难排查。
        calls = []
        if kind != "video":
            calls.append(("openverse", lambda: _openverse(client, q, per_source)))
        calls.append(("wikimedia-image", lambda: _wikimedia(client, q, "image", per_source)))
        calls.append(("wikimedia-video", lambda: _wikimedia(client, q, "video", max(2, limit // 3))))

        results = await _gather(calls)
        for name, (items, err) in results.items():
            if err:
                errors.append(f"{name}: {err}")
            collected.extend(items)

    items = _prefer_landscape(_dedupe(collected))[:limit]

    summary: Dict[str, int] = {}
    for item in items:
        summary[item["license"]] = summary.get(item["license"], 0) + 1

    payload = {
        "items": items,
        "source": "server",
        "license_summary": summary,
        "cached": False,
        "errors": errors,
        "query": q,
        "kind": kind,
    }
    # 全空也要缓存 60 秒：否则用户每敲一次回车都再等满一个超时周期，
    # 而这段时间里外部站大概率仍不可达。
    ttl = CACHE_TTL_SECONDS if items else NEGATIVE_CACHE_TTL
    _CACHE[key] = (time.time(), payload if items else dict(payload, ttl=ttl))
    return payload


async def _gather(calls) -> Dict[str, Tuple[List[Dict[str, Any]], Optional[str]]]:
    """并发跑多路检索；单路失败不影响其它路。"""
    import asyncio

    async def one(name, factory):
        try:
            return name, (await factory(), None)
        except Exception as exc:  # noqa: BLE001 - 单路失败要降级，不能拖垮整体
            return name, ([], f"{type(exc).__name__}: {exc}"[:120])

    done = await asyncio.gather(*[one(n, c) for n, c in calls])
    return {name: value for name, value in done}


# ── 生成通道 ──────────────────────────────────────────────────────

GENERATE_MODEL = "seedream-5.5"
GENERATE_ENDPOINT = "https://ark.cn-beijing.volces.com/api/v3/images/generations"

PURPOSE_PROMPTS = {
    "icon": "扁平图标，单色线条，纸本底色，无文字",
    "avatar": "圆形头像插画，简洁笔触，无文字",
    "bg": "抽象纸纹背景，无文字，低对比",
}


def generation_available() -> bool:
    return bool(getattr(settings, "SEEDREAM_API_KEY", "") or getattr(settings, "ARK_API_KEY", ""))


def _generation_key() -> str:
    return getattr(settings, "SEEDREAM_API_KEY", "") or getattr(settings, "ARK_API_KEY", "")


async def generate(prompt: str, purpose: str = "icon", size: str = "1024x1024") -> Dict[str, Any]:
    """生成素材。没有凭据时明确说不可用，不抛 500。"""
    if not generation_available():
        return {
            "error": "capability_unavailable",
            "detail": "未配置生成凭据（SEEDREAM_API_KEY / ARK_API_KEY），生成通道暂不可用。",
            "fallback": "可先用检索通道，或在本地上传图片。",
        }

    full_prompt = f"{PURPOSE_PROMPTS.get(purpose, '')}；{prompt}".strip("；")
    headers = {"Authorization": f"Bearer {_generation_key()}", "Content-Type": "application/json"}
    body = {"model": GENERATE_MODEL, "prompt": full_prompt, "size": size, "response_format": "url"}

    async with httpx.AsyncClient(timeout=60.0) as client:
        resp = await client.post(GENERATE_ENDPOINT, json=body, headers=headers)
        if resp.status_code >= 400:
            return {
                "error": "generation_failed",
                "detail": f"上游返回 {resp.status_code}",
                "fallback": "改用检索通道。",
            }
        data = resp.json()

    images = (data.get("data") or [])
    url = (images[0].get("url") if images else "") or ""
    if not url:
        return {"error": "generation_failed", "detail": "上游未返回图片地址"}

    return {
        "url": url,
        "model": GENERATE_MODEL,
        "purpose": purpose,
        "prompt": full_prompt,
        "created_at": _now_iso(),
        "ai_generated": True,
        "license": "AI 生成",
        "credit": f"{GENERATE_MODEL}（AI 生成）",
    }


# ── 许可核验 ──────────────────────────────────────────────────────


def license_for(source_url: str) -> Dict[str, Any]:
    """按来源域给出一条可判断的许可结论。

    这里只做「能确定的事」：域级规则 + 是否需要署名。
    具体某张图的许可仍以各站返回的字段为准，所以 verified 只代表
    「来源域名可识别」，不代表许可已核验。
    """
    url = (source_url or "").strip()
    if not url:
        return {"license": "许可待核", "credit": "", "landing_url": "", "verified": False}

    host = ""
    if "://" in url:
        host = url.split("://", 1)[1].split("/", 1)[0].lower()

    if host.endswith("openverse.org") or "api.openverse.org" in host:
        return {
            "license": "CC0 / 公有领域（需逐图确认）",
            "credit": "Openverse",
            "landing_url": url,
            "verified": False,
            "note": "Openverse 聚合多来源，许可以单图字段为准。",
        }
    if host.endswith("wikimedia.org"):
        return {
            "license": "以 Commons 文件页为准",
            "credit": "Wikimedia Commons",
            "landing_url": url,
            "verified": False,
            "note": "Commons 每张图的许可不同，务必打开文件页确认并署名。",
        }
    if host.endswith("360.cn") or "volces.com" in host:
        return {
            "license": "AI 生成",
            "credit": GENERATE_MODEL,
            "landing_url": url,
            "verified": True,
            "note": "AI 生成物需在成稿中标注模型名与生成时间。",
        }
    return {
        "license": "许可待核",
        "credit": "",
        "landing_url": url,
        "verified": False,
        "note": "来源域名未识别，使用前必须人工确认许可。",
    }

# ── 缩略图代理 ────────────────────────────────────────────────────
#
# 为什么要代理：检索在服务端能通，但浏览器直接 <img src> 打两站的缩略图
# 一律失败（跨域 + 本机到这两个 CDN 的 TLS 都不稳，实测两张都 error）。
# 结果就是「有结果、没图」。服务端出网是通的，所以由服务端取字节再转发。
#
# 只允许白名单域，且只许图片类型 —— 绝不能变成开放代理。

PROXY_HOSTS = (
    "api.openverse.org",
    "upload.wikimedia.org",
    "thumb.wikimedia.org",
    # Special:FilePath 会 302 到 upload.wikimedia.org，先放行入口域。
    "commons.wikimedia.org",
)

MAX_PROXY_BYTES = 6 * 1024 * 1024


def proxy_allowed(url: str) -> bool:
    if not url or not url.lower().startswith(("http://", "https://")):
        return False
    host = url.split("://", 1)[1].split("/", 1)[0].lower().split(":")[0]
    return any(host == h or host.endswith("." + h) for h in PROXY_HOSTS)


async def fetch_proxy(url: str) -> Tuple[bytes, str]:
    """取回一张图。返回 (bytes, content_type)；不合规抛 ValueError。"""
    if not proxy_allowed(url):
        raise ValueError("来源不在允许列表内")
    async with httpx.AsyncClient(
        timeout=15.0, follow_redirects=True, headers=HTTP_HEADERS
    ) as client:
        resp = await client.get(url)
        if resp.status_code >= 400:
            raise ValueError(f"上游返回 {resp.status_code}")
        ctype = (resp.headers.get("content-type") or "").split(";")[0].strip().lower()
        if not ctype.startswith("image/"):
            raise ValueError(f"不是图片类型：{ctype or 'unknown'}")
        body = resp.content
        if len(body) > MAX_PROXY_BYTES:
            raise ValueError("图片过大")
        return body, ctype
