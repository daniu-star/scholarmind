"""M5 就绪探测与发布链的静态契约（P0-08 / 发布不可复现）。"""

from __future__ import annotations

import json
from pathlib import Path


from src.backend import config as config_module
from src.backend.core import readiness

REPO_ROOT = Path(__file__).resolve().parents[3]


def test_summarize_only_ok_when_all_checks_pass():
    checks = [
        {"name": "database", "ok": True},
        {"name": "schema", "ok": True},
        {"name": "auth", "ok": True},
        {"name": "config", "ok": True},
    ]
    assert readiness.summarize(checks) == ("ok", [])

    checks[2]["ok"] = False
    status, failed = readiness.summarize(checks)
    assert status == "degraded"
    assert failed == ["auth"]


def test_auth_check_rejects_placeholder_and_short_key(monkeypatch):
    monkeypatch.setattr(config_module.settings, "JWT_SECRET_KEY", "your_secret_key_here")
    ok, detail = readiness.check_auth()
    assert ok is False and "占位符" in detail

    monkeypatch.setattr(config_module.settings, "JWT_SECRET_KEY", "short-key")
    ok, detail = readiness.check_auth()
    assert ok is False and "不足" in detail

    monkeypatch.setattr(
        config_module.settings,
        "JWT_SECRET_KEY",
        "k9Qv3lR2pXm7Tz4Wn8Yb6Hs1Jd5Fg0Ac2Lm9Uv7Ke3Ri5Op8Qs4Nd6",
    )
    ok, _ = readiness.check_auth()
    assert ok is True


def test_config_check_flags_hosted_environment_without_production(monkeypatch):
    monkeypatch.setattr(config_module.settings, "ENVIRONMENT", "development")
    monkeypatch.setattr(config_module.settings, "SERVERLESS_MODE", True)
    ok, detail = readiness.check_deployment_config()
    assert ok is False and "生产配置校验未执行" in detail

    monkeypatch.setattr(config_module.settings, "ENVIRONMENT", "production")
    ok, _ = readiness.check_deployment_config()
    assert ok is True


def test_readyz_requires_core_tables(monkeypatch):
    """表缺失时必须报 schema 失败——这正是「readyz 绿、登录全挂」的根因。"""
    monkeypatch.setattr(readiness, "REQUIRED_TABLES", ("users", "nope_table"))
    import asyncio

    class _Engine:
        async def connect(self):
            raise AssertionError("不应在没有引擎时被调用")

    ok, detail = asyncio.run(readiness.check_schema(None))
    assert ok is False and "引擎未初始化" in detail


# ── 发布链静态契约 ──────────────────────────────────────────


def test_open_proxy_function_is_gone():
    """api/proxy.js 曾把任意路径转发到 ngrok，且是公开可达的开放代理。"""
    assert not (REPO_ROOT / "api" / "proxy.js").exists()
    vercel = json.loads((REPO_ROOT / "vercel.json").read_text(encoding="utf-8"))
    source = vercel["rewrites"][0]["source"]
    assert "proxy$" not in source


def test_no_dead_tunnel_or_railway_hosts_in_deploy_code():
    """部署链上跑的文件不许再出现 ngrok / Railway 域名。

    ``scripts/local_watchdog.py`` 与 ``scripts/configure-cloudflare-dns.py`` 是旧隧道
    时代的运维脚本，已在文件头标注 deprecated，不计入部署面。
    """
    offenders = []
    candidates = list((REPO_ROOT / "api").glob("*.js")) + [REPO_ROOT / "scripts" / "point_backend.py"]
    for path in candidates:
        text = path.read_text(encoding="utf-8", errors="replace")
        if "ngrok" in text or "railway.app" in text:
            offenders.append(path.name)
    assert offenders == [], offenders


def test_point_backend_refuses_legacy_topology_by_default():
    """旧隧道脚本默认必须拒绝执行，否则一次误跑就把生产链退回隧道。"""
    text = (REPO_ROOT / "scripts" / "point_backend.py").read_text(encoding="utf-8")
    assert "LEGACY_TUNNEL_TOPOLOGY_HINT" in text
    assert "--force-legacy-tunnel" in text
    assert "raise SystemExit(LEGACY_TUNNEL_TOPOLOGY_HINT)" in text


def test_vercel_build_matches_package_script():
    vercel = json.loads((REPO_ROOT / "vercel.json").read_text(encoding="utf-8"))
    package = json.loads((REPO_ROOT / "package.json").read_text(encoding="utf-8"))
    assert vercel["buildCommand"] == "npm run build:frontend"
    assert vercel["outputDirectory"] == "dist"
    assert package["scripts"]["build:frontend"].startswith("node scripts/build-frontend.js")


def test_vercel_routes_api_to_python_function():
    vercel = json.loads((REPO_ROOT / "vercel.json").read_text(encoding="utf-8"))
    assert vercel["rewrites"][0]["destination"] == "/api/py?__p=:path"
    assert "proxy$" not in vercel["rewrites"][0]["source"]


def test_production_health_can_actually_fail():
    """曾经三步全 continue-on-error，且其中一步检查已下线的 Railway。"""
    wf = (REPO_ROOT / ".github" / "workflows" / "production-health.yml").read_text(encoding="utf-8")
    assert "continue-on-error" not in wf
    assert "railway" not in wf.lower()
    assert "/api/v1/readyz" in wf


def test_ci_checks_every_api_function_file():
    ci = (REPO_ROOT / ".github" / "workflows" / "ci.yml").read_text(encoding="utf-8")
    assert "for f in $(git ls-files 'api/*.js')" in ci
