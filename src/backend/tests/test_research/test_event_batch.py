"""事件游标接口（GET /tasks/{id}/event-batch）。

SSE 经过 Vercel 函数会被缓冲到响应结束，长连接在隧道下频繁 502；
前端改用短轮询。这组用例锁死游标语义：

1. 只返回 after_sequence 之后的事件，并给出 next_sequence；
2. limit 生效时 has_more 为真；
3. 任务未结束 terminal 为假，结束后为真；
4. 别人的任务一律 404（不泄露存在性）。
"""
from __future__ import annotations

from datetime import datetime, timedelta

import pytest

from ...research.models import ResearchTask, TaskEvent
from ..test_research.conftest import assert_error, create_project

BASE = datetime(2026, 12, 3, 9, 0, 0)


async def _insert_task(db, *, task_id: str, owner_id: int, project_id: str, status: str = "running") -> None:
    db.add(
        ResearchTask(
            id=task_id,
            owner_id=owner_id,
            project_id=project_id,
            kind="review",
            status=status,
            objective="事件接口测试",
            input_json={},
            scope_json={},
            constraints_json={},
            state_revision=1,
            billing_group_id=f"bg_{task_id}",
            snapshot_summary={"progress": 0.5},
            created_at=BASE,
            updated_at=BASE,
        )
    )
    await db.commit()


async def _insert_events(db, *, task_id: str, types: list[str]) -> None:
    for index, event_type in enumerate(types, start=1):
        db.add(
            TaskEvent(
                task_id=task_id,
                sequence=index,
                attempt_no=1,
                type=event_type,
                payload_json={"phase": "test", "index": index},
                created_at=BASE + timedelta(seconds=index),
            )
        )
    await db.commit()


@pytest.mark.asyncio
async def test_returns_only_events_after_cursor(client_a, db, research_env):
    project_id = await create_project(client_a, "事件游标")
    owner = research_env.user_ids["a"]
    await _insert_task(db, task_id="task_evt_cursor", owner_id=owner, project_id=project_id)
    await _insert_events(
        db,
        task_id="task_evt_cursor",
        types=["task.accepted", "task.started", "task.progress", "task.progress"],
    )

    response = await client_a.get("/api/v1/research/tasks/task_evt_cursor/event-batch?after_sequence=1")
    assert response.status_code == 200, response.text
    body = response.json()
    assert [item["sequence"] for item in body["items"]] == [2, 3, 4]
    assert body["items"][0]["type"] == "task.started"
    assert body["items"][0]["payload"] == {"phase": "test", "index": 2}
    assert body["next_sequence"] == 4
    assert body["terminal"] is False
    assert body["status"] == "running"

    empty = await client_a.get("/api/v1/research/tasks/task_evt_cursor/event-batch?after_sequence=4")
    assert empty.status_code == 200
    assert empty.json()["items"] == []
    assert empty.json()["next_sequence"] == 4


@pytest.mark.asyncio
async def test_limit_sets_has_more(client_a, db, research_env):
    project_id = await create_project(client_a, "事件分页")
    owner = research_env.user_ids["a"]
    await _insert_task(db, task_id="task_evt_limit", owner_id=owner, project_id=project_id)
    await _insert_events(db, task_id="task_evt_limit", types=["task.accepted", "task.started", "task.progress"])

    response = await client_a.get("/api/v1/research/tasks/task_evt_limit/event-batch?limit=2")
    assert response.status_code == 200, response.text
    body = response.json()
    assert len(body["items"]) == 2
    assert body["has_more"] is True
    assert body["next_sequence"] == 2

    tail = await client_a.get("/api/v1/research/tasks/task_evt_limit/event-batch?after_sequence=2&limit=2")
    assert tail.status_code == 200
    assert [item["sequence"] for item in tail.json()["items"]] == [3]
    assert tail.json()["has_more"] is False


@pytest.mark.asyncio
async def test_terminal_flag_follows_task_status(client_a, db, research_env):
    project_id = await create_project(client_a, "事件终态")
    owner = research_env.user_ids["a"]
    await _insert_task(
        db,
        task_id="task_evt_done",
        owner_id=owner,
        project_id=project_id,
        status="succeeded",
    )
    await _insert_events(db, task_id="task_evt_done", types=["task.accepted", "task.completed"])

    response = await client_a.get("/api/v1/research/tasks/task_evt_done/event-batch")
    assert response.status_code == 200, response.text
    body = response.json()
    assert body["terminal"] is True
    assert body["status"] == "succeeded"
    assert [item["type"] for item in body["items"]] == ["task.accepted", "task.completed"]


@pytest.mark.asyncio
async def test_other_users_task_is_not_found(client_a, client_b, db, research_env):
    project_id = await create_project(client_a, "事件越权")
    owner = research_env.user_ids["a"]
    await _insert_task(db, task_id="task_evt_private", owner_id=owner, project_id=project_id)
    await _insert_events(db, task_id="task_evt_private", types=["task.accepted"])

    response = await client_b.get("/api/v1/research/tasks/task_evt_private/event-batch")
    assert_error(response, 404, "NOT_FOUND")
