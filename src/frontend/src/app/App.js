import { createElement } from '../utils/dom.js';
import { initRouter } from './router.js';
import { state, watch } from './store.js';
import { TopNav } from '../components/TopNav.js';
import { initOnboarding, dismissOnboardingForAuth } from '../components/Onboarding.js';
import { bindScreenKeys } from '../utils/v15Motion.js';

// Inject ambient glow orbs that float behind all content
function createAmbientGlow() {
  const container = document.createElement('div');
  container.className = 'ambient-glow';
  // 3 floating orbs
  for (let i = 0; i < 3; i++) {
    const orb = document.createElement('div');
    orb.className = 'ambient-orb ambient-orb-' + (i + 1);
    container.appendChild(orb);
  }
  document.body.appendChild(container);
}

export function App() {
  const el = createElement('div', { className: 'app-root' });
  el.appendChild(TopNav());

  const pageContainer = createElement('div', { className: 'page-container', id: 'main-content', tabindex: '-1' });
  el.appendChild(pageContainer);

  // Inject ambient glow orbs
  createAmbientGlow();

  // Apply theme on load and watch for changes
  document.documentElement.setAttribute('data-theme', state.settings.theme || 'paper');
  watch('settings', (settings) => {
    document.documentElement.setAttribute('data-theme', settings?.theme || 'paper');
  });

  initRouter(pageContainer);
  bindScreenKeys();

  // 首次访问时延迟弹出新手引导；认证页与营销首屏不遮挡，进入工作区后再展示。
  function maybeOnboarding() {
    if (/(^|#)(auth|login|register)(\b|$)/.test(window.location.hash)) {
      dismissOnboardingForAuth();
      return;
    }
    // 首屏（landing）是营销页：引导遮罩会挡住「上传稿件」主按钮，
    // 且此时用户还没有工作区可被引导。等点到工作台再弹。
    // v15 逐像素复刻稿同样是营销/演示面：引导遮罩盖住主内容，跳过。
    const V15_SCREENS = ['landing', 'workspace', 'review-overview', 'diagnosing', 'adopt', 'evidence', 'export', 'empty', 'paywall', 'order'];
    // 首屏若直接落到 hash，路由是异步的，500ms 时 state.currentPage 可能还没切过来，
    // 所以同时看 hash，并把已经弹出来的遮罩收掉。
    const directV15 = /#\/?(landing|workspace|review-overview|diagnosing|adopt|evidence|export|empty|paywall|order)(\b|$)/.test(window.location.hash);
    if (directV15 || V15_SCREENS.includes(state.currentPage)) {
      const shown = document.getElementById('onboardingOverlay');
      if (shown) shown.remove();
      return;
    }
    initOnboarding();
  }
  setTimeout(maybeOnboarding, 500);
  window.addEventListener('hashchange', () => setTimeout(maybeOnboarding, 600));

  return el;
}