/**
 * P2-14：后端三套错误信封归一。
 *
 * 现状：同一个前端 api.js 要消费三类失败响应
 *   1) research 域：{ error: { code, message, details, request_id } }
 *   2) 业务包装：{ success: false, message }（部分端点还会带 code / error_code）
 *   3) FastAPI 默认：{ detail: "..." }，422 校验失败时 detail 是校验项数组
 *        [ { loc: ["body", "query"], msg: "field required", type: "missing" }, ... ]
 *
 * 归一出统一的 { code, message, details, requestId }，让 ApiError 只在一种形状上取字段，
 * 避免“同是 422，一个页面显示‘请求失败 (422)’、另一个显示原始校验 dump”。
 *
 * 纯函数、零 DOM 依赖：可以在 Node 里直接 import 做单测（tmp/fe/envelope-check.mjs）。
 */

const STATUS_CODES = {
  400: 'BAD_REQUEST',
  401: 'UNAUTHORIZED',
  403: 'FORBIDDEN',
  404: 'NOT_FOUND',
  405: 'METHOD_NOT_ALLOWED',
  409: 'CONFLICT',
  410: 'GONE',
  413: 'PAYLOAD_TOO_LARGE',
  415: 'UNSUPPORTED_MEDIA_TYPE',
  422: 'VALIDATION_ERROR',
  429: 'RATE_LIMITED',
  502: 'BAD_GATEWAY',
  503: 'SERVICE_UNAVAILABLE',
  504: 'GATEWAY_TIMEOUT',
};

// 空响应体（网关 502/504 的 HTML 错误页、后端 500 崩溃不留 body）时的兜底文案：
// 宁可说“服务端异常，请稍后重试”，也不要让页面只剩一句“请求失败 (500)”。
const CODE_MESSAGES = {
  SERVER_ERROR: '服务端异常，请稍后重试',
  BAD_REQUEST: '请求参数有误',
  NOT_FOUND: '请求的资源不存在',
  METHOD_NOT_ALLOWED: '请求方式不被支持',
  UNSUPPORTED_MEDIA_TYPE: '上传的文件格式不受支持',
  PAYLOAD_TOO_LARGE: '上传内容过大',
  RATE_LIMITED: '请求过于频繁，请稍后重试',
  BAD_GATEWAY: '网关异常，请稍后重试',
  SERVICE_UNAVAILABLE: '服务暂时不可用，请稍后重试',
  GATEWAY_TIMEOUT: '服务响应超时，请稍后重试',
};

const statusCode = (status) => {
  const s = Number(status);
  if (s >= 500) return 'SERVER_ERROR';
  return STATUS_CODES[s] || 'REQUEST_FAILED';
};

const LOC_PREFIXES = new Set(['body', 'query', 'path', 'header', 'cookie']);

// 422 的 loc 形如 ["body", "topic"]；去掉位置前缀，只留用户能对应的字段名。
const fieldOfLoc = (loc) => {
  if (!Array.isArray(loc)) return '';
  return loc.filter((part) => typeof part === 'string' && !LOC_PREFIXES.has(part)).join('.');
};

const messageFromValidationArray = (items) => {
  if (!Array.isArray(items) || items.length === 0) return null;
  const first = items[0];
  if (!first || typeof first !== 'object') return null;
  const reason = typeof first.msg === 'string' && first.msg
    ? first.msg
    : (typeof first.message === 'string' ? first.message : null);
  if (!reason) return null;
  const field = fieldOfLoc(first.loc);
  // 「字段 X：原因」——既指出哪里错，也不把整段校验 dump 甩给用户。
  return field ? `字段 ${field}：${reason}` : reason;
};

const validationDetails = (items) => ({
  fields: items.map((item) => ({
    field: (item && typeof item === 'object' ? fieldOfLoc(item.loc) : '') || null,
    message: (item && typeof item === 'object'
      ? (item.msg || item.message || null)
      : null),
    type: (item && typeof item === 'object' ? item.type || null : null),
  })),
});

/**
 * @param {number} status HTTP 状态码（无响应时的网络错误不走这里）
 * @param {any} payload 已 JSON.parse 的失败响应体；解析失败时传 null
 * @returns {{code: string, message: string|null, details: any|null, requestId: string|null}}
 */
export function normalizeErrorEnvelope(status, payload) {
  const out = { code: null, message: null, details: null, requestId: null };
  const body = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : null;

  if (body) {
    // ── 形状 1：research 域信封 { error: {...} }
    const nested = body.error;
    if (nested && typeof nested === 'object' && !Array.isArray(nested)) {
      if (typeof nested.code === 'string' && nested.code) out.code = nested.code;
      if (typeof nested.message === 'string' && nested.message) out.message = nested.message;
      if (nested.details !== undefined) out.details = nested.details;
      if (nested.request_id) out.requestId = nested.request_id;
      else if (nested.requestId) out.requestId = nested.requestId;
    } else if (typeof nested === 'string' && nested) {
      // 少数端点把 error 直接写成字符串
      out.message = nested;
    }

    // ── 形状 2：业务包装 { success: false, message }
    if (!out.message) {
      const candidate = body.message ?? body.msg ?? body.error_message ?? body.errorMessage;
      if (typeof candidate === 'string' && candidate) out.message = candidate;
    }
    if (!out.code) {
      const candidate = body.code ?? body.error_code ?? body.errorCode;
      if (typeof candidate === 'string' && candidate) out.code = candidate;
    }

    // ── 形状 3：FastAPI { detail }
    if (!out.message && body.detail !== undefined) {
      const detail = body.detail;
      if (typeof detail === 'string' && detail) {
        out.message = detail;
      } else if (Array.isArray(detail)) {
        out.message = messageFromValidationArray(detail);
        if (out.details === null) out.details = validationDetails(detail);
      } else if (detail && typeof detail === 'object') {
        if (typeof detail.message === 'string' && detail.message) out.message = detail.message;
        else if (typeof detail.msg === 'string' && detail.msg) out.message = detail.msg;
        if (!out.code && typeof detail.code === 'string' && detail.code) out.code = detail.code;
        if (out.details === null && detail.details !== undefined) out.details = detail.details;
      }
    }

    if (!out.requestId) {
      out.requestId = body.request_id || body.requestId || null;
    }
  }

  if (!out.code) {
    out.code = Array.isArray(body?.detail) ? 'VALIDATION_ERROR' : statusCode(status);
  }
  if (!out.message) out.message = CODE_MESSAGES[out.code] || `请求失败（${status}）`;
  return out;
}

export default normalizeErrorEnvelope;
