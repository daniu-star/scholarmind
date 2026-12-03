import { App } from './app/App.js';
import { healthCheck, onGlobalError } from './services/api.js';
import { state } from './app/store.js';

document.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('app');
  root.appendChild(App());

  // P0-3: 全局错误监听 — 统一的 API 错误 UI 反馈
  onGlobalError((error) => {
    // 仅对未被页面捕获的全局错误显示 toast
    if (error.name === 'NetworkError') {
      const banner = document.getElementById('global-error-banner');
      if (!banner) {
        const el = document.createElement('div');
        el.id = 'global-error-banner';
        el.className = 'backend-offline-banner';
        el.innerHTML = '后端服务连接失败，请检查服务是否启动 · <button class="close-btn" style="background:none;border:none;color:inherit;cursor:pointer;font-size:1rem;margin-left:8px;">✕</button>';
        el.querySelector('.close-btn').addEventListener('click', () => el.remove());
        document.body.insertBefore(el, document.body.firstChild);
        setTimeout(() => { if (el.parentNode) el.remove(); }, 10000);
      }
    }
    if (error.name === 'ApiError' && error.status === 401) {
      // 401 由 401 处理 — 已在各页面单独处理，全局仅记录
      console.warn('[GlobalError] 401 Unauthorized — 页面应处理重新登录');
    }
  });

  // 后端探活：失败时给出用户能理解的提示并自动重连，不展示任何开发命令。
  const RETRY_MS = 8000;
  let banner = null;
  let timer = null;

  const showBanner = () => {
    if (banner) return;
    banner = document.createElement('div');
    banner.className = 'backend-offline-banner';
    banner.setAttribute('role', 'status');
    banner.innerHTML =
      '<span>服务连接中断，正在自动重试…</span>' +
      '<button class="retry-btn" type="button">立即重试</button>' +
      '<button class="close-btn" type="button" aria-label="关闭">✕</button>';
    const drop = () => {
      banner?.remove();
      banner = null;
      if (timer) { clearTimeout(timer); timer = null; }
    };
    banner.querySelector('.close-btn').addEventListener('click', drop);
    banner.querySelector('.retry-btn').addEventListener('click', () => {
      if (timer) { clearTimeout(timer); timer = null; }
      probe();
    });
    document.body.insertBefore(banner, document.body.firstChild);
  };

  const clearBanner = () => {
    if (!banner) return;
    banner.remove();
    banner = null;
    if (timer) { clearTimeout(timer); timer = null; }
  };

  const probe = () => {
    healthCheck()
      .then(() => {
        clearBanner();
      })
      .catch(() => {
        showBanner();
        if (!timer) {
          timer = setTimeout(() => { timer = null; probe(); }, RETRY_MS);
        }
      });
  };

  probe();
});