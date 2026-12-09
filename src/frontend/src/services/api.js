import { state } from '../app/store.js';
import { normalizeErrorEnvelope } from './errorEnvelope.js';
import { installGlobalErrorHandlers } from '../utils/globalErrors.js';

// 优先级：用户设置 > 环境变量（生产构建时注入）> 相对路径（开发走 Vite 代理）
// 免费隧道（ngrok 等）对浏览器请求会插入警告页，需显式声明跳过；对后端无副作用。
export const TUNNEL_HEADERS = { 'ngrok-skip-browser-warning': 'true' };

// 只用同源。历史版本允许把 apiBase 指到任意绝对地址，结果旧用户 localStorage 里
// 残留的废弃域名会让整站所有请求打到不存在的服务，表现为「后端未启动」。
const sanitizeApiBase = (value) => {
  const raw = String(value || '').trim();
  if (!raw) return '';
  try {
    const url = new URL(raw, window.location.origin);
    if (url.origin !== window.location.origin) return '';
    return url.pathname.replace(/\/+$/, '');
  } catch {
    return '';
  }
};

const getBaseUrl = () => {
  const configured = sanitizeApiBase(state.settings.apiBase);
  if (configured) return configured;
  // @ts-ignore — Vite 在构建时替换 import.meta.env.VITE_API_BASE
  if (typeof import.meta !== 'undefined' && import.meta.env?.VITE_API_BASE) {
    return import.meta.env.VITE_API_BASE;
  }
  return '';
};

// 服务端 5xx 的 message 已脱敏（不含异常文本），靠稳定的 code 找回可读文案。
const SERVER_CODE_MESSAGES = {
  MODEL_RESOLVE_FAILED: '模型暂时不可用，请稍后重试。',
  ENTITLEMENT_SERVICE_ERROR: '配额服务暂时不可用，请稍后重试。',
  RESEARCH_MODEL_UNAVAILABLE: '模型暂时不可用，请稍后重试。',
};

class ApiError extends Error {
  constructor(status, message, data = null) {
    const code = data?.error?.code || null;
    const requestId = data?.error?.request_id || null;
    // 服务端已把失败归类（配额耗尽 / 超时 / 熔断冷却 / 凭证失效），
    // 直接用它给的短标签与下一步建议——比前端按 code 猜更准。
    const details = data?.error?.details || null;
    const advised = details && details.advice
      ? `${details.label || message}。${details.advice}`
      : null;
    const mapped = status >= 500 ? (advised || SERVER_CODE_MESSAGES[code]) : null;
    const text = mapped || message;
    // 错误编号是用户反馈时唯一能定位服务端日志的线索。
    super(requestId && status >= 500 ? `${text}（错误编号：${requestId}）` : text);
    this.status = status;
    this.data = data;
    this.requestId = requestId;
    this.name = 'ApiError';
  }
}

class NetworkError extends Error {
  constructor(message = '网络连接中断，请稍后重试。') {
    super(message);
    this.name = 'NetworkError';
  }
}

// P0-3: 全局错误事件总线 — 页面可订阅以显示统一错误 UI
const errorListeners = [];
function onGlobalError(fn) { errorListeners.push(fn); return () => { const i = errorListeners.indexOf(fn); if (i >= 0) errorListeners.splice(i, 1); }; }
function emitGlobalError(error) { errorListeners.forEach(fn => { try { fn(error); } catch {} }); }

// P2-10：全局错误钩子只在这里装一次（main.js 不在本轮改动范围，api.js 是最早被引入的公共模块）。
// 重复 import 无害：installGlobalErrorHandlers() 自身幂等。
installGlobalErrorHandlers();

// window.error / unhandledrejection 由 utils/globalErrors.js 派发为 'app:error'，
// 在这里并入 emitGlobalError —— 全站只有一个错误汇聚点，onGlobalError 的既有订阅者
// 对脚本异常同样生效。本模块不反向 import utils 的其它逻辑，避免循环依赖。
if (typeof window !== 'undefined') {
  window.addEventListener('app:error', (event) => {
    const detail = event && event.detail;
    emitGlobalError(detail && detail.error ? detail.error : new Error('全局脚本错误'));
  });
}

