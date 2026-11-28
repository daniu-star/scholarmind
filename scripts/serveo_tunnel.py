"""Keep a Serveo SSH tunnel to the local backend alive, and record its URL.

Serveo gives a random ``*.serveousercontent.com`` hostname per connection, so the
current URL is written to ``C:/vtmp/logs/serveo.json`` for the watchdog to read.

Why Serveo: the Cloudflare quick tunnel is unusable on this machine (the local
transparent proxy resolves ``*.argotunnel.com`` to 198.18.x fake addresses and
every TLS handshake to the Cloudflare edge is reset). Serveo's SSH transport
works through the same proxy.

Usage::

    python scripts/serveo_tunnel.py --target-port 8020
"""

from __future__ import annotations

import argparse
import json
import logging
import re
import subprocess
import sys
import time
from pathlib import Path

LOGGER = logging.getLogger("serveo_tunnel")
URL_RE = re.compile(r"https://[a-z0-9-]+\.serveousercontent\.com")
SSH_CANDIDATES = (
    r"C:\Windows\System32\OpenSSH\ssh.exe",
    r"C:\Program Files\Git\usr\bin\ssh.exe",
    "ssh",
)


def _reconfigure_streams() -> None:
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")
        except Exception:
            pass


def find_ssh() -> str:
    for candidate in SSH_CANDIDATES:
        if candidate == "ssh" or Path(candidate).exists():
            return candidate
    raise SystemExit("找不到 ssh 客户端")


def write_state(path: Path, payload: dict) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(".tmp")
    tmp.write_text(json.dumps(payload, ensure_ascii=False, indent=2), encoding="utf-8")
    tmp.replace(path)


def run_once(ssh: str, port: int, state_path: Path, log_path: Path) -> None:
    cmd = [
        ssh,
        "-o", "StrictHostKeyChecking=no",
        "-o", "ServerAliveInterval=15",
        "-o", "ServerAliveCountMax=3",
        "-o", "ExitOnForwardFailure=yes",
        "-R", f"80:127.0.0.1:{port}",
        "serveo.net",
    ]
    LOGGER.info("starting tunnel: %s", " ".join(cmd))
    log_path.parent.mkdir(parents=True, exist_ok=True)
    with log_path.open("a", encoding="utf-8", errors="replace") as log:
        log.write(f"\n=== {time.strftime('%Y-%m-%d %H:%M:%S')} starting ===\n")
        log.flush()
        proc = subprocess.Popen(
            cmd,
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
            encoding="utf-8",
            errors="replace",
            bufsize=1,
        )
        url = None
        try:
            assert proc.stdout is not None
            for line in proc.stdout:
                log.write(line)
                log.flush()
                if url is None:
                    match = URL_RE.search(line)
                    if match:
                        url = match.group(0)
                        write_state(
                            state_path,
                            {"url": url, "pid": proc.pid, "updated_at": time.time()},
                        )
                        LOGGER.info("tunnel url: %s", url)
            proc.wait()
        finally:
            if proc.poll() is None:
                proc.terminate()


def main() -> int:
    _reconfigure_streams()
    parser = argparse.ArgumentParser(description="keep a Serveo tunnel alive")
    parser.add_argument("--target-port", type=int, default=8020)
    parser.add_argument("--state", default="C:/vtmp/logs/serveo.json")
    parser.add_argument("--log", default="C:/vtmp/logs/serveo-tunnel.log")
    parser.add_argument("--retry-delay", type=float, default=5.0)
    args = parser.parse_args()

    logging.basicConfig(
        level=logging.INFO,
        format="%(asctime)s %(levelname)s %(message)s",
        handlers=[
            logging.StreamHandler(sys.stdout),
            logging.FileHandler(args.log, encoding="utf-8"),
        ],
    )
    ssh = find_ssh()
    state_path = Path(args.state)
    log_path = Path(args.log)
    while True:
        try:
            run_once(ssh, args.target_port, state_path, log_path)
        except Exception as exc:  # noqa: BLE001 - supervisor must not die
            LOGGER.warning("tunnel run failed: %s", exc)
        LOGGER.info("tunnel exited, restarting in %.1fs", args.retry_delay)
        time.sleep(args.retry_delay)


if __name__ == "__main__":
    raise SystemExit(main())
