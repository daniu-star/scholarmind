"""模型调用失败的分类与「可解释」文案（P0-12 前半段）。

设计目标：用户看到的不该是一句笼统的「模型不可用」。同样是 503，可能意味着
四种完全不同的处境，需要四种不同的下一步动作：

============  ==========================================  ==========================
分类          典型原因                                    用户该做什么
============  ==========================================  ==========================
``quota``     429 / 余额不足 / 配额耗尽                     等一会，或看配额与计费
``timeout``   连接超时、读超时、断流                         直接重试
``circuit``   熔断器打开（连续失败后主动拒绝）               等 ``retry_after`` 秒
``auth``      401/403、密钥无效                              管理员修配置，用户无法自救
``network``   DNS/连接拒绝/代理不可达                        检查网络或稍后重试
``unknown``   其它                                          带错误编号反馈
============  ==========================================  ==========================

刻意不做的事：
- 不在文案里出现供应商名、``API``、堆栈、域名（``PRD §8.4`` 与 ``AT-056`` 的要求）；
- 不猜原因：分类依据必须是可观测信号（异常类型名 + 少量稳定文案 token），
  拿不准就落 ``unknown``，宁可少说也不编；
- 不把 ``quota`` 说成 ``timeout``——两者的用户动作相反（等一等 vs 立刻重试）。
"""
from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, Optional

#: 模型不可用的对外错误码（沿用既有 ``MODEL_UNAVAILABLE``，前端已按码映射文案）。
MODEL_UNAVAILABLE_CODE = "MODEL_UNAVAILABLE"

#: 分类 → （中文短标签，给用户的一句话建议）。
_REASONS: Dict[str, tuple[str, str]] = {
    "quota": ("调用配额已用尽", "稍后再试，或查看配额与计费说明。"),
    "timeout": ("响应超时", "网络或服务繁忙，直接重试即可。"),
    "circuit": ("连续失败后已暂停调用", "冷却结束后会自动恢复，无需操作。"),
    "auth": ("凭证无效或已过期", "需要管理员更新模型凭证，重试无效。"),
    "network": ("无法连接到模型服务", "检查网络或稍后重试。"),
    "empty": ("模型返回了空内容", "直接重试；连续出现请带错误编号反馈。"),
    "unknown": ("调用失败", "稍后重试；反复出现请带错误编号反馈。"),
}

#: 判定用的稳定 token（异常类型名优先，其次错误文案）。
_QUOTA_TOKENS = ("ratelimit", "rate_limit", "quota", "insufficient", "balance", "429")
_TIMEOUT_TOKENS = ("timeout", "timedout", "readtimeout", "apitimeouterror", "deadline")
_AUTH_TOKENS = ("authentication", "permission", "unauthorized", "401", "403", "apikey")
_NETWORK_TOKENS = ("connection", "network", "dns", "proxy", "unreachable", "refused")

#: 冷却时间的兜底值（拿不到熔断器快照时使用）。
_DEFAULT_RETRY_AFTER = 60


@dataclass(frozen=True)
class ModelFailure:
    """一次模型调用失败的分类结果（可直接进 ``details``）。"""

    kind: str
    label: str
    advice: str
    retryable: bool
    retry_after_seconds: Optional[int] = None

    def to_details(self) -> Dict[str, Any]:
        """进入 ``ResearchAPIError.details``：只放可公开的字段。"""
        details: Dict[str, Any] = {
            "reason": self.kind,
            "label": self.label,
            "advice": self.advice,
        }
        if self.retry_after_seconds is not None:
            details["retry_after_seconds"] = self.retry_after_seconds
        return details

    def to_message(self) -> str:
        """面向用户的整句文案（不含供应商名与异常文本）。"""
        base = f"模型暂时不可用：{self.label}。{self.advice}"
        if self.retry_after_seconds:
            return f"{base}（约 {self.retry_after_seconds} 秒后可自动恢复）"
        return base