// P2-14：归一后的 envelope 重新包成 ApiError 认识的老形状，
// 构造函数里 details.advice / code 映射 / request_id 拼接都不用改。
const toErrorPayload = (envelope) => ({
  error: {
    code: envelope.code,
    message: envelope.message,
    details: envelope.details,
    request_id: envelope.requestId,
  },
});

// ── Token 刷新状态机 ──
let _isRefreshing = false;
let _refreshPromise = null;

async function _tryRefreshToken() {
  const refreshToken = localStorage.getItem('sm_refresh_token');
  if (!refreshToken) return false;

  if (_isRefreshing) {
    // 已有刷新进行中，等待其结果
    try { await _refreshPromise; } catch { /* ignore */ }
    return !!localStorage.getItem('sm_token');
  }

  _isRefreshing = true;
  _refreshPromise = (async () => {
    try {
      const base = getBaseUrl();
      const res = await fetch(`${base}/api/v1/auth/refresh`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...TUNNEL_HEADERS },
        body: JSON.stringify({ refresh_token: refreshToken }),
      });
      if (!res.ok) throw new Error('refresh failed');
      const data = await res.json();
      // 刷新期间被登出（sm_refresh_token 已被删除或换了会话）→ 丢弃本次结果
      if (localStorage.getItem('sm_refresh_token') !== refreshToken) {
        _isRefreshing = false;
        _refreshPromise = null;
        return false;
      }
      localStorage.setItem('sm_token', data.access_token);
      localStorage.setItem('sm_refresh_token', data.refresh_token);
      if (data.user) localStorage.setItem('sm_user', JSON.stringify(data.user));
      // 同步到 store
      if (state.auth) {
        state.auth.token = data.access_token;
        state.auth.user = data.user || null;
        state.auth.isAuthenticated = true;
      }
      return true;
    } catch {
      localStorage.removeItem('sm_token');
      localStorage.removeItem('sm_refresh_token');
      localStorage.removeItem('sm_user');
      if (state.auth) {
        state.auth.token = null;
        state.auth.user = null;
        state.auth.isAuthenticated = false;
      }
      return false;
    } finally {
      _isRefreshing = false;
      _refreshPromise = null;
    }
  })();

  try { return await _refreshPromise; } catch { return false; }
}

const AUTH_EXPIRED_MESSAGE = '登录已过期，请重新登录';

function _clearAuthState() {
  localStorage.removeItem('sm_token');
  localStorage.removeItem('sm_refresh_token');
  localStorage.removeItem('sm_user');
}

// 401 统一入口：刷新一次 token 后重试一次。
// request() 与 download() 共用，避免「导出接口过期就直接失败」这种只修了一半的情况。
async function _fetchWithAuthRetry(url, init, path) {
  const first = await fetch(url, init);
  if (first.status !== 401 || path === '/api/v1/auth/refresh') return first;

  const refreshed = await _tryRefreshToken();
  if (!refreshed) return first;

  const token = localStorage.getItem('sm_token');
  const headers = { ...(init.headers || {}) };
  if (token) headers.Authorization = `Bearer ${token}`;
  return fetch(url, { ...init, headers });
}

