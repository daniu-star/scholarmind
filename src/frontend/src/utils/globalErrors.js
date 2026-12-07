/**
 * P2-10：全局错误钩子（全站此前 0 处 window.onerror）。
 *
 * 目标不是“出错就弹窗吓用户”，而是让线上失败可被看见、可被定位：
 *   ① 任何未捕获异常都写一条带上下文的 console.error（消息 + 来源文件 + 行列号）；
 *   ② 汇入统一错误总线：派发 `app:error` CustomEvent，api.js 侧监听后交给 emitGlobalError，
 *      于是页面既有的 onGlobalError 订阅者（401 提示、错误条）对脚本错误同样生效；
 *   ③ 生产环境绝不弹窗、不打断用户；只有 localStorage.sm_debug === '1' 时额外 console.warn 细节。
 *
 * 采集结果同时留在 window.__smErrors（环形，最多 50 条），便于 e2e 断言与“反馈问题”时导出。
 *
 * 注意：api.js 会在模块初始化时调用 installGlobalErrorHandlers()（main.js 不在本轮改动范围），
 * 而本模块不 import api.js，避免 api.js ↔ utils 的循环依赖。
 */

export const MAX_GLOBAL_ERRORS = 50;

const isDebugMode = () => {
  try {
    return localStorage.getItem('sm_debug') === '1';
  } catch {
    return false;
  }
};

const store = () => {
  if (!Array.isArray(window.__smErrors)) window.__smErrors = [];
  return window.__smErrors;
};

function record(kind, message, extra = {}) {
  const entry = { kind, message: String(message || ''), at: new Date().toISOString(), ...extra };
  const list = store();
  list.push(entry);
  if (list.length > MAX_GLOBAL_ERRORS) list.splice(0, list.length - MAX_GLOBAL_ERRORS);
  return entry;
}

// 汇总一次：派发事件，不在这里直接调用 api.js，避免循环依赖；api.js 是唯一聚合出口。
function publish(entry, error) {
  try {
    window.dispatchEvent(new CustomEvent('app:error', {
      detail: { entry, error: error || new Error(entry.message) },
    }));
  } catch {
    /* CustomEvent 不可用（极老浏览器）时静默：不该因为“上报失败”再抛一次 */
  }
}

function onWindowError(event) {
  const error = event && event.error instanceof Error ? event.error : null;
  const message = (error && error.message) || (event && event.message) || '未知脚本错误';
  const context = {
    source: (event && event.filename) || '',
    line: (event && event.lineno) || 0,
    column: (event && event.colno) || 0,
    stack: (error && error.stack) || '',
  };
  const entry = record('error', message, context);
  // ① 带上下文：控制台里能直接看到“哪个文件哪一行”，不用再猜。
  console.error(
    `[GlobalError] 未捕获异常：${message} @ ${context.source || '?'}:${context.line}:${context.column}`,
    ...(error ? [error] : []),
  );
  // ③ 仅调试模式追加细节，生产环境安静失败。
  if (isDebugMode()) {
    console.warn('[GlobalError][debug] window.error 细节', context);
  }
  publish(entry, error);
}

function onUnhandledRejection(event) {
  const reason = event && event.reason;
  const error = reason instanceof Error ? reason : null;
  const message = error
    ? error.message
    : (typeof reason === 'string' && reason ? reason : '未处理的 Promise 拒绝（无 reason）');
  const entry = record('unhandledrejection', message, { stack: (error && error.stack) || '' });
  console.error(`[GlobalError] 未处理的 Promise 拒绝：${message}`, reason);
  if (isDebugMode()) {
    console.warn('[GlobalError][debug] unhandledrejection 细节', reason);
  }
  publish(entry, error || new Error(message));
}

let installed = false;

/** 装一次；重复调用是幂等的（api.js 与页面都调也不会出现双份监听）。 */
export function installGlobalErrorHandlers() {
  if (installed) return false;
  if (typeof window === 'undefined' || typeof window.addEventListener !== 'function') return false;
  installed = true;
  // 不启用 capture：只接脚本运行时异常，避免把每个资源 404 都当成“未捕获异常”。
  window.addEventListener('error', onWindowError);
  window.addEventListener('unhandledrejection', onUnhandledRejection);
  return true;
}

/** 读取已采集的全局错误（浅拷贝，调用方改不到内部数组）。 */
export function getGlobalErrors() {
  return store().slice();
}

export function clearGlobalErrors() {
  window.__smErrors = [];
}
