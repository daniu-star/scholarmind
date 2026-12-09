import { App } from './app/App.js';
import { healthCheck, onGlobalError } from './services/api.js';
import { state } from './app/store.js';
import { initInteractions } from './utils/interactions.js';
import { showConfirmDialog } from './components/ConfirmDialog.js';
import { navigateTo } from './app/router.js';

document.addEventListener('DOMContentLoaded', () => {
  const root = document.getElementById('app');
  root.appendChild(App());

  // 墨纸主题的实拍水墨底：夏圭《溪山清远图》(公有领域)。
  // 做成独立 fixed 层而不是塞进 body::before，因为要和 body 的墨云分开控制
  // 混合模式——墨云是 overlay，这张画要用 screen，暗部才会彻底隐进底色。
  const inkScene = document.createElement('div');
  inkScene.className = 'ink-scene';
  inkScene.setAttribute('aria-hidden', 'true');
  document.body.appendChild(inkScene);

  // 交互层：光标、名牌、下拉、聚光、渐显、倾斜、磁吸。
  // 触屏与 prefers-reduced-motion 下自动降级（见 utils/interactions.js）。
  initInteractions();

  // 付费门禁的全局出口：任何接口返回 402 都引导到定价页，只弹一次。
  let paywallOpen = false;
  function showPaywall(error) {
    if (paywallOpen) return;
    paywallOpen = true;
    showConfirmDialog({
      title: '需要付费套餐',
      message: (error && error.message) || '该功能仅对付费用户开放。',
      confirmText: '查看套餐',
      cancelText: '稍后',
      variant: 'info',
    }).then((confirmed) => {
      paywallOpen = false;
      if (confirmed) navigateTo('pricing');
    });
  }

  // P0-3: 全局错误监听 — 统一的 API 错误 UI 反馈
  onGlobalError((error) => {
    // 网络类错误由下方探活 banner 统一提示（自动重试），这里不再重复弹条。
    if (error.name === 'ApiError' && error.status === 401) {
      // 401 由 401 处理 — 已在各页面单独处理，全局仅记录
      console.warn('[GlobalError] 401 Unauthorized — 页面应处理重新登录');
    }
    // 402 = 未付费或额度耗尽：给一个直达定价页的出口，而不是只留一条红字。
    if (error.name === 'ApiError' && error.status === 402) {
      showPaywall(error);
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