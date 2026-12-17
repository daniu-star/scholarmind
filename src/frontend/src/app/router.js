import { state, watch } from './store.js';
import { refreshInteractions } from '../utils/interactions.js';
import { createElement } from '../utils/dom.js';
import { iconGraduationCap } from '../utils/icons.js';
import { isV15Page } from '../utils/v15Pages.js';

function NotFoundPage() {
  const page = createElement('div', { className: 'page active not-found-page' });
  const wrap = createElement('div', { className: 'not-found-wrap' });
  wrap.innerHTML =
    '<div class="not-found-icon">' + iconGraduationCap(64) + '</div>' +
    '<h1 class="not-found-code">404</h1>' +
    '<p class="not-found-title">页面未找到</p>' +
    '<p class="not-found-desc">您访问的页面不存在，可能已被移除或链接错误</p>';
  const homeBtn = createElement('button', { className: 'btn btn-primary not-found-btn' }, '返回首页');
  homeBtn.addEventListener('click', () => navigateTo('homepage'));
  wrap.appendChild(homeBtn);
  page.appendChild(wrap);
  return page;
}

// 页面渲染出错时不能伪装成 404：404 意味着「地址不存在」，而地址是对的。
function PageErrorPage(onRetry) {
  const page = createElement('div', { className: 'page active page-error' });
  const wrap = createElement('div', { className: 'not-found-wrap' });
  wrap.innerHTML =
    '<div class="page-error-icon">' + iconGraduationCap(56) + '</div>' +
    '<p class="not-found-title">这个页面没能打开</p>' +
    '<p class="not-found-desc">页面加载时出了点问题，已经记录下来。你可以重试，或先回到首页。</p>';
  const retryBtn = createElement('button', { className: 'btn btn-primary not-found-btn' }, '重试');
  retryBtn.addEventListener('click', () => { onRetry(); });
  const homeBtn = createElement('button', { className: 'btn btn-outline not-found-btn' }, '返回首页');
  homeBtn.addEventListener('click', () => navigateTo('homepage'));
  wrap.appendChild(retryBtn);
  wrap.appendChild(homeBtn);
  page.appendChild(wrap);
  return page;
}

// Code-split page loaders — each page dynamically imported
const pageLoaders = {
  'landing':        () => import('../pages/LandingPage.js').then(m => m.LandingPage),
  'homepage':       () => import('../pages/HomePage.js').then(m => m.HomePage),
  'engineering':    () => import('../pages/ResearchTypePage.js').then(m => m.ResearchTypePage),
  'science':        () => import('../pages/ResearchTypePage.js').then(m => m.ResearchTypePage),
  'humanities':     () => import('../pages/ResearchTypePage.js').then(m => m.ResearchTypePage),
  'interdisciplinary': () => import('../pages/ResearchTypePage.js').then(m => m.ResearchTypePage),
  'readiness':      () => import('../pages/ReadinessPage.js').then(m => m.ReadinessPage),
  'researcher':     () => import('../pages/AgentPage.js').then(m => m.AgentPage),
  'reviewer':       () => import('../pages/AgentPage.js').then(m => m.AgentPage),
  'architect':      () => import('../pages/AgentPage.js').then(m => m.AgentPage),
  'synthesizer':    () => import('../pages/AgentPage.js').then(m => m.AgentPage),
  'polisher':       () => import('../pages/AgentPage.js').then(m => m.AgentPage),
  'custom-agent':   () => import('../pages/AgentPage.js').then(m => m.AgentPage),
  'external-reviewer': () => import('../pages/AgentPage.js').then(m => m.AgentPage),
  'settings':       () => import('../pages/v15/InfoPages.js').then(m => m.V15Settings),
  'auth':           () => import('../pages/v15/V15Auth.js').then(m => m.V15Auth),
  'pricing':        () => import('../pages/v15/PricingPage.js').then(m => m.V15Pricing),
  'writing':        () => import('../pages/WritingWorkspace.js').then(m => m.WritingWorkspace),
  'computational':  () => import('../pages/ComputationalPage.js').then(m => m.ComputationalPage),
  'about':          () => import('../pages/v15/InfoPages.js').then(m => m.V15About),
  'research':       () => import('../pages/ResearchWorkspace.js').then(m => m.ResearchWorkspace),
  'asset-collector': () => import('../pages/AgentPage.js').then(m => m.AgentPage),
  'workspace':      () => import('../pages/v15/WorkbenchPage.js').then(m => m.V15Workbench),

  'review-overview': () => import('../pages/v15/V15Screens.js').then(m => m.V15Review),
  'diagnosing':      () => import('../pages/v15/V15Screens.js').then(m => m.V15Diagnosing),
  'adopt':           () => import('../pages/v15/V15Screens.js').then(m => m.V15Adopt),
  'evidence':        () => import('../pages/v15/V15Screens.js').then(m => m.V15Evidence),
  'export':          () => import('../pages/v15/V15Screens.js').then(m => m.V15Export),
  'empty':           () => import('../pages/v15/V15Screens.js').then(m => m.V15Empty),
  'paywall':         () => import('../pages/v15/V15Screens.js').then(m => m.V15Paywall),
  'order':           () => import('../pages/v15/V15Screens.js').then(m => m.V15Order),
};