def _tokens_of(exc: BaseException) -> str:
    name = type(exc).__name__.lower()
    text = str(exc).lower()[:400]
    return f"{name} {text}"


def _matches(haystack: str, needles: tuple[str, ...]) -> bool:
    return any(token in haystack for token in needles)


def classify(
    exc: Optional[BaseException] = None,
    *,
    retry_after_seconds: Optional[int] = None,
    circuit_open: bool = False,
) -> ModelFailure:
    """把一次失败归类；``exc`` 为空表示「未拿到具体异常」（如空输出）。

    ``circuit_open`` 优先：熔断打开时，用户现在最该知道的不是「刚才为什么失败」，
    而是「还要等多久、要不要动手」。所以它盖过异常本身的原因。
    """
    if circuit_open:
        return ModelFailure(
            "circuit",
            *_REASONS["circuit"],
            retryable=True,
            retry_after_seconds=retry_after_seconds,
        )
    if exc is None:
        return ModelFailure("empty", *_REASONS["empty"], retryable=True)
    tokens = _tokens_of(exc)
    if _matches(tokens, _QUOTA_TOKENS):
        return ModelFailure(
            "quota", *_REASONS["quota"], retryable=True, retry_after_seconds=retry_after_seconds
        )
    if _matches(tokens, _AUTH_TOKENS):
        # 凭证问题不是「重试能好」的，明确说清并标不可重试。
        return ModelFailure("auth", *_REASONS["auth"], retryable=False)
    if _matches(tokens, _TIMEOUT_TOKENS):
        return ModelFailure(
            "timeout", *_REASONS["timeout"], retryable=True, retry_after_seconds=retry_after_seconds
        )
    if _matches(tokens, _NETWORK_TOKENS):
        return ModelFailure(
            "network", *_REASONS["network"], retryable=True, retry_after_seconds=retry_after_seconds
        )
    return ModelFailure("unknown", *_REASONS["unknown"], retryable=True)


def failure_for_reason(reason: str) -> ModelFailure:
    """给「没有异常对象、只有一个原因字符串」的场合做分类。

    典型调用者是 ``UnavailableClient``：它在无凭证、模型未配置、替身被禁用
    等情况下直接拒绝服务，手里没有底层异常，只有一句内部说明。
    """
    lowered = (reason or "").lower()
    if any(t in lowered for t in ("凭证", "密钥", "未配置", "credential", "api_key", "unauthorized")):
        return ModelFailure("auth", *_REASONS["auth"], retryable=False)
    if any(t in lowered for t in ("未配置", "unconfigured")):
        return ModelFailure("auth", *_REASONS["auth"], retryable=False)
    if any(t in lowered for t in ("stub", "替身")):
        return ModelFailure("unknown", *_REASONS["unknown"], retryable=True)
    return ModelFailure("unknown", *_REASONS["unknown"], retryable=True)


def breaker_snapshot(name: str = "deepseek") -> Optional[Dict[str, Any]]:
    """读取熔断器快照；任何异常都返回 ``None``（健康检查不能因它挂掉）。"""
    try:
        from ..utils.circuit_breaker import CircuitBreaker

        # 延迟导入单例，避免模块导入期建立全局状态依赖。
        from ..utils import circuit_breaker as _module

        breaker = getattr(_module, f"{name}_circuit_breaker", None)
        if isinstance(breaker, CircuitBreaker):
            return breaker.snapshot()
    except Exception:  # pragma: no cover - 防御性
        return None
    return None


def retry_after_from_breaker(name: str = "deepseek") -> Optional[int]:
    snap = breaker_snapshot(name)
    if not snap or snap.get("state") != "open":
        return None
    remaining = snap.get("retry_after_seconds")
    return int(remaining) if isinstance(remaining, int) else _DEFAULT_RETRY_AFTER


__all__ = [
    "MODEL_UNAVAILABLE_CODE",
    "ModelFailure",
    "breaker_snapshot",
    "failure_for_reason",
    "classify",
    "retry_after_from_breaker",
]
