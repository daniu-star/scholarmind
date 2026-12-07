"""把 Vercel 前端的 API 指向一个新的后端地址。

用法::

    python scripts/point_backend.py https://xxxx.trycloudflare.com

脚本会改写两处（其余不动）：

* ``vercel.json`` 里 ``/api/*`` 的 rewrite 目标（浏览器请求经 Vercel 代理转发）；
* ``api/platform-status.js`` 的 ``DEFAULT_BACKEND_ORIGIN``（状态页探测的后端）。

改完需要重新构建并部署前端，例如::

    npm run build:frontend
    bash /c/vtmp/vc.sh build --prod
    bash /c/vtmp/vc.sh deploy --prebuilt --prod --yes

为什么需要这个脚本：Cloudflare 快速隧道每次重启都会换域名，换域名就必须让
Vercel 的 rewrite 跟着换，否则 ``/api/*`` 会打到旧域名上返回 404。
"""

from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parents[1]
VERCEL_JSON = REPO_ROOT / "vercel.json"
STATUS_JS = REPO_ROOT / "api" / "platform-status.js"
OUTPUT_CONFIG = REPO_ROOT / ".vercel" / "output" / "config.json"
OUTPUT_STATUS = (
    REPO_ROOT / ".vercel" / "output" / "functions" / "api" / "platform-status.func" / "api" / "platform-status.js"
)
ORIGIN_RE = re.compile(r"const DEFAULT_BACKEND_ORIGIN = '[^']*';")


LEGACY_TUNNEL_TOPOLOGY_HINT = (
    "生产链路已是「Vercel Python 函数 + Neon」，/api/* 由 vercel.json 重写到 "
    "/api/py?__p=:path，不经过任何隧道。本脚本会把链路退回 2026-11 的隧道形态，"
    "默认拒绝执行；确需退回请加 --force-legacy-tunnel。"
)


def normalize(url: str) -> str:
    value = url.strip().rstrip("/")
    if not value.startswith(("http://", "https://")):
        raise SystemExit(f"后端地址必须以 http:// 或 https:// 开头：{url!r}")
    return value


def patch_vercel(path: Path, backend: str) -> str:
    data = json.loads(path.read_text(encoding="utf-8"))
    patched = False
    for rewrite in data.get("rewrites", []):
        if str(rewrite.get("source", "")).startswith("/api/"):
            rewrite["destination"] = f"{backend}/api/$1"
            patched = True
    if not patched:
        raise SystemExit("vercel.json 里没有找到 /api/* 的 rewrite 规则")
    path.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )
    return data["rewrites"][0]["destination"]


def patch_status(path: Path, backend: str) -> str:
    source = path.read_text(encoding="utf-8")
    if not ORIGIN_RE.search(source):
        raise SystemExit("platform-status.js 里没有找到 DEFAULT_BACKEND_ORIGIN")
    updated = ORIGIN_RE.sub(f"const DEFAULT_BACKEND_ORIGIN = '{backend}';", source, count=1)
    path.write_bytes(updated.replace("\r\n", "\n").encode("utf-8"))
    return backend


def patch_prebuilt(backend: str) -> list[str]:
    """Rewrite the already-built Vercel output so only ``deploy --prebuilt`` is needed.

    A full ``build:frontend`` + ``vc build --prod`` costs ~35 s. When only the tunnel
    hostname changed, patching ``.vercel/output`` in place lets the watchdog deploy the
    existing artifacts directly, cutting the public-API outage window roughly in half.
    """
    patched: list[str] = []
    data = json.loads(OUTPUT_CONFIG.read_text(encoding="utf-8"))
    for route in data.get("routes", []):
        dest = str(route.get("dest", ""))
        if dest.endswith("/api/$1") and dest.startswith(("http://", "https://")):
            route["dest"] = f"{backend}/api/$1"
            patched.append(str(OUTPUT_CONFIG))
    if not patched:
        for rewrite in data.get("rewrites", []):
            if str(rewrite.get("source", "")).startswith("/api/"):
                rewrite["destination"] = f"{backend}/api/$1"
                patched.append(str(OUTPUT_CONFIG))
                break
    if not patched:
        raise SystemExit(".vercel/output/config.json 里没有找到 /api/* 的转发规则")
    OUTPUT_CONFIG.write_text(
        json.dumps(data, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
        newline="\n",
    )

    source = OUTPUT_STATUS.read_text(encoding="utf-8")
    if not ORIGIN_RE.search(source):
        raise SystemExit("prebuilt platform-status.js 里没有找到 DEFAULT_BACKEND_ORIGIN")
    updated = ORIGIN_RE.sub(f"const DEFAULT_BACKEND_ORIGIN = '{backend}';", source, count=1)
    OUTPUT_STATUS.write_bytes(updated.replace("\r\n", "\n").encode("utf-8"))
    patched.append(str(OUTPUT_STATUS))
    return patched


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="把 Vercel 前端的 API 指向新的后端地址")
    parser.add_argument("backend", help="后端基地址，例如 https://xxx.trycloudflare.com")
    parser.add_argument(
        "--force-legacy-tunnel",
        action="store_true",
        help="确需退回 2026-11 隧道拓扑时才加（默认拒绝）",
    )
    parser.add_argument(
        "--prebuilt",
        action="store_true",
        help="同时改写 .vercel/output，使它可直接 deploy --prebuilt（跳过重新构建）",
    )
    args = parser.parse_args(argv)
    if not getattr(args, "force_legacy_tunnel", False):
        raise SystemExit(LEGACY_TUNNEL_TOPOLOGY_HINT)

    backend = normalize(args.backend)
    rewrite = patch_vercel(VERCEL_JSON, backend)
    origin = patch_status(STATUS_JS, backend)

    print(f"vercel.json rewrite -> {rewrite}")
    print(f"platform-status origin -> {origin}")
    if args.prebuilt:
        for path in patch_prebuilt(backend):
            print(f"prebuilt patched -> {path}")
        print("下一步：vc deploy --prebuilt --prod --yes")
    else:
        print("下一步：npm run build:frontend && vc build --prod && vc deploy --prebuilt --prod --yes")
    return 0


if __name__ == "__main__":
    sys.exit(main())