const routes = {
  'landing':        { title: 'ScholarMind', props: {} },
  'workspace':      { title: '工作台', props: {} },
  'review-overview': { title: '批注总览', props: {} },
  'diagnosing':      { title: '诊断中', props: {} },
  'adopt':           { title: '逐条采纳', props: {} },
  'evidence':        { title: '证据回链', props: {} },
  'export':          { title: '导出版本', props: {} },
  'empty':           { title: '空态', props: {} },
  'paywall':         { title: '付费墙', props: {} },
  'order':           { title: '下单回执', props: {} },
  'homepage':       { title: 'ScholarMind · 工作台', props: {} },
  'engineering':    { title: '工科',     props: { discipline: 'engineering' } },
  'science':        { title: '理科',     props: { discipline: 'science' } },
  'humanities':     { title: '人文社科', props: { discipline: 'humanities' } },
  'interdisciplinary': { title: '交叉学科', props: { discipline: 'interdisciplinary' } },
  'readiness':      { title: '研究准备度', props: {} },
  'researcher':     { title: '研究员对话', props: { agentId: 'researcher' } },
  'reviewer':       { title: '审查员对话', props: { agentId: 'reviewer' } },
  'architect':      { title: '架构师对话', props: { agentId: 'architect' } },
  'synthesizer':    { title: '综述员对话', props: { agentId: 'synthesizer' } },
  'polisher':       { title: '润色员对话', props: { agentId: 'polisher' } },
  'custom-agent':   { title: '自定义Agent', props: { agentId: 'custom' } },
  'external-reviewer': { title: '外审专家对话', props: { agentId: 'external_reviewer' } },
  'settings':       { title: '设置', props: {} },
  'auth':           { title: '登录', props: {} },
  'pricing':        { title: '套餐', props: {} },
  'writing':        { title: '写作工作台', props: {} },
  'computational':  { title: '计算社会科学', props: {} },
  'about':          { title: '关于 · 校对室', props: {} },
  'research':       { title: '研究工作区', props: {} },
  'asset-collector': { title: '素材收集师', props: { agentId: 'asset_collector' } },
};

// Track navigation direction for transitions
let navDirection = 0; // -1=backward, 0=same, 1=forward
let prevPageId = 'landing';

// 旧链接兼容：#agent 曾与 #researcher 完全同页同参（同一个 AgentPage、同一个 agentId），
// 是两套入口暴露同一页面造成的重复。保留别名把老链接导到目标页，不再维护第二份路由。
//
// 校样室上线后，旧外壳里还在被外部链接/bookmark 命中的入口一并接到 V15 的对应屏：
//   #researcher / #research（旧的研究员对话与研究工作区）→ #workspace（稿件工作台）
//   #writing（旧的写作工作台，最终产出就是带批注的稿子）→ #export（导出版本）
// 这样「旧地址」不会再把人带进另一套界面。
const ROUTE_ALIASES = {
  agent: 'researcher',
  researcher: 'workspace',
  research: 'workspace',
  writing: 'export',
  homepage: 'landing',
};

export function resolveRouteId(pageId) {
  // 别名可以链式（#agent → researcher → workspace），逐跳解析到稳定值；
  // 限制跳数，防止误配成环时死循环。
  let current = pageId;
  for (let hop = 0; hop < 8; hop += 1) {
    const next = ROUTE_ALIASES[current];
    if (!next || next === current) return current;
    current = next;
  }
  return current;
}

export function navigateTo(pageId, extraState = {}) {
  Object.assign(state, extraState);
  // Determine navigation direction for transition
  const pageOrder = Object.keys(routes);
  const prevIdx = pageOrder.indexOf(prevPageId);
  const newIdx = pageOrder.indexOf(pageId);
  navDirection = (newIdx > prevIdx) ? 1 : (newIdx < prevIdx) ? -1 : 0;
  prevPageId = pageId;
  window.location.hash = pageId;
}

