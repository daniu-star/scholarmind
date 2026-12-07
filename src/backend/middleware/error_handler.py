"""
ScholarMind 统一异常处理
注册异常处理器，返回统一 JSON 错误响应格式：
  {"success": false, "error": {"code": "...", "message": "...", "details": {...}}}
"""
from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, PlainTextResponse
from fastapi.exceptions import RequestValidationError
from starlette.exceptions import HTTPException

from ..core.exceptions import AppException
from ..core.logging_config import get_logger
from ..core.redaction import GENERIC_INTERNAL_MESSAGE, is_production
from ..models.error_codes import ErrorCode

logger = get_logger(__name__)


def error_response(
    code: ErrorCode,
    message: str,
    status_code: int,
    details: dict | None = None,
    request_id: str | None = None,
) -> dict:
    """构建统一错误响应"""
    resp: dict = {
        "success": False,
        "error": {
            "code": code.value,
            "message": message,
        },
    }
    if details:
        resp["error"]["details"] = details
    if request_id:
        resp["error"]["request_id"] = request_id
    return resp


def _cors_headers(request: Request) -> dict:
    """为错误响应生成 CORS 头。

    P0-07 修复（M6 补完）：原实现对任意 Origin 回显
    `Access-Control-Allow-Origin: <origin>` + `Allow-Credentials: true`，
    等于把错误响应也做成了「任何站点都能带 cookie 读取」的跨域端点。
    正常响应走 CORSMiddleware 的白名单，但错误响应由本模块直接构造 JSONResponse，
    绕过了中间件的判定，所以必须在这里复用同一份策略。
    """
    origin = request.headers.get("origin", "")
    if not origin:
        # 非浏览器请求（curl / 服务端调用）不需要 CORS 头，回到旧行为以免影响健康检查脚本
        return {"Access-Control-Allow-Origin": "*"}

    from ..config import settings as _settings
    try:
        allowed = list(_settings.get_cors_origins())
        allow_credentials = bool(_settings.get_cors_allow_credentials())
    except Exception:  # 配置读取失败时按最严格处理：不回显 Origin
        return {}

    if "*" in allowed:
        # 全放通仅可能出现在开发环境（生产由 validate_production 拦截），与中间件保持一致：
        # 通配符 + credentials 浏览器会直接拒绝，故此时不声明 credentials。
        return {"Access-Control-Allow-Origin": "*"}

    if origin in allowed:
        headers = {"Access-Control-Allow-Origin": origin, "Vary": "Origin"}
        if allow_credentials:
            headers["Access-Control-Allow-Credentials"] = "true"
        return headers

    # 不在白名单：不返回任何 CORS 头，浏览器端会阻止读取（错误信息仍写日志）
    return {}


def register_error_handlers(app: FastAPI) -> None:
    """注册统一异常处理器到 FastAPI 应用"""

    @app.exception_handler(AppException)
    async def app_exception_handler(request: Request, exc: AppException):
        """处理自定义应用异常（使用 to_response 格式）"""
        request_id = getattr(request.state, "request_id", None)
        logger.warning(
            f"AppException: [{exc.code.value}] {exc.message}",
            extra={"request_id": request_id},
        )
        body = exc.to_response()
        if request_id:
            body["error"]["request_id"] = request_id
        return JSONResponse(status_code=exc.status_code, content=body,
                           headers=_cors_headers(request))

    @app.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        request: Request, exc: RequestValidationError
    ):
        """处理 Pydantic 请求验证错误"""
        request_id = getattr(request.state, "request_id", None)
        errors = []
        for error in exc.errors():
            field = ".".join(str(loc) for loc in error["loc"])
            msg = error["msg"]
            errors.append(f"{field}: {msg}")

        return JSONResponse(
            status_code=422,
            content=error_response(
                code=ErrorCode.VALIDATION_ERROR,
                message="; ".join(errors),
                status_code=422,
                details={"fields": errors},
                request_id=request_id,
            ),
            headers=_cors_headers(request),
        )

    @app.exception_handler(HTTPException)
    async def http_exception_handler(request: Request, exc: HTTPException):
        """处理标准 HTTP 异常（转换为统一格式）"""
        request_id = getattr(request.state, "request_id", None)

        # 映射 HTTP 状态码到错误码
        code_map = {
            404: ErrorCode.NOT_FOUND,
            400: ErrorCode.VALIDATION_ERROR,
            401: ErrorCode.AUTHENTICATION_FAILED,
            403: ErrorCode.PERMISSION_DENIED,
            429: ErrorCode.RATE_LIMITED,
            402: ErrorCode.PAYMENT_REQUIRED,
        }
        code = code_map.get(exc.status_code, ErrorCode.INTERNAL_ERROR)
        message = str(exc.detail)
        details = None
        if isinstance(exc.detail, dict):
            requested_code = exc.detail.get("code")
            if requested_code in ErrorCode._value2member_map_:
                code = ErrorCode(requested_code)
            message = exc.detail.get("message", message)
            details = {
                key: value
                for key, value in exc.detail.items()
                if key not in {"code", "message"}
            } or None

        if exc.status_code >= 500 and is_production():
            # 生产环境：5xx 的 detail 可能含异常文本、文件路径或 SQL；只保留通用文案。
            message = GENERIC_INTERNAL_MESSAGE
            details = None

        return JSONResponse(
            status_code=exc.status_code,
            content=error_response(
                code=code,
                message=message,
                status_code=exc.status_code,
                details=details,
                request_id=request_id,
            ),
            headers=_cors_headers(request),
        )

    @app.exception_handler(Exception)
    async def general_exception_handler(request: Request, exc: Exception):
        """处理未捕获的通用异常（含 asyncio.CancelledError 降级）"""
        request_id = getattr(request.state, "request_id", None)
        # CancelledError 是 BaseException 子类，不会被此 handler 捕获
        # 但某些框架包装后可能变为 Exception，需做类型检查
        import asyncio as _asyncio
        if isinstance(exc, _asyncio.CancelledError):
            logger.debug(f"Request cancelled by client request_id={request_id}")
            # P1 Task 10：客户端断开时返回 499 而非触发 500（原 return 不返回 Response
            # 会导致 Starlette 抛 RuntimeError:Caught handled exception）
            return PlainTextResponse("client disconnected", status_code=499,
                                     headers=_cors_headers(request))
        logger.exception(
            f"Unhandled exception: {exc} request_id={request_id}"
        )
        is_dev = not is_production()
        # 生产环境连异常类型都不给：类型名本身会泄露实现栈（如 IntegrityError）。
        details = {
            "type": type(exc).__name__,
            "message": str(exc),
        } if is_dev else None
        return JSONResponse(
            status_code=500,
            content=error_response(
                code=ErrorCode.INTERNAL_ERROR,
                message=GENERIC_INTERNAL_MESSAGE if not is_dev else f"服务器内部错误: {exc}",
                status_code=500,
                details=details,
                request_id=request_id,
            ),
            headers=_cors_headers(request),
        )
