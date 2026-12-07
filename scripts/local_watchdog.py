"""Local hosting watchdog for ScholarMind.

Runs as a Windows service (NSSM). Two duties:

1. Keep the backend alive: if ``/api/v1/health`` fails twice in a row, restart the
   ``ScholarmindBackend`` service.
2. Keep the public frontend pointing at the *current* Cloudflare quick-tunnel URL:
   quick tunnels get a new hostname every time the tunnel process restarts, so when
   the URL changes we update ``vercel.json`` / ``api/platform-status.js`` via
   ``scripts/point_backend.py`` and redeploy the static build.

Design notes:
- Everything is appended to ``C:/vtmp/logs/watchdog.log`` so the operator can audit
  what happened overnight.
- A JSON state file remembers the last deployed tunnel URL; a no-op loop does nothing.
- Failures never crash the loop; the service restarts on its own if the process dies.

.. deprecated:: 2026-12-04

    这是 2026-11 的隧道运维脚本。生产链路自 2026-12-03 起是
    「Vercel Python 函数直连 Neon」（见 ``docs/reports/DEPLOYMENT_STATUS.md`` §13），
    ``/api/*`` 由 ``vercel.json`` 重写到 ``/api/py?__p=:path``，不再有隧道与 Railway。
    仅在回滚到旧拓扑时才需要本脚本；执行前先读 §13。
"""

from __future__ import annotations

import json
import os
import re
import subprocess
import sys
import time
from datetime import datetime, timezone
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
LOG_DIR = Path(os.environ.get("WATCHDOG_LOG_DIR", "C:/vtmp/logs"))
STATE_FILE = Path(os.environ.get("WATCHDOG_STATE_FILE", str(REPO / "tmp" / "watchdog-state.json")))
TUNNEL_LOG = Path(os.environ.get("WATCHDOG_TUNNEL_LOG", "C:/vtmp/logs/serveo.log"))
HEALTH_URL = os.environ.get("WATCHDOG_HEALTH_URL", "http://127.0.0.1:8023/api/v1/health")
EDGE_IPS = [
    ip.strip()
    for ip in os.environ.get("WATCHDOG_EDGE_IPS", "37.27.37.254").split(",")
    if ip.strip()
]
PUBLIC_STATUS_URL = os.environ.get(
    "WATCHDOG_PUBLIC_STATUS_URL", "https://www.quannengyanjiu.cn/api/platform-status"
)
BACKEND_SERVICE = os.environ.get("WATCHDOG_BACKEND_SERVICE", "ScholarmindBackend")
#: 架构 V2 的后端由 WSL systemd 托管（端口 8023），NSSM 的 8020 实例只剩旧代码做兜底。
BACKEND_TRIGGER = Path(os.environ.get("WATCHDOG_RESTART_BACKEND_TRIGGER", str(REPO / "tmp" / "restart-backend.trigger")))
TUNNEL_SERVICE = os.environ.get("WATCHDOG_TUNNEL_SERVICE", "ScholarmindTunnel")
INTERVAL_SECONDS = int(os.environ.get("WATCHDOG_INTERVAL_SECONDS", "120"))
FAST_SECONDS = int(os.environ.get("WATCHDOG_FAST_SECONDS", "20"))
TUNNEL_DEAD_LIMIT = int(os.environ.get("WATCHDOG_TUNNEL_DEAD_LIMIT", "2"))
PUBLIC_CHECK_SECONDS = int(os.environ.get("WATCHDOG_PUBLIC_CHECK_SECONDS", "30"))
VC_SH = os.environ.get("WATCHDOG_VC_SH", "C:/vtmp/vc.sh")
# Plain ``bash`` resolves to C:\Windows\System32\bash.exe (WSL) inside a Windows
# service, and WSL refuses ``/c/...`` paths with E_ACCESSDENIED -- pin MSYS bash.
BASH_BIN = os.environ.get("WATCHDOG_BASH", "C:/Program Files/Git/bin/bash.exe")
URL_RE = re.compile(
    r"https?://[a-z0-9-]+\.(?:serveousercontent\.com|app\.lhr\.life"
    r"|ngrok-free\.dev|ngrok-free\.app)"
    r"|[a-z0-9-]+\.(?:app\.lhr\.life|ngrok-free\.dev|ngrok-free\.app)"
)


def _reconfigure_streams() -> None:
    """Windows service stdout defaults to the OEM codepage (GBK); logs contain non-ASCII."""
    for stream in (sys.stdout, sys.stderr):
        try:
            stream.reconfigure(encoding="utf-8", errors="replace")  # type: ignore[attr-defined]
        except (AttributeError, ValueError):
            pass


def now() -> str:
    return datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def log(message: str) -> None:
    line = f"[{now()}] {message}"
    try:
        print(line, flush=True)
    except UnicodeEncodeError:
        pass
    try:
        LOG_DIR.mkdir(parents=True, exist_ok=True)
        with (LOG_DIR / "watchdog.log").open("a", encoding="utf-8") as handle:
            handle.write(line + "\n")
    except OSError:
        pass


def run(argv: list[str], *, cwd: Path | None = None, timeout: int = 300) -> tuple[int, str]:
    """Run a command, capture combined output, never raise."""
    try:
        completed = subprocess.run(
            argv,
            cwd=str(cwd or REPO),
            capture_output=True,
            text=True,
            timeout=timeout,
            encoding="utf-8",
            errors="replace",
        )
        return completed.returncode, (completed.stdout or "") + (completed.stderr or "")
    except FileNotFoundError as exc:
        return 127, f"not found: {exc}"
    except subprocess.TimeoutExpired:
        return 124, f"timeout after {timeout}s: {argv[:2]}"


def public_backend_ok() -> bool | None:
    """Ask the public status page whether the backend is healthy.

    Returns ``None`` when the status page itself cannot be fetched (local network
    problem), so a broken proxy never looks like a dead tunnel.
    """
    code, output = run(
        ["curl.exe", "-sS", "--max-time", "12", PUBLIC_STATUS_URL],
        timeout=40,
    )
    if code != 0 or not output.strip():
        return None
    return '"backend":"ok"' in output.replace(" ", "")


def check_health() -> bool:
    code, output = run(["curl.exe", "-sS", "-o", "NUL", "-w", "%{http_code}", "--max-time", "10", HEALTH_URL])
    return code == 0 and output.strip().endswith("200")


def _normalize(url: str) -> str:
    return url if url.startswith("https://") else "https://" + url


def probe(url: str) -> bool:
    """Probe a tunnel URL through the real edge IP.

    The local resolver hands out 198.18.x fake IPs for *.serveousercontent.com, so a
    plain request fails even when the tunnel is healthy for real visitors; pinning the
    DoH-discovered edge IP with ``--resolve`` makes the probe trustworthy.
    """
    host = re.sub(r"^https://", "", url).split("/")[0]
    pinned = host.endswith("serveousercontent.com")
    edges = EDGE_IPS if pinned else [None]
    for edge in edges:
        args = [
            "curl.exe",
            "-sS",
            "-o",
            "NUL",
            "-w",
            "%{http_code}",
            "--max-time",
            "12",
            "-H",
            "ngrok-skip-browser-warning: true",
        ]
        if edge:
            args += ["--resolve", f"{host}:443:{edge}"]
        args.append(f"https://{host}/api/v1/health")
        code, output = run(args, timeout=40)
        if code == 0 and output.strip().endswith("200"):
            return True
    return False


def current_tunnel_url() -> str | None:
    """Return the newest *live* tunnel URL from the serveo log.

    ``serveo`` prints a fresh random hostname on every SSH (re)connect and older
    entries in the log stay behind, so we probe newest-first and return the first
    one that actually answers through the edge.
    """
    candidates = tunnel_url_candidates()
    for candidate in candidates:
        if probe(candidate):
            return candidate
    return None


def tunnel_url_candidates() -> list[str]:
    """Every tunnel URL seen in the log, newest first."""
    try:
        text = TUNNEL_LOG.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return []
    seen: list[str] = []
    for match in reversed(URL_RE.findall(text)):
        url = _normalize(match.rstrip("/"))
        if url not in seen:
            seen.append(url)
    return seen


TRIGGER_FILE = Path(os.environ.get("WATCHDOG_RESTART_TRIGGER", str(REPO / "tmp" / "restart-tunnel.trigger")))


def restart_tunnel() -> None:
    """Ask WSL to restart the serveo unit via a filesystem trigger.

    The watchdog itself runs under WSL interop, so calling ``wsl.exe`` from inside a
    WSL-launched Windows process fails with ``Wsl/E_ACCESSDENIED`` (nested WSL);
    touching a trigger file that a ``systemd.path`` unit watches sidesteps that.
    """
    log("tunnel is dead -> asking systemd to restart scholarmind-serveo.service")
    try:
        TRIGGER_FILE.parent.mkdir(parents=True, exist_ok=True)
        TRIGGER_FILE.write_text(now(), encoding="utf-8")
        log(f"restart trigger written: {TRIGGER_FILE}")
    except OSError as exc:
        log(f"restart trigger failed: {exc!r}")


def read_state() -> dict:
    try:
        return json.loads(STATE_FILE.read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError):
        return {}


def write_state(state: dict) -> None:
    STATE_FILE.parent.mkdir(parents=True, exist_ok=True)
    STATE_FILE.write_text(json.dumps(state, ensure_ascii=False, indent=2), encoding="utf-8")


def service_action(service: str, action: str) -> None:
    code, output = run(["sc.exe", action, service], timeout=60)
    log(f"service {action} {service}: rc={code} {output.strip()[:160]}")


def restart_backend() -> None:
    """Prefer the systemd-managed V2 backend; fall back to the NSSM service.

    ``sc.exe stop`` needs an elevated token, so on a machine where UAC is declined the
    NSSM path silently fails.  The systemd unit running inside WSL is reachable through
    a trigger file (same trick as the tunnel), which needs no elevation at all.
    """
    log("health check failed twice -> restarting backend")
    try:
        BACKEND_TRIGGER.parent.mkdir(parents=True, exist_ok=True)
        BACKEND_TRIGGER.write_text(now(), encoding="utf-8")
        log(f"backend restart trigger written: {BACKEND_TRIGGER}")
    except OSError as exc:
        log(f"backend restart trigger failed: {exc!r}")
    service_action(BACKEND_SERVICE, "stop")
    time.sleep(3)
    service_action(BACKEND_SERVICE, "start")


def vercel_credentials_present() -> bool:
    """Cheap pre-check so an expired CLI login does not trigger endless rebuilds."""
    home = Path(os.environ.get("USERPROFILE") or os.path.expanduser("~"))
    return (home / "AppData" / "Roaming" / "com.vercel.cli" / "Data" / "auth.json").exists()


def verify_public(attempts: int = 3, delay: float = 6.0) -> bool:
    """Poll the public status a few times: Vercel edge propagation lags a deploy."""
    output = ""
    for attempt in range(1, attempts + 1):
        code, output = run(["curl.exe", "-sS", "--max-time", "20", PUBLIC_STATUS_URL], timeout=45)
        ok = code == 0 and '"backend":"ok"' in (output or "").replace(" ", "")
        log(f"public platform-status ok={ok} (attempt {attempt}/{attempts}) {(output or '').strip()[:160]}")
        if ok:
            return True
        if attempt < attempts:
            time.sleep(delay)
    return False


def republish(new_url: str) -> bool:
    """Repoint Vercel at the new tunnel URL.

    Fast path: rewrite the local ``.vercel/output`` bundle and run
    ``deploy --prebuilt`` only (no vite rebuild) so the public-API outage stays short.
    Falls back to a full rebuild when the prebuilt output is missing or stale.
    """
    log(f"tunnel URL changed -> {new_url}; repointing frontend")
    if not vercel_credentials_present():
        log("no Vercel CLI credentials (auth.json missing); need `vc login` before republish")
        return False
    code, output = run([sys.executable, "scripts/point_backend.py", new_url, "--prebuilt"], timeout=120)
    log(f"point_backend --prebuilt rc={code} {(output or '').strip()[-200:]}")
    if code == 0:
        code, output = run([BASH_BIN, VC_SH, "deploy", "--prebuilt", "--prod", "--yes"], timeout=600)
        log(f"vc deploy (fast path) rc={code} {(output or '').strip()[-200:]}")
        if code == 0 and verify_public():
            return True
        log("fast path deploy did not verify; falling back to a full rebuild")

    code, output = run([sys.executable, "scripts/point_backend.py", new_url], timeout=120)
    log(f"point_backend rc={code} {(output or '').strip()[:200]}")
    if code != 0:
        return False

    code, output = run(["npm.cmd", "run", "build:frontend"], timeout=300)
    log(f"build:frontend rc={code} {(output or '').strip()[-200:]}")
    if code != 0:
        return False

    for step in (["build", "--prod"], ["deploy", "--prebuilt", "--prod", "--yes"]):
        code, output = run([BASH_BIN, VC_SH, *step], timeout=600)
        log(f"vc {' '.join(step)} rc={code} {(output or '').strip()[-200:]}")
        if code != 0:
            return False

    return verify_public()


def main() -> int:
    _reconfigure_streams()
    # systemd Environment= does not reach a Windows python launched through WSL interop
    # (WSLENV is unreliable here too), so allow explicit CLI overrides.
    global FAST_SECONDS, INTERVAL_SECONDS
    for flag, attr in (("--fast", "FAST_SECONDS"), ("--interval", "INTERVAL_SECONDS")):
        if flag in sys.argv:
            try:
                value = int(sys.argv[sys.argv.index(flag) + 1])
            except (IndexError, ValueError):
                print(f"{flag} needs an integer argument", file=sys.stderr)
                return 2
            globals()[attr] = value
    log(f"watchdog starting (fast={FAST_SECONDS}s, interval={INTERVAL_SECONDS}s, repo={REPO})")
    failures = 0
    dead = 0
    dead_local = 0
    last_slow = 0.0
    next_attempt = 0.0
    next_public_check = 0.0
    backoff = 0

    def slow_pass() -> None:
        """Backend health + dead-tunnel escalation (expensive, runs every ``interval``)."""
        nonlocal failures, dead
        healthy = check_health()
        failures = 0 if healthy else failures + 1
        if failures >= 2:
            restart_backend()
            failures = 0
            return
        url = current_tunnel_url()
        if not url:
            dead += 1
            log(f"no live tunnel URL (attempt {dead}/{TUNNEL_DEAD_LIMIT})")
            if dead >= TUNNEL_DEAD_LIMIT:
                restart_tunnel()
                dead = 0
        else:
            dead = 0

    while True:
        try:
            candidates = tunnel_url_candidates()
            newest = candidates[0] if candidates else None
            state = read_state()
            if newest and newest != state.get("tunnel_url") and time.monotonic() >= next_attempt:
                # A reconnect happened: republish immediately instead of waiting for
                # the slow health cycle, then confirm the new URL really answers.
                if probe(newest):
                    if republish(newest):
                        state["tunnel_url"] = newest
                        state["deployed_at"] = now()
                        write_state(state)
                        backoff = 0
                    else:
                        backoff = min(backoff + 1, 4)
                        delay = 60 * backoff
                        next_attempt = time.monotonic() + delay
                        log(f"republish failed; retrying in {delay}s (backoff {backoff}/4)")
                else:
                    log(f"newest tunnel URL not live yet: {newest}")
            # serveo sometimes expires the forward while the ssh session stays up, so
            # no new URL ever shows up. Use the *public* status as the signal: the
            # direct edge probe is unreliable behind this machine's transparent proxy
            # and produced false "not answering" readings while the site was healthy.
            live_url = state.get("tunnel_url")
            if live_url and time.monotonic() >= next_public_check:
                next_public_check = time.monotonic() + PUBLIC_CHECK_SECONDS
                backend_ok = public_backend_ok()
                if backend_ok is None:
                    log("public status unreachable (local network); skipping tunnel check")
                elif backend_ok:
                    dead_local = 0
                else:
                    dead_local += 1
                    log(f"public backend down ({dead_local}/{TUNNEL_DEAD_LIMIT}): {live_url}")
                    if dead_local >= TUNNEL_DEAD_LIMIT:
                        restart_tunnel()
                        dead_local = 0
                        # Keep ``tunnel_url`` in the state on purpose: with the registered
                        # serveo key the hostname no longer rotates, so the reconnected
                        # tunnel serves the very URL Vercel already points at and no
                        # redeploy is needed.
                        state["dead_since"] = now()
                        write_state(state)
            else:
                dead_local = 0
            if time.monotonic() - last_slow >= INTERVAL_SECONDS:
                last_slow = time.monotonic()
                slow_pass()
        except Exception as exc:  # noqa: BLE001 - watchdog must never die
            log(f"unexpected error: {type(exc).__name__}: {exc}")
        time.sleep(FAST_SECONDS)


if __name__ == "__main__":
    sys.exit(main())
