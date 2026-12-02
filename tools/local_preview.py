"""本地预览服务器：静态产物 + /api 反代到本机后端。

用途：在没有可用公网隧道时，仍然能以真实浏览器跑端到端验收
（前端与生产同构，唯一差别是 /api 走本地环回而不是 Vercel 边缘）。

用法：
    python tools/local_preview.py --port 4173 --backend http://127.0.0.1:8023
"""

from __future__ import annotations

import argparse
import http.client
import json
import mimetypes
import os
import sys
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parent.parent
DEFAULT_STATIC = ROOT / ".vercel" / "output" / "static"
HOP_BY_HOP = {
    "connection",
    "keep-alive",
    "proxy-authenticate",
    "proxy-authorization",
    "te",
    "trailers",
    "transfer-encoding",
    "upgrade",
    "host",
    "content-length",
}


class Handler(BaseHTTPRequestHandler):
    server_version = "ScholarMindPreview/1.0"
    protocol_version = "HTTP/1.1"

    # 由 main() 注入
    static_dir: Path = DEFAULT_STATIC
    backend: str = "http://127.0.0.1:8023"

    def log_message(self, fmt: str, *args: object) -> None:  # noqa: D102 - 简化日志
        sys.stderr.write("[preview] " + (fmt % args) + "\n")

    # ── 路由 ────────────────────────────────────────────────────────
    def do_GET(self) -> None:  # noqa: N802
        if self.path.startswith("/api/"):
            self._proxy()
        else:
            self._static()

    def do_POST(self) -> None:  # noqa: N802
        self._proxy() if self.path.startswith("/api/") else self._not_found()

    do_PUT = do_POST  # noqa: N815
    do_PATCH = do_POST  # noqa: N815

    def do_DELETE(self) -> None:  # noqa: N802
        self._proxy() if self.path.startswith("/api/") else self._not_found()

    def do_OPTIONS(self) -> None:  # noqa: N802
        self.send_response(204)
        self.send_header("Access-Control-Allow-Origin", "*")
        self.send_header("Access-Control-Allow-Headers", "*")
        self.send_header("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS")
        self.send_header("Content-Length", "0")
        self.end_headers()

    def _not_found(self) -> None:
        self.send_error(404)

    # ── 静态文件 ────────────────────────────────────────────────────
    def _static(self) -> None:
        raw = urlsplit(self.path).path
        rel = raw.lstrip("/") or "index.html"
        target = (self.static_dir / rel).resolve()
        if not str(target).startswith(str(self.static_dir.resolve())) or not target.is_file():
            target = self.static_dir / "index.html"
        body = target.read_bytes()
        mime = mimetypes.guess_type(str(target))[0] or "application/octet-stream"
        if target.suffix == ".js":
            mime = "text/javascript; charset=utf-8"
        elif target.suffix == ".css":
            mime = "text/css; charset=utf-8"
        elif target.suffix == ".html":
            mime = "text/html; charset=utf-8"
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    # ── 反向代理 ────────────────────────────────────────────────────
    def _proxy(self) -> None:
        parts = urlsplit(self.backend)
        length = int(self.headers.get("Content-Length") or 0)
        body = self.rfile.read(length) if length else None
        headers = {k: v for k, v in self.headers.items() if k.lower() not in HOP_BY_HOP}
        conn = http.client.HTTPConnection(parts.hostname, parts.port or 80, timeout=180)
        try:
            conn.request(self.command, self.path, body=body, headers=headers)
            resp = conn.getresponse()
            data = resp.read()
            self.send_response(resp.status)
            for key, value in resp.getheaders():
                # Content-Encoding 必须原样转发：body 仍是压缩字节，
                # 去掉这个头会让浏览器把 gzip 流当明文解析（Unexpected token）。
                if key.lower() in HOP_BY_HOP:
                    continue
                self.send_header(key, value)
            self.send_header("Content-Length", str(len(data)))
            self.send_header("Access-Control-Allow-Origin", "*")
            self.end_headers()
            self.wfile.write(data)
        except Exception as exc:  # noqa: BLE001 - 预览服务器，报错原样返回
            payload = json.dumps({"detail": f"preview proxy error: {exc}"}).encode()
            self.send_response(502)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(payload)))
            self.end_headers()
            self.wfile.write(payload)
        finally:
            conn.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="本地预览服务器（静态 + /api 反代）")
    parser.add_argument("--port", type=int, default=4173)
    parser.add_argument("--host", default="127.0.0.1")
    parser.add_argument("--backend", default=os.environ.get("PREVIEW_BACKEND", "http://127.0.0.1:8023"))
    parser.add_argument("--static", default=str(DEFAULT_STATIC))
    args = parser.parse_args()

    Handler.static_dir = Path(args.static)
    Handler.backend = args.backend
    if not (Handler.static_dir / "index.html").is_file():
        print(f"静态产物不存在：{Handler.static_dir}/index.html", file=sys.stderr)
        return 2

    server = ThreadingHTTPServer((args.host, args.port), Handler)
    server.daemon_threads = True
    print(f"preview on http://{args.host}:{args.port} -> static={Handler.static_dir} api={Handler.backend}")
    threading.current_thread().name = "preview-main"
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
