"""素材收集师三个端点的契约测试。

不打真实网络的理由：检索依赖外部站，测试里跑会偶发失败，
而且我们要验的是「过滤、归一、降级」这些本地逻辑。
上游响应形状用 minimal fixtures 复刻（字段名取自两站真实返回）。
"""


import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from src.backend.routers import assets as assets_module
from src.backend.services import asset_service


@pytest.fixture()
def client(monkeypatch):
    """只挂 assets 路由的最小 app —— 免得拉起整站（含 DB / 中间件）。"""
    from src.backend.core.dependencies import get_current_user

    app = FastAPI()
    app.include_router(assets_module.router, prefix="/api/v1")
    app.dependency_overrides[get_current_user] = lambda: type("U", (), {"id": 1})()
    return TestClient(app)


def test_license_labels():
    assert asset_service._license_label("pdm") == "公有领域"
    assert asset_service._license_label("CC0") == "CC0"
    assert asset_service._license_label("CC BY-SA 4.0") == "CC BY-SA"
    assert asset_service._license_label("CC BY 4.0") == "CC BY"
    assert asset_service._license_label("") == "许可待核"


def test_non_permissive_dropped():
    assert asset_service._is_permissive("CC BY-SA") is True
    assert asset_service._is_permissive("许可待核") is True
    assert asset_service._is_permissive("非商用（不建议）") is False


def test_openverse_normalize(monkeypatch):
    class FakeResp:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "results": [
                    {
                        "id": "abc-123",
                        "title": "Paper texture",
                        "thumbnail": "https://api.openverse.org/v1/images/abc/thumb/",
                        "url": "https://example.org/paper.jpg",
                        "license": "cc0",
                        "creator": "someone",
                        "foreign_landing_url": "https://example.org/page",
                        "width": 1600,
                        "height": 1000,
                    }
                ]
            }

    class FakeClient:
        async def get(self, *a, **kw):
            return FakeResp()

    import asyncio

    items = asyncio.run(asset_service._openverse(FakeClient(), "paper", 4))
    assert len(items) == 1
    it = items[0]
    assert it["source"] == "openverse"
    assert it["license"] == "CC0"
    assert it["id"].startswith("ov-")
    assert it["ratio"] == pytest.approx(1.6)
    assert it["retrieved_at"]


def test_wikimedia_normalize_and_strip_tags(monkeypatch):
    class FakeResp:
        def raise_for_status(self):
            return None

        def json(self):
            return {
                "query": {
                    "pages": {
                        "1": {
                            "pageid": 42,
                            "title": "File:Field_notes.jpg",
                            "imageinfo": [
                                {
                                    "thumburl": "https://upload.wikimedia.org/x/480px.jpg",
                                    "url": "https://upload.wikimedia.org/x/full.jpg",
                                    "descriptionurl": "https://commons.wikimedia.org/wiki/File:Field_notes.jpg",
                                    "mime": "image/jpeg",
                                    "width": 1200,
                                    "height": 800,
                                    "extmetadata": {
                                        "LicenseShortName": {"value": "CC BY-SA 4.0"},
                                        "Artist": {"value": '<a href="#">Zhang Wei</a>'},
                                    },
                                }
                            ],
                        }
                    }
                }
            }

    class FakeClient:
        async def get(self, *a, **kw):
            return FakeResp()

    import asyncio

    items = asyncio.run(asset_service._wikimedia(FakeClient(), "field", "image", 4))
    assert len(items) == 1
    assert items[0]["title"] == "Field notes"
    assert items[0]["credit"] == "Zhang Wei"
    assert items[0]["license"] == "CC BY-SA"


def test_dedupe_and_landscape_filter():
    rows = [
        {"href": "a", "ratio": 1.8},
        {"href": "a", "ratio": 1.8},
        {"href": "b", "ratio": 0.4},
        {"href": "c", "ratio": 0.9},
        {"href": "d", "ratio": 1.2},
        {"href": "e", "ratio": 0.7},
    ]
    deduped = asset_service._dedupe(rows)
    assert len(deduped) == 5
    kept = asset_service._prefer_landscape(deduped)
    assert all(i["ratio"] >= 0.62 for i in kept)
    assert len(kept) == 4


def test_search_caches_and_reports_license_summary(monkeypatch):
    asset_service._CACHE.clear()

    async def fake_search_impl(*_a, **_kw):
        raise AssertionError("应命中缓存或走 fixture 分支")

    calls = {"n": 0}

    async def fake_gather(calls_):
        globals()["_calls"] = calls
        return {
            "openverse": (
                [
                    {
                        "id": "ov-1",
                        "title": "t",
                        "kind": "image",
                        "source": "openverse",
                        "thumb": "https://x/1.jpg",
                        "href": "https://x/1.jpg",
                        "license": "CC0",
                        "credit": "c",
                        "landing_url": "https://x/1",
                        "ratio": 1.6,
                        "retrieved_at": "2026-01-01T00:00:00+00:00",
                    }
                ],
                None,
            ),
            "wikimedia-image": ([], "HTTPStatusError: 503"),
            "wikimedia-video": ([], None),
        }

    monkeypatch.setattr(asset_service, "_gather", fake_gather)
    import asyncio

    first = asyncio.run(asset_service.search("paper", "image", 4))
    assert first["cached"] is False
    assert first["license_summary"] == {"CC0": 1}
    assert first["errors"] and "503" in first["errors"][0]

    second = asyncio.run(asset_service.search("paper", "image", 4))
    assert second["cached"] is True


