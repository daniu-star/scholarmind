"""partial 的可解释原因：说清为什么、差多少、怎么办（P1-05）。"""
from __future__ import annotations

import pytest

from src.backend.research.contracts import Coverage, ParseStatus
from src.backend.research.task_runner import _budget_check_label, _partial_reason


def _coverage(expected: int, analyzed: int) -> Coverage:
    return Coverage(
        parse_status=ParseStatus.COMPLETE,
        expected_eligible_blocks=expected,
        analyzed_eligible_blocks=analyzed,
        pages=12,
    )


def test_budget_reason_reports_coverage_numbers():
    reason = _partial_reason(
        _coverage(120, 72), exceeded=True, overruns=["tokens"], errors=[]
    )
    assert "120 个可分析段落" in reason
    assert "72 个" in reason
    assert "60%" in reason
    assert "上下文 token 预算" in reason
    assert "没有被当成通过" in reason
    # 必须给出可执行的下一步，而不是只说"失败了"。
    assert "拆开" in reason or "缩小" in reason


def test_budget_reason_without_coverage_still_names_overrun():
    reason = _partial_reason(None, exceeded=True, overruns=["model_calls"], errors=[])
    assert "模型调用次数" in reason
    assert "未覆盖部分没有被当成通过" in reason


def test_budget_reason_without_overruns_uses_generic_budget_label():
    reason = _partial_reason(None, exceeded=True, overruns=[], errors=[])
    assert "受理预算" in reason


def test_incomplete_reason_lists_what_failed():
    reason = _partial_reason(
        _coverage(10, 10),
        exceeded=False,
        overruns=[],
        errors=["缺少必需成果：diagnosis", "覆盖不足 100%"],
    )
    assert "最小交付校验" in reason
    assert "缺少必需成果：diagnosis" in reason
    assert "不会" in reason or "不会被当成通过" in reason


def test_incomplete_reason_trims_to_two_items():
    reason = _partial_reason(
        None, exceeded=False, overruns=[], errors=["a", "b", "c"]
    )
    assert "a；b" in reason
    assert "c" not in reason


def test_budget_label_maps_known_checks():
    assert _budget_check_label(["tokens", "cost_usd"]) == "上下文 token 预算、单次成本上限"
    assert _budget_check_label(["weird"]) == "weird"
    assert _budget_check_label([]) == "受理预算"


@pytest.mark.parametrize("expected,analyzed,pct", [(3, 1, 33), (8, 8, 100), (200, 1, 1)])
def test_ratio_percent_is_rounded(expected, analyzed, pct):
    reason = _partial_reason(
        _coverage(expected, analyzed), exceeded=True, overruns=["tokens"], errors=[]
    )
    assert f"（{pct}%）" in reason
