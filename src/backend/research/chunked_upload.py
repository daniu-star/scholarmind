"""分片上传：绕开反向代理对单次请求体的体积限制。

前端把文件切成 ``CHUNK_SIZE`` 大小的片段逐个 PUT，最后 complete 时在服务端拼装，
再走与普通上传完全相同的入库/解析链路，因此体积上限、类型校验、幂等复用语义都一致。
"""

from __future__ import annotations

import hashlib
import json
import shutil
import time
import uuid
from pathlib import Path
from typing import Any, Dict, List, Optional

from ..config import settings
from . import document_service
from .contracts import MAX_FILE_BYTES
from .errors import ResearchAPIError, invalid, not_found, payload_too_large
from .ownership import require_project

CHUNK_SIZE = 1024 * 1024
# 隧道（ngrok/localhost.run）在请求过密时会丢弃会话，单请求越小请求数越多、越容易失败；
# 实测 256 KiB 一片既不会触发代理的体积/超时限制，又能把 3 MB 文件压到 12 个请求。
DEFAULT_CHUNK_SIZE = 256 * 1024
MAX_CHUNKS = 512
SESSION_TTL_SECONDS = 6 * 60 * 60


def _root() -> Path:
    root = Path(settings.UPLOAD_DIR) / "_chunks"
    root.mkdir(parents=True, exist_ok=True)
    return root


def _missing_session() -> ResearchAPIError:
    """会话不存在/已过期/不属当前用户：统一 404，不泄露存在性。"""
    return ResearchAPIError(
        "UPLOAD_NOT_FOUND", 404, "上传会话不存在或已过期。", retryable=False
    )


def _session_dir(upload_id: str) -> Path:
    if not upload_id or "/" in upload_id or "\\" in upload_id or ".." in upload_id:
        raise _missing_session()
    return _root() / upload_id


def _read_meta(session: Path) -> Dict[str, Any]:
    meta_path = session / "meta.json"
    try:
        return json.loads(meta_path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        raise _missing_session()


async def create_upload(db, actor, project_id: str) -> Dict[str, Any]:
    """登记一个分片上传会话；只校验项目归属，不落业务表。"""

    await require_project(db, actor, project_id)
    upload_id = f"upl_{uuid.uuid4().hex}"
    session = _session_dir(upload_id)
    session.mkdir(parents=True, exist_ok=True)
    meta = {
        "upload_id": upload_id,
        "owner_id": actor.user_id,
        "project_id": project_id,
        "chunk_size": DEFAULT_CHUNK_SIZE,
        "max_chunk_size": CHUNK_SIZE,
        "max_bytes": MAX_FILE_BYTES,
        "created_at": time.time(),
        "chunks": [],
    }
    (session / "meta.json").write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
    return {
        "upload_id": upload_id,
        "chunk_size": DEFAULT_CHUNK_SIZE,
        "max_chunk_size": CHUNK_SIZE,
        "max_bytes": MAX_FILE_BYTES,
        "max_chunks": MAX_CHUNKS,
        "expires_in": SESSION_TTL_SECONDS,
    }


def _load(db_owner: int, upload_id: str) -> tuple[Path, Dict[str, Any]]:
    session = _session_dir(upload_id)
    meta = _read_meta(session)
    if meta.get("owner_id") != db_owner:
        raise not_found("上传会话")
    if time.time() - float(meta.get("created_at") or 0) > SESSION_TTL_SECONDS:
        shutil.rmtree(session, ignore_errors=True)
        raise invalid("UPLOAD_EXPIRED", "上传会话已过期，请重新开始上传。")
    return session, meta


async def write_chunk(db, actor, upload_id: str, index: int, data: bytes) -> Dict[str, Any]:
    session, meta = _load(actor.user_id, upload_id)
    if index < 0 or index >= MAX_CHUNKS:
        raise invalid("UPLOAD_BAD_CHUNK", "分片序号越界。", {"index": index})
    if not data:
        raise invalid("EMPTY_FILE", "分片内容为空。")
    if len(data) > CHUNK_SIZE:
        raise payload_too_large(
            f"单个分片不得超过 {CHUNK_SIZE // 1024} KiB。", {"size_bytes": len(data)}
        )
    part = session / f"part-{index:04d}"
    tmp = session / f"part-{index:04d}.tmp"
    tmp.write_bytes(data)
    tmp.replace(part)
    chunks: List[int] = [int(x) for x in meta.get("chunks") or []]
    if index not in chunks:
        chunks.append(index)
    meta["chunks"] = sorted(chunks)
    (session / "meta.json").write_text(json.dumps(meta, ensure_ascii=False), encoding="utf-8")
    total = sum((session / f"part-{i:04d}").stat().st_size for i in meta["chunks"])
    return {"received": index, "received_chunks": len(meta["chunks"]), "received_bytes": total}


async def complete_upload(
    db,
    actor,
    upload_id: str,
    *,
    filename: str,
    mime: Optional[str] = None,
    total_chunks: int,
    sha256: Optional[str] = None,
) -> Dict[str, Any]:
    session, meta = _load(actor.user_id, upload_id)
    if total_chunks <= 0 or total_chunks > MAX_CHUNKS:
        raise invalid("UPLOAD_BAD_CHUNK", "分片总数不合法。", {"total_chunks": total_chunks})
    missing = [i for i in range(total_chunks) if not (session / f"part-{i:04d}").exists()]
    if missing:
        raise invalid(
            "UPLOAD_INCOMPLETE",
            "还有分片未上传完成。",
            {"missing": missing[:20], "missing_count": len(missing)},
        )

    digest = hashlib.sha256()
    size = 0
    assembled = session / "assembled.bin"
    with assembled.open("wb") as out:
        for i in range(total_chunks):
            part = (session / f"part-{i:04d}").read_bytes()
            size += len(part)
            if size > MAX_FILE_BYTES:
                shutil.rmtree(session, ignore_errors=True)
                raise payload_too_large(
                    f"单个文件不得超过 {MAX_FILE_BYTES // (1024 * 1024)} MiB。",
                    {"max_bytes": MAX_FILE_BYTES, "size_bytes": size},
                )
            digest.update(part)
            out.write(part)

    actual = digest.hexdigest()
    if sha256 and sha256.lower() != actual:
        shutil.rmtree(session, ignore_errors=True)
        raise invalid(
            "UPLOAD_CHECKSUM_MISMATCH",
            "分片拼装后的校验值与客户端不一致，请重试。",
            {"expected": sha256.lower(), "actual": actual},
        )

    data = assembled.read_bytes()
    try:
        result = await document_service.upload_document(
            db,
            actor,
            str(meta["project_id"]),
            filename=filename or "untitled",
            mime=mime or "application/octet-stream",
            data=data,
        )
    finally:
        shutil.rmtree(session, ignore_errors=True)
    result = dict(result)
    result["upload"] = {"upload_id": upload_id, "size_bytes": size, "sha256": actual, "chunks": total_chunks}
    return result


async def abort_upload(db, actor, upload_id: str) -> Dict[str, Any]:
    session, _meta = _load(actor.user_id, upload_id)
    shutil.rmtree(session, ignore_errors=True)
    return {"upload_id": upload_id, "aborted": True}