def test_generate_without_credentials_is_quiet(monkeypatch):
    monkeypatch.setattr(asset_service.settings, "SEEDREAM_API_KEY", "")
    monkeypatch.setattr(asset_service.settings, "ARK_API_KEY", "")
    import asyncio

    out = asyncio.run(asset_service.generate("一张纸纹"))
    assert out["error"] == "capability_unavailable"
    assert "fallback" in out


def test_license_for_domains():
    assert asset_service.license_for("https://api.openverse.org/v1/images/x/thumb/")["verified"] is False
    assert asset_service.license_for("https://commons.wikimedia.org/wiki/File:X")["credit"] == "Wikimedia Commons"
    ai = asset_service.license_for("https://ark.cn-beijing.volces.com/x.png")
    assert ai["license"] == "AI 生成" and ai["verified"] is True
    unknown = asset_service.license_for("https://example.com/a.png")
    assert unknown["license"] == "许可待核"


# ── 端点层 ────────────────────────────────────────────────────────


def test_search_endpoint_requires_login():
    from src.backend.core.dependencies import get_current_user

    app = FastAPI()
    app.include_router(assets_module.router, prefix="/api/v1")
    bare = TestClient(app)
    r = bare.post("/api/v1/assets/search", json={"query": "paper"})
    assert r.status_code in (401, 403)


def test_search_endpoint_payload(client, monkeypatch):
    async def fake_search(query, kind, limit):
        return {
            "items": [{"id": "x"}],
            "source": "server",
            "license_summary": {"CC0": 1},
            "cached": False,
            "query": query,
            "kind": kind,
        }

    monkeypatch.setattr(assets_module.asset_service, "search", fake_search)
    r = client.post("/api/v1/assets/search", json={"query": "纸纹", "kind": "image", "limit": 8})
    assert r.status_code == 200
    body = r.json()
    assert body["license_summary"] == {"CC0": 1}
    assert body["kind"] == "image"


def test_search_endpoint_rejects_bad_kind_and_limit(client):
    assert client.post("/api/v1/assets/search", json={"query": "x", "kind": "audio"}).status_code == 422
    assert client.post("/api/v1/assets/search", json={"query": "x", "limit": 99}).status_code == 422


def test_generate_endpoint_unavailable(client, monkeypatch):
    monkeypatch.setattr(assets_module.asset_service, "generation_available", lambda: False)
    r = client.post("/api/v1/assets/generate", json={"prompt": "纸纹背景"})
    assert r.status_code == 200
    assert r.json()["error"] == "capability_unavailable"


def test_license_endpoint_validates_scheme(client):
    assert client.get("/api/v1/assets/license", params={"source_url": "ftp://x/a.png"}).status_code == 400
    ok = client.get("/api/v1/assets/license", params={"source_url": "https://commons.wikimedia.org/wiki/File:X"})
    assert ok.status_code == 200
    assert ok.json()["credit"] == "Wikimedia Commons"

def test_upstream_requests_carry_user_agent():
    """Wikimedia 会对无身份的自动化请求回 403（线上实测），必须带 UA。"""
    assert "User-Agent" in asset_service.HTTP_HEADERS
    ua = asset_service.HTTP_HEADERS["User-Agent"]
    assert "ScholarMind" in ua
    # 政策要求带项目地址或联系方式，两者至少要有一个能识别出调用方。
    assert "quannengyanjiu.cn" in ua or "@" in ua

def test_openverse_thumb_falls_back_to_commons_special_filepath():
    """Openverse 的 /thumb/ 对无会话请求回 424，需要换成 Commons 缩略图。"""
    thumb = asset_service._thumb_for(
        "https://upload.wikimedia.org/wikipedia/commons/0/08/Carousel%2C_pen_%26_ink_wash_drawing.png",
        "https://api.openverse.org/v1/images/a504/thumb/",
    )
    assert thumb.startswith("https://commons.wikimedia.org/wiki/Special:FilePath/")
    assert thumb.endswith("?width=480")
    assert "Carousel" in thumb


def test_thumb_that_already_works_is_kept():
    """非 Openverse 的缩略图别乱改，原样返回。"""
    assert asset_service._thumb_for("https://x/y.jpg", "https://thumb.wikimedia.org/a.jpg") == (
        "https://thumb.wikimedia.org/a.jpg"
    )


def test_proxy_allowlist_covers_redirect_target():
    """Special:FilePath 302 到 upload.wikimedia.org，两端都要在白名单里。"""
    assert asset_service.proxy_allowed("https://commons.wikimedia.org/wiki/Special:FilePath/X.png")
    assert asset_service.proxy_allowed("https://upload.wikimedia.org/wikipedia/commons/0/08/X.png")
    assert not asset_service.proxy_allowed("https://evil.example.com/x.png")
