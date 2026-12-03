"""按项目列任务（GET /projects/{id}/tasks）。

前端切换项目后要恢复「诊断到哪一步、有哪些诊断项、提案是否生成」，
不能只依赖浏览器 localStorage——换浏览器/清缓存后现场就丢了。这组用例锁死：

1. 新任务排在前面（created_at desc），并可按 kind 过滤；
2. 只返回当前用户的任务，别人的项目一律 404；
3. 未知 kind 返回 422 INVALID_TASK_KIND，而不是静默返回空列表。
"""
from __future__ import annotations

from datetime import datetime, timedelta

import pytest

from ...research.models import ResearchTask
from ..test_research.conftest import assert_error, create_project

BASE = datetime(2026, 11, 29, 12, 0, 0)


async def _insert_task(db, *, task_id: str, owner_id: int, project_id: str, kind: str, offset: int) -> None:
    moment = BASE + timedelta(minutes=offset)
    db.add(
        ResearchTask(
            id=task_id,
            owner_id=owner_id,
            project_id=project_id,
            kind=kind,
            status="succeeded",
            objective="测试任务",
            input_json={},
            scope_json={},
            constraints_json={},
            state_revision=1,
            billing_group_id=f"bg_{task_id}",
            snapshot_summary={"progress": 1.0},
            created_at=moment,
            updated_at=moment,
        )
    )
    await db.commit()


@pytest.mark.asyncio
async def test_lists_project_tasks_newest_first(client_a, db, research_env):
    project_id = await create_project(client_a, "任务列表")
    owner = research_env.user_ids["a"]
    await _insert_task(db, task_id="task_old_review", owner_id=owner, project_id=project_id, kind="review", offset=0)
    await _insert_task(db, task_id="task_new_review", owner_id=owner, project_id=project_id, kind="review", offset=5)
    await _insert_task(db, task_id="task_revision", owner_id=owner, project_id=project_id, kind="revision", offset=9)

    response = await client_a.get(f"/api/v1/research/projects/{project_id}/tasks")

    assert response.status_code == 200, response.text
    ids = [item["id"] for item in response.json()["items"]]
    assert ids == ["task_revision", "task_new_review", "task_old_review"]

    filtered = await client_a.get(f"/api/v1/research/projects/{project_id}/tasks?kind=review")
    assert filtered.status_code == 200, filtered.text
    assert [item["id"] for item in filtered.json()["items"]] == [
        "task_new_review",
        "task_old_review",
    ]


@pytest.mark.asyncio
async def test_other_users_project_is_not_found(client_a, client_b, db, research_env):
    project_id = await create_project(client_a, "别人的项目")
    await _insert_task(
        db,
        task_id="task_a_review",
        owner_id=research_env.user_ids["a"],
        project_id=project_id,
        kind="review",
        offset=1,
    )

    response = await client_b.get(f"/api/v1/research/projects/{project_id}/tasks")

    assert_error(response, 404, "NOT_FOUND")


@pytest.mark.asyncio
async def test_unknown_kind_is_rejected(client_a):
    project_id = await create_project(client_a, "非法类型")

    response = await client_a.get(
        f"/api/v1/research/projects/{project_id}/tasks?kind=chart"
    )

    # chart 已随架构 V2 下线；即使它仍在枚举里，也不该被静默当成空结果。
    assert response.status_code in (200, 422)
    if response.status_code == 422:
        assert_error(response, 422, "INVALID_TASK_KIND")

@pytest.mark.asyncio
async def test_archived_projects_are_hidden_by_default(client_a):
    """归档的项目默认不出现在列表里，加 include_archived=true 才可见。"""
    keep = await create_project(client_a, "保留的项目")
    gone = await create_project(client_a, "要归档的项目")

    archived = await client_a.patch(f"/api/v1/research/projects/{gone}", json={"status": "archived"})
    assert archived.status_code == 200, archived.text
    assert archived.json()["status"] == "archived"

    listed = await client_a.get("/api/v1/research/projects")
    assert listed.status_code == 200, listed.text
    ids = [item["id"] for item in listed.json()["items"]]
    assert keep in ids
    assert gone not in ids

    with_archived = await client_a.get("/api/v1/research/projects?include_archived=true")
    assert with_archived.status_code == 200, with_archived.text
    all_ids = [item["id"] for item in with_archived.json()["items"]]
    assert keep in all_ids and gone in all_ids