export function initRouter(container) {
  let currentCleanup = null;

  // 首屏也要走别名归一：store 里 currentPage 直接取自 hash，
  // 老书签打开 #agent 时必须落到 researcher，否则查不到 routes 会渲染 404。
  state.currentPage = resolveRouteId(state.currentPage);
  /* 别名归一后把地址栏也改对：老书签 #homepage 现在显示的是校样室首屏，
     地址栏留着 #homepage 会让人以为「两个页面」，也容易刷新回旧入口。 */
  try {
    const h = window.location.hash.slice(1);
    if (h && h !== state.currentPage) {
      window.history.replaceState(null, '', '#' + state.currentPage);
    }
  } catch (e) { /* 忽略 */ }

  const renderCurrent = () => {
    const pageId = state.currentPage;
    const route = routes[pageId];
    if (!route) {
      document.title = '404 · ScholarMind';
      container.innerHTML = '';
      container.appendChild(NotFoundPage());
      return;
    }
    document.title = route.title.includes('ScholarMind') ? route.title : route.title + ' · ScholarMind';

    const currentPage = container.querySelector('.page.active');
    // 每次换页自增导航令牌：旧页面的异步回调拿到的是旧值，据此自行放弃写 DOM。
    state.navToken = (state.navToken || 0) + 1;
    const navToken = state.navToken;
    // Cleanup previous page（允许返回 Promise，失败不外溢）
    if (currentCleanup) {
      try {
        const maybePromise = currentCleanup();
        if (maybePromise && typeof maybePromise.then === 'function') {
          maybePromise.catch(() => {});
        }
      } catch (e) {}
      currentCleanup = null;
    }

    const loader = pageLoaders[pageId];
    if (!loader) {
      container.innerHTML = '';
      container.appendChild(NotFoundPage());
      return;
    }

    // Show loading indicator for slow pages
    let loadingEl = null;
    const loadingTimer = setTimeout(() => {
      loadingEl = createElement('div', { className: 'page-loading' });
      loadingEl.innerHTML = '<div class="page-loading-spinner"></div><p>加载中...</p>';
      container.appendChild(loadingEl);
    }, 150);

    loader().then(renderFn => {
      clearTimeout(loadingTimer);
      if (loadingEl && loadingEl.parentNode) loadingEl.remove();

      const newPage = renderFn({ ...(route.props || {}), navToken });
      newPage.style.opacity = '0';
      newPage.style.transition = 'opacity 0.2s ease, transform 0.25s ease';

      // Directional transition
      if (navDirection !== 0 && currentPage) {
        const slideX = navDirection > 0 ? '24px' : '-24px';
        newPage.style.transform = 'translateX(' + slideX + ')';
      }

      container.appendChild(newPage);

      // V15 十屏是整屏绝对定位：旧页淡出期间仍占文档流，直接改 hash 跳屏时
      // 会把新屏顶到几千像素之下（实测 h 5632 的 landing 把 evidence 挤到
      // top 6532，撤销链接跑到屏幕外）。进 V15 屏时同步清掉其它页面，不做淡出。
      if (isV15Page(pageId)) {
        Array.prototype.slice.call(container.querySelectorAll('.page')).forEach(function (el) {
          if (el !== newPage) el.remove();
        });
        newPage.style.opacity = '1';
        newPage.style.transition = '';
        requestAnimationFrame(function () { refreshInteractions(); });
        return;
      }

      if (currentPage) {
        currentPage.style.transition = 'opacity 0.18s ease, transform 0.22s ease';
        currentPage.style.opacity = '0';
        if (navDirection !== 0) {
          const slideX = navDirection > 0 ? '-24px' : '24px';
          currentPage.style.transform = 'translateX(' + slideX + ')';
        }

        const onTransitionEnd = (e) => {
          if (e.target !== currentPage) return;
          currentPage.removeEventListener('transitionend', onTransitionEnd);
          if (currentPage.parentNode) currentPage.remove();
        };
        currentPage.addEventListener('transitionend', onTransitionEnd);

        // Safety timeout in case transitionend never fires
        setTimeout(() => {
          currentPage.removeEventListener('transitionend', onTransitionEnd);
          if (currentPage.parentNode) currentPage.remove();
        }, 500);

        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            newPage.style.opacity = '1';
            newPage.style.transform = 'translateX(0)';
          });
        });

        // 入场动画结束后必须清掉 transform：只要 .page.active 上留着
        // 非 none 的 transform，它就会成为 fixed 子元素的包含块，
        // 顶栏（.top-nav / .global-top-nav 是 fixed）会被钉在纸页坐标
        // 而不是视口坐标，表现为「导航缩在纸页左上角」。
        setTimeout(() => {
          if (newPage.style.transform === 'translateX(0)') newPage.style.transform = '';
        }, 320);
      } else {
        requestAnimationFrame(() => {
          newPage.style.opacity = '1';
        });
      }

      // Store cleanup function
      if (newPage._cleanup) {
        currentCleanup = newPage._cleanup;
      }

      // 新页面的卡片/区块需要重新打交互标记（倾斜、聚光、渐显、磁吸）。
      // 用 rAF 等布局稳定后再扫，否则 getBoundingClientRect 拿到的是未排版尺寸。
      requestAnimationFrame(() => refreshInteractions());
    }).catch(err => {
      clearTimeout(loadingTimer);
      if (loadingEl && loadingEl.parentNode) loadingEl.remove();
      console.error('Page load failed:', pageId, err);
      if (currentPage) currentPage.remove();
      container.innerHTML = '';
      container.appendChild(PageErrorPage(renderCurrent));
    });
  };

  renderCurrent();

  window.addEventListener('hashchange', () => {
    const raw = window.location.hash.slice(1) || 'homepage';
    const pageId = resolveRouteId(raw);
    if (pageId !== raw) {
      try { window.history.replaceState(null, '', '#' + pageId); } catch (e) { /* 忽略 */ }
    }
    state.currentPage = pageId;
  });

  watch('currentPage', () => renderCurrent());
}