async function request(method, path, body = null, options = {}) {
  const url = `${options.baseUrl ?? getBaseUrl()}${path}`;
  const headers = { ...TUNNEL_HEADERS, ...options.headers };
  const storedToken = localStorage.getItem('sm_token');
  if (storedToken && !headers.Authorization) {
    headers.Authorization = `Bearer ${storedToken}`;
  }

  if (!(body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  let res;
  try {
    res = await _fetchWithAuthRetry(url, {
      method,
      headers,
      body: body instanceof FormData ? body : (body ? JSON.stringify(body) : null),
      signal: options.signal,
    }, path);
  } catch (err) {
    const netErr = new NetworkError();
    emitGlobalError(netErr);
    if (err instanceof TypeError) throw netErr;
    throw err;
  }

  if (!res.ok) {
    let errData;
    try { errData = await res.json(); } catch { errData = null; }
    if (res.status === 401) {
      _clearAuthState();
      emitGlobalError(new ApiError(401, AUTH_EXPIRED_MESSAGE));
    }
    // P2-14：三套信封（research / {success:false,message} / FastAPI {detail}）先归一。
    const envelope = normalizeErrorEnvelope(res.status, errData);
    const apiErr = new ApiError(
      res.status,
      envelope.message || `请求失败 (${res.status})`,
      toErrorPayload(envelope)
    );
    emitGlobalError(apiErr);
    throw apiErr;
  }

  const ct = res.headers.get('content-type');
  if (ct && (ct.includes('image/png') || ct.includes('image/jpeg'))) {
    const blob = await res.blob();
    return { blob, url: URL.createObjectURL(blob) };
  }

  return res.json();
}

// 需要鉴权的二进制下载（Word/PDF 等）：不能用裸 fetch，否则 401。
async function download(path, body = null, opts = {}) {
  const url = `${opts.baseUrl ?? getBaseUrl()}${path}`;
  const headers = { ...TUNNEL_HEADERS, ...opts.headers };
  const storedToken = localStorage.getItem('sm_token');
  if (storedToken && !headers.Authorization) headers.Authorization = `Bearer ${storedToken}`;
  if (body && !(body instanceof FormData)) headers['Content-Type'] = 'application/json';
  let res;
  try {
    res = await _fetchWithAuthRetry(url, {
      method: opts.method || 'POST',
      headers,
      body: body instanceof FormData ? body : (body ? JSON.stringify(body) : null),
      signal: opts.signal,
    }, path);
  } catch {
    const netErr = new NetworkError();
    emitGlobalError(netErr);
    throw netErr;
  }
  if (!res.ok) {
    let errData = null;
    try { errData = await res.json(); } catch { /* 二进制或空响应 */ }
    if (res.status === 401) {
      _clearAuthState();
      emitGlobalError(new ApiError(401, AUTH_EXPIRED_MESSAGE));
    }
    const envelope = normalizeErrorEnvelope(res.status, errData);
    const apiErr = new ApiError(
      res.status,
      envelope.message || `导出失败（${res.status}）`,
      toErrorPayload(envelope)
    );
    emitGlobalError(apiErr);
    throw apiErr;
  }
  const disposition = res.headers.get('content-disposition') || '';
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disposition);
  return { blob: await res.blob(), filename: match ? decodeURIComponent(match[1]) : null };
}

async function healthCheck() {
  // 重试机制：最多 3 次，间隔 1s
  for (let attempt = 1; attempt <= 3; attempt++) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    try {
      const res = await fetch(`${getBaseUrl()}/api/v1/health`, {
        method: 'GET',
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) return true;
      if (attempt < 3) await new Promise(r => setTimeout(r, 1000));
    } catch {
      clearTimeout(timeout);
      if (attempt < 3) await new Promise(r => setTimeout(r, 1000));
      else throw new NetworkError();
    }
  }
  return false;
}

async function putBinary(path, blob, opts = {}) {
  const url = `${opts.baseUrl ?? getBaseUrl()}${path}`;
  const headers = { ...TUNNEL_HEADERS, ...opts.headers, 'Content-Type': 'application/octet-stream' };
  const storedToken = localStorage.getItem('sm_token');
  if (storedToken && !headers.Authorization) headers.Authorization = `Bearer ${storedToken}`;
  let res;
  try {
    res = await fetch(url, { method: 'PUT', headers, body: blob, signal: opts.signal });
  } catch {
    const netErr = new NetworkError();
    emitGlobalError(netErr);
    throw netErr;
  }
  if (!res.ok) {
    let errData = null;
    try { errData = await res.json(); } catch { /* 非 JSON 响应 */ }
    // P2-14：三套信封（research / {success:false,message} / FastAPI {detail}）先归一。
    const envelope = normalizeErrorEnvelope(res.status, errData);
    const apiErr = new ApiError(
      res.status,
      envelope.message || `请求失败 (${res.status})`,
      toErrorPayload(envelope)
    );
    emitGlobalError(apiErr);
    throw apiErr;
  }
  return res.json();
}

export const api = {
  get: (path, opts) => request('GET', path, null, opts),
  post: (path, body, opts) => request('POST', path, body, opts),
  put: (path, body, opts) => request('PUT', path, body, opts),
  patch: (path, body, opts) => request('PATCH', path, body, opts),
  delete: (path, opts) => request('DELETE', path, null, opts),
  upload: (path, formData, opts) => request('POST', path, formData, opts),
  putBinary,
  download,
};

export { ApiError, NetworkError, healthCheck, onGlobalError, emitGlobalError };
