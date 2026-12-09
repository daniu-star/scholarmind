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

  // ── 失败必须有出口 ────────────────────────────────────────────────
  // 规则（2026-12-09 用户要求）：任何任务失败都要让用户看见，没有第二条路。
  //   · 401 → 登录态问题，页面各自处理，这里只记录；
  //   · 402 → 付费门禁，弹一次直达定价页的对话框；
  //   · 5xx / 网络中断 / 流式中断 → 常驻提示条，带「重试」，用户不点不消失；
  //   · 其余 4xx → 轻提示条，8 秒自动收起（页面内已有行内错误时不重复堆叠）。
  // 同一条消息 6 秒内不重复弹，避免一个请求失败被多处 catch 各弹一次。
  const shownAt = new Map();
  const NOTICE_TTL_MS = 6000;

  function failureNotice(error) {
    const message = (error && error.message) || '操作失败，请稍后重试。';
    const key = `${(error && error.name) || 'Error'}:${message}`;
    const now = Date.now();
    if (shownAt.has(key) && now - shownAt.get(key) < NOTICE_TTL_MS) return;
    shownAt.set(key, now);

    const status = error && error.name === 'ApiError' ? error.status : 0;
    const transient = !!error && (error.name === 'NetworkError' || error.name === 'StreamInterruptedError');
    const severe = transient || status >= 500 || (!status && error && error.name !== 'ApiError');

    const bar = document.createElement('div');
    bar.className = `failure-notice${severe ? ' failure-notice--severe' : ''}`;
    bar.setAttribute('role', 'alert');
    const text = document.createElement('span');
    text.className = 'failure-notice-text';
    text.textContent = message;
    bar.appendChild(text);

    if (severe) {
      const retry = document.createElement('button');
      retry.type = 'button';
      retry.className = 'failure-notice-retry';
      retry.textContent = '重试';
      retry.addEventListener('click', () => {
        bar.remove();
        window.dispatchEvent(new CustomEvent('app:retry'));
      });
      bar.appendChild(retry);
    }

    const close = document.createElement('button');
    close.type = 'button';
    close.className = 'failure-notice-close';
    close.setAttribute('aria-label', '关闭提示');
    close.textContent = '✕';
    close.addEventListener('click', () => bar.remove());
    bar.appendChild(close);

    document.body.appendChild(bar);
    requestAnimationFrame(() => bar.classList.add('is-in'));
    if (!severe) setTimeout(() => bar.classList.remove('is-in'), 8000);
  }

  // P0-3: 全局错误监听 — 统一的 API 错误 UI 反馈
  onGlobalError((error) => {
    if (error.name === 'ApiError' && error.status === 401) {
      console.warn('[GlobalError] 401 Unauthorized — 页面应处理重新登录');
      return;
    }
    // 402 = 未付费或额度耗尽：给一个直达定价页的出口，而不是只留一条红字。
    if (error.name === 'ApiError' && error.status === 402) {
      showPaywall(error);
      return;
    }
    // 404 = 这个资源不存在，通常是页面在探测「有没有这个能力」，
    // 由页面自己决定显示「未开通 / 暂不可用」，不是任务失败，不弹全局条。
    // 仍然进 __smErrors，排查时不丢线索。
    if (error.name === 'ApiError' && error.status === 404) {
      console.warn('[GlobalError] 404', error.message);
      return;
    }
    // 到这里说明没人把它变成“看得见的失败”，由全局兜住。
    failureNotice(error);
  });

  // 页面也可以主动报失败（例如后台轮询、任务状态机自己判断失败）。
  window.addEventListener('app:failure', (event) => {
    const detail = event && event.detail;
    failureNotice((detail && detail.error) || new Error((detail && detail.message) || '操作失败'));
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