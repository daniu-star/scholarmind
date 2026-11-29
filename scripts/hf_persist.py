"""Snapshot the ephemeral ``/data`` volume to a private HF dataset repo.

Hugging Face Spaces' free ``cpu-basic`` hardware has a non-persistent disk: every
rebuild or restart wipes it. This helper restores the last snapshot on boot and
re-uploads a tarball whenever the data directory changes, so a demo project does
not vanish between restarts.

Environment (all optional except the token/repo pair):

* ``HF_TOKEN`` — write token for the dataset repo.
* ``HF_DATA_REPO`` — e.g. ``<user>/scholarmind-data`` (created on first upload).
* ``DATA_DIR`` — directory to snapshot (default ``/data``).
* ``PERSIST_INTERVAL`` — seconds between change checks (default 300).
"""

from __future__ import annotations

import io
import os
import tarfile
import time
from pathlib import Path

DATA_DIR = Path(os.environ.get("DATA_DIR", "/data"))
INTERVAL = int(os.environ.get("PERSIST_INTERVAL", "300"))
REPO_ID = os.environ.get("HF_DATA_REPO", "").strip()
TOKEN = os.environ.get("HF_TOKEN", "").strip()
ARCHIVE = "data.tar.gz"


def log(message: str) -> None:
    print(f"[persist] {message}", flush=True)


def _api():
    from huggingface_hub import HfApi

    return HfApi(token=TOKEN)


def restore() -> None:
    from huggingface_hub import hf_hub_download

    target = Path("/tmp/restore") / ARCHIVE
    try:
        path = hf_hub_download(
            repo_id=REPO_ID,
            filename=ARCHIVE,
            repo_type="dataset",
            token=TOKEN,
            local_dir="/tmp/restore",
        )
    except Exception as exc:  # noqa: BLE001 - first boot legitimately has no snapshot
        log(f"no snapshot to restore ({type(exc).__name__}); starting empty")
        return
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with tarfile.open(path, "r:gz") as tar:
        tar.extractall(DATA_DIR)  # noqa: S202 - archive we produced ourselves
    target.unlink(missing_ok=True)
    log(f"restored snapshot from {REPO_ID}")


def _fingerprint() -> tuple[int, int]:
    total = 0
    newest = 0
    for path in DATA_DIR.rglob("*"):
        if path.is_file():
            stat = path.stat()
            total += stat.st_size
            newest = max(newest, int(stat.st_mtime))
    return total, newest


def snapshot() -> None:
    if not DATA_DIR.exists():
        return
    buffer = io.BytesIO()
    with tarfile.open(fileobj=buffer, mode="w:gz") as tar:
        tar.add(DATA_DIR, arcname=".")
    buffer.seek(0)
    api = _api()
    api.create_repo(repo_id=REPO_ID, repo_type="dataset", private=True, exist_ok=True)
    api.upload_file(
        path_or_fileobj=buffer,
        path_in_repo=ARCHIVE,
        repo_id=REPO_ID,
        repo_type="dataset",
    )
    log(f"snapshot uploaded ({buffer.tell()} bytes)")


def main() -> None:
    if not (TOKEN and REPO_ID):
        log("HF_TOKEN/HF_DATA_REPO not set; persistence disabled")
        return
    restore()
    last = _fingerprint()
    while True:
        time.sleep(INTERVAL)
        current = _fingerprint()
        if current == last:
            continue
        try:
            snapshot()
            last = current
        except Exception as exc:  # noqa: BLE001 - keep the API process alive
            log(f"snapshot failed: {type(exc).__name__}: {exc}")


if __name__ == "__main__":
    main()
