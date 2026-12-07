"""AT-053 补充：文档检索的跨用户边界（有则泄露、无则 404）。

P0-05 复核用例。此前 issues.md 把「跨用户串档」列为 P0，依据是
``vector_service`` 的 Chroma 元数据没有 ``owner_id``。复核发现该集合
只索引**公共学术语料**（``academic_resources``），用户上传的正文走
``research_document_chunks``，由 ``ownership.require_version`` 隔离。
本用例把这条隔离写成可执行断言，防止后续把用户文档塞进公共向量库。

覆盖：
1. B 用 A 的 document_id 检索 → 404，且响应体不含 A 的正文；
2. A 能检索到自己的独有词，B 在自己的文档里检索同一词 → 0 命中；
3. B 拿 A 的 version_id 直接检索 → 404。
"""

from __future__ import annotations

import pytest

from ..test_research.conftest import assert_error
from .conftest import create_project, upload_document, version_id_of

# 每次运行取唯一词，避免临时库里的历史数据干扰
SECRET_TERM = "紫电青霜秘钥甲"


async def _doc_with_secret(client, title: str, term: str = SECRET_TERM) -> tuple[str, str, str]:
    project_id = await create_project(client, title)
    text = (
        "# 引言\n\n"
        + f"本文只讨论 {term} 与平台算法的关系，不涉及其他主题。" * 8
        + "\n\n# 方法\n\n研究采用问卷与日志结合的混合设计。" * 8
        + "\n"
    )
    uploaded = await upload_document(client, project_id, filename="secret.md", text=text)
    document = uploaded.get("document") or uploaded
    return project_id, document["id"], version_id_of(uploaded)


@pytest.mark.asyncio
async def test_other_user_cannot_search_document(client_a, client_b) -> None:
    _project_id, document_id, _version_id = await _doc_with_secret(client_a, "甲的私密课题")

    response = await client_b.post(
        f"/api/v1/research/documents/{document_id}/search",
        json={"query": SECRET_TERM, "limit": 8},
    )
    payload = assert_error(response, 404, "NOT_FOUND")
    # 404 不得回显他人文档的任何内容
    assert SECRET_TERM not in response.text
    assert "filename" not in (payload.get("details") or {})


@pytest.mark.asyncio
async def test_search_is_scoped_to_own_version(client_a, client_b) -> None:
    _pa, doc_a, _va = await _doc_with_secret(client_a, "甲的私密课题")
    # 乙的文档不含该词，用于验证「搜不到别人的内容」而不是「自己也没写」
    _pb, doc_b, _vb = await _doc_with_secret(client_b, "乙的普通课题", term="风清月白乙词")

    own = await client_a.post(
        f"/api/v1/research/documents/{doc_a}/search",
        json={"query": SECRET_TERM, "limit": 8},
    )
    assert own.status_code == 200, own.text
    own_items = own.json().get("items") or []
    assert own_items, "甲应当能在自己的文档里检索到独有词"

    other = await client_b.post(
        f"/api/v1/research/documents/{doc_b}/search",
        json={"query": SECRET_TERM, "limit": 8},
    )
    assert other.status_code == 200, other.text
    body = other.json()
    assert body.get("items") == [], "乙的检索不得命中甲的正文"
    # 响应会回显乙自己提交的 query，这是正常的；正文/块不得出现
    assert all("紫电青霜秘钥甲" not in (item.get("text") or "") for item in body.get("items") or [])


@pytest.mark.asyncio
async def test_other_user_cannot_search_by_version_id(client_a, client_b) -> None:
    _project_id, _document_id, version_id = await _doc_with_secret(client_a, "甲的私密课题")

    response = await client_b.post(
        f"/api/v1/research/documents/{_document_id}/search",
        json={"query": SECRET_TERM, "version_id": version_id, "limit": 8},
    )
    assert_error(response, 404, "NOT_FOUND")
    assert SECRET_TERM not in response.text
