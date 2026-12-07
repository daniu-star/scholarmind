import { App } from './app/App.js';
import { healthCheck, onGlobalError } from './services/api.js';
import { state } from './app/store.js';
import { initInteractions } from './utils/interactions.js';

document.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('app');
  root.appendChild(App());

  // 交互层：光标、名牌、下拉、聚光、渐显、倾斜、磁吸。
  // 触屏与 prefers-reduced-motion 下自动降级（见 utils/interactions.js）。
  initInteractions();

  // P0-3: 全局错误监听 — 统一的 API 错误 UI 反馈
  onGlobalError((error) => {
    // 网络类错误由下方探活 banner 统一提示（自动重试），这里不再重复弹条。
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