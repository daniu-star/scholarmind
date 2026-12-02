"""分片上传（chunked upload）契约测试。

覆盖：建会话 → 写分片 → 完成拼装 → 解析入库；缺片/校验和/越权/中止四条失败路径。
"""

from __future__ import annotations

import hashlib

import pytest
from httpx import AsyncClient

from ...research import chunked_upload
from .conftest import create_project

MARKDOWN = b"# \xe5\x88\x86\xe7\x89\x87\xe4\xb8\x8a\xe4\xbc\xa0\n\n" + b"content " * 64


def _split(data: bytes, size: int = 32) -> list[bytes]:
    return [data[i : i + size] for i in range(0, len(data), size)]


@pytest.mark.asyncio
async def test_chunked_upload_roundtrip(client_a: AsyncClient) -> None:
    project_id = await create_project(client_a, "分片上传")

    created = await client_a.post(
        f"/api/v1/research/projects/{project_id}/uploads",
    )
    assert created.status_code == 201, created.text
    session = created.json()
    upload_id = session["upload_id"]
    assert session["chunk_size"] == chunked_upload.DEFAULT_CHUNK_SIZE
    assert session["max_chunks"] == chunked_upload.MAX_CHUNKS

    parts = _split(MARKDOWN)
    for index, part in enumerate(parts):
        response = await client_a.put(
            f"/api/v1/research/uploads/{upload_id}/chunks/{index}",
            headers={"Content-Type": "application/octet-stream"},
            content=part,
        )
        assert response.status_code == 200, response.text

    digest = hashlib.sha256(MARKDOWN).hexdigest()
    completed = await client_a.post(
        f"/api/v1/research/uploads/{upload_id}/complete",
        json={
            "filename": "chunked.md",
            "mime": "text/markdown",
            "total_chunks": len(parts),
            "sha256": digest,
        },
    )
    assert completed.status_code == 201, completed.text
    body = completed.json()
    assert body["upload"]["chunks"] == len(parts)
    assert body["upload"]["size_bytes"] == len(MARKDOWN)
    assert body["document"]["filename"] == "chunked.md"

    # 会话完成后分片被清理：重复完成不能重新拼装（422 缺片，不是成功）。
    again = await client_a.post(
        f"/api/v1/research/uploads/{upload_id}/complete",
        json={"filename": "chunked.md", "total_chunks": len(parts)},
    )
    assert again.status_code == 404
    assert again.json()["error"]["code"] == "UPLOAD_NOT_FOUND"


@pytest.mark.asyncio
async def test_chunked_upload_missing_chunk(client_a: AsyncClient) -> None:
    project_id = await create_project(client_a, "缺片")
    session = (
        await client_a.post(
            f"/api/v1/research/projects/{project_id}/uploads",
        )
    ).json()
    upload_id = session["upload_id"]
    await client_a.put(
        f"/api/v1/research/uploads/{upload_id}/chunks/0",
        headers={"Content-Type": "application/octet-stream"},
        content=b"hello",
    )

    response = await client_a.post(
        f"/api/v1/research/uploads/{upload_id}/complete",
        json={"filename": "missing.md", "total_chunks": 3},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "UPLOAD_INCOMPLETE"
    assert response.json()["error"]["details"]["missing"] == [1, 2]


@pytest.mark.asyncio
async def test_chunked_upload_checksum_mismatch(client_a: AsyncClient) -> None:
    project_id = await create_project(client_a, "校验和")
    session = (
        await client_a.post(
            f"/api/v1/research/projects/{project_id}/uploads",
        )
    ).json()
    upload_id = session["upload_id"]
    await client_a.put(
        f"/api/v1/research/uploads/{upload_id}/chunks/0",
        headers={"Content-Type": "application/octet-stream"},
        content=b"abc",
    )

    response = await client_a.post(
        f"/api/v1/research/uploads/{upload_id}/complete",
        json={"filename": "bad.md", "total_chunks": 1, "sha256": "0" * 64},
    )
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "UPLOAD_CHECKSUM_MISMATCH"


@pytest.mark.asyncio
async def test_chunked_upload_is_owner_scoped(
    client_a: AsyncClient, client_b: AsyncClient
) -> None:
    project_id = await create_project(client_a, "越权")
    session = (
        await client_a.post(
            f"/api/v1/research/projects/{project_id}/uploads",
        )
    ).json()
    upload_id = session["upload_id"]

    other = await client_b.put(
        f"/api/v1/research/uploads/{upload_id}/chunks/0",
        headers={"Content-Type": "application/octet-stream"},
        content=b"nope",
    )
    assert other.status_code == 404
    assert other.json()["error"]["code"] == "NOT_FOUND"


@pytest.mark.asyncio
async def test_chunked_upload_abort(client_a: AsyncClient) -> None:
    project_id = await create_project(client_a, "中止")
    session = (
        await client_a.post(
            f"/api/v1/research/projects/{project_id}/uploads",
        )
    ).json()
    upload_id = session["upload_id"]

    aborted = await client_a.delete(
        f"/api/v1/research/uploads/{upload_id}",
    )
    assert aborted.status_code == 200, aborted.text
    body = aborted.json()
    assert body["aborted"] is True
    assert body["upload_id"] == upload_id

    gone = await client_a.put(
        f"/api/v1/research/uploads/{upload_id}/chunks/0",
        headers={"Content-Type": "application/octet-stream"},
        content=b"x",
    )
    assert gone.status_code == 404
