/**
 * V15「校样室」的页面清单——只此一份。
 *
 * 这些页面用的是自己的整幅设计（没有纸页外壳、没有全局导航），
 * 所以 App.js 的引导弹层与 TopNav.js 的显隐都要按它判断。
 * 之前这两处各自硬编码了十屏名单，加一屏要改两处、漏一处就弹出遮罩把按钮盖死。
 */
export const V15_PAGES = Object.freeze([
  'landing',
  'workspace',
  'review-overview',
  'diagnosing',
  'adopt',
  'evidence',
  'export',
  'empty',
  'paywall',
  'order',
  'pricing',
  'about',
  'settings',
  'auth',
  'consult-external',
  'consult-assets',
]);

/** 当前页是不是 V15 自己的页面 */
export function isV15Page(name) {
  return V15_PAGES.includes(name);
}

/** 给 App.js 用：从 hash 里判断首屏直接落在 V15 页面（路由还没设 currentPage 时） */
export function hashIsV15(hash) {
  const m = /#\/?([a-z-]+)/.exec(hash || '');
  return !!m && V15_PAGES.includes(m[1]);
}
