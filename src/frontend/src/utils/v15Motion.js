/**
 * V15 · 动效层
 *
 * 三条原则（来自 `docs/reports/v11-frontend-review-2026-12-11/reviews/02-glass.md` 与 03-art.md）：
 * 1. 只动 transform / opacity，不动 width/height/top/left —— 前者走合成线程，后者触发重排。
 * 2. 时长分四档：180 / 240 / 420 / 560ms，缓动统一 cubic-bezier(.22,1,.36,1)，退出快于进入。
 * 3. 尊重 prefers-reduced-motion：只保留「出现」，不保留位移与磁吸。
 *
 * 所有动画在结束态必然回到设计稿坐标，因此逐像素对齐的数值不会变化。
 */

const EASE = 'cubic-bezier(.22,1,.36,1)';
const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const fine = () => window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/** 标题逐字入场：45ms 错峰，14 字封顶（约 630ms 走完）；空格与换行不切 */
export function enterTitle(root) {
  const title = root.querySelector('.v15-title, .v15-wb-title');
  if (!title || reduced()) return () => {};

  const text = title.textContent;
  title.textContent = '';
  title.setAttribute('aria-label', text);

  const span = document.createElement('span');
  span.className = 'v15-chars';
  const frag = document.createDocumentFragment();
  [...text].forEach((ch, i) => {
    if (ch === '\n') {
      frag.appendChild(document.createElement('br'));
      return;
    }
    const c = document.createElement('span');
    c.className = 'v15-char';
    c.textContent = ch;
    c.style.transitionDelay = Math.min(i, 14) * 45 + 'ms';
    frag.appendChild(c);
  });
  span.appendChild(frag);
  title.appendChild(span);

  // 下一帧再挂 .is-in，保证初始位移被渲染出来
  requestAnimationFrame(() => {
    requestAnimationFrame(() => span.classList.add('is-in'));
  });

  return () => { span.classList.add('is-in'); };
}

/** 眉标 / 副标 / 按钮 / 页脚：120ms 内依次上浮 */
export function enterBlocks(root) {
  if (reduced()) return () => {};
  const order = ['.v15-kicker, .v15-wb-kicker', '.v15-sub', '.v15-cta, .v15-hint', '.v15-meta, .v15-folio, .v15-wb-meta, .v15-wb-folio'];
  order.forEach((sel, i) => {
    root.querySelectorAll(':scope > ' + sel).forEach((el) => {
      el.style.transitionDelay = (60 + i * 70) + 'ms';
      el.classList.add('v15-fade');
      requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('is-in')));
    });
  });
  return () => {};
}

/** 磁吸主按钮：指针偏移 ×0.32，逐帧 0.14 阻尼，上限 14px */
export function magnet(root) {
  if (reduced() || !fine()) return () => {};
  const cta = root.querySelector(':scope > .v15-cta');
  if (!cta) return () => {};

  let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0;
  const MAX = 14;

  const tick = () => {
    cx += (tx - cx) * 0.14;
    cy += (ty - cy) * 0.14;
    cta.style.setProperty('--mx', cx.toFixed(2) + 'px');
    cta.style.setProperty('--my', cy.toFixed(2) + 'px');
    if (Math.abs(cx - tx) > 0.05 || Math.abs(cy - ty) > 0.05) raf = requestAnimationFrame(tick);
    else raf = 0;
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
  raf = requestAnimationFrame(tick);   // 启动常驻循环（呼吸漂移需要）

  const onMove = (e) => {
    const r = cta.getBoundingClientRect();
    const dx = e.clientX - (r.left + r.width / 2);
    const dy = e.clientY - (r.top + r.height / 2);
    tx = Math.max(-MAX, Math.min(MAX, dx * 0.32));
    ty = Math.max(-MAX, Math.min(MAX, dy * 0.32));
    kick();
  };
  const onLeave = () => { tx = 0; ty = 0; kick(); };

  root.addEventListener('pointermove', onMove);
  root.addEventListener('pointerleave', onLeave);
  return () => {
    root.removeEventListener('pointermove', onMove);
    root.removeEventListener('pointerleave', onLeave);
    if (raf) cancelAnimationFrame(raf);
    cta.style.removeProperty('--mx');
    cta.style.removeProperty('--my');
  };
}

/** 视差 + 呼吸：底图 0.16 / 内容 0.10 跟随指针；静止时叠一条 9s 的极慢正弦漂移，30fps 节流 */
export function parallax(root) {
  if (reduced() || !fine()) return () => {};
  const plate = root.querySelector(':scope > .v15-plate, :scope > .v15-wb-plate');
  const content = root.querySelector(':scope > .v15-title');
  if (!plate) return () => {};

  let tx = 0, ty = 0, cx = 0, cy = 0, raf = 0, last = 0;
  const t0 = performance.now();
  const tick = (now) => {
    raf = requestAnimationFrame(tick);
    if (now - last < 33) return;           // 30fps，省电
    last = now;
    cx += (tx - cx) * 0.09;
    cy += (ty - cy) * 0.09;
    const t = (now - t0) / 1000;
    const dpx = Math.sin(t / 9 * Math.PI * 2) * 3;        // 9s 一次，±3px（只给底图）
    const dpy = Math.cos(t / 11 * Math.PI * 2) * 2;       // 11s 一次，±2px
    plate.style.setProperty('--px', (cx * 0.16 + dpx).toFixed(2) + 'px');
    plate.style.setProperty('--py', (cy * 0.16 + dpy).toFixed(2) + 'px');
    if (content) {
      // 标题只跟随指针，不参与呼吸漂移：静止时它必须停在设计稿坐标上
      content.style.setProperty('--px', (cx * 0.10).toFixed(2) + 'px');
      content.style.setProperty('--py', (cy * 0.10).toFixed(2) + 'px');
    }
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(tick); };
  raf = requestAnimationFrame(tick);   // 启动常驻循环（呼吸漂移需要）

  const onMove = (e) => {
    tx = (e.clientX / window.innerWidth - 0.5) * 2;
    ty = (e.clientY / window.innerHeight - 0.5) * 2;
    kick();
  };
  const onLeave = () => { tx = 0; ty = 0; kick(); };

  window.addEventListener('pointermove', onMove);
  window.addEventListener('pointerleave', onLeave);
  return () => {
    window.removeEventListener('pointermove', onMove);
    window.removeEventListener('pointerleave', onLeave);
    if (raf) cancelAnimationFrame(raf);
    plate.style.removeProperty('--px');
    plate.style.removeProperty('--py');
    if (content) {
      content.style.removeProperty('--px');
      content.style.removeProperty('--py');
    }
  };
}

/** 一次挂全：所有 V15 页面共用 */
export function mountMotion(root) {
  if (!root) return () => {};
  const cleanups = [enterTitle(root), enterBlocks(root), magnet(root), parallax(root)];
  return () => cleanups.forEach((fn) => { try { fn(); } catch (e) { /* 卸载失败不影响页面 */ } });
}

/** 路由切换时统一卸载：用 isConnected 轮询，避免 hashchange 与首次挂载抢跑 */
export function bindUnmount(root) {
  const off = mountMotion(root);
  // 页面根被移除后 window 上的监听不会自己消失：每 400ms 检查一次是否还在文档里。
  // 不用 hashchange：新页挂载时也注册了监听，会在同一次 hashchange 里把自己立刻卸载掉。
  let iv = 0;
  const stop = () => { if (iv) { clearInterval(iv); iv = 0; } off(); };
  iv = window.setInterval(() => { if (!root.isConnected) stop(); }, 400);
  window.addEventListener('pagehide', stop, { once: true });
  return stop;
}

/* ------------------------------------------------------------------ 翻屏 */
/**
 * 原型用的翻屏：←/→ 在十屏之间前后走一步。
 * 只在这十屏上生效，输入框里按键不拦截；不画任何可见控件，
 * 所以不会给设计稿加元素（逐像素对齐不受影响）。
 */
const ORDER = [
  'landing', 'workspace', 'diagnosing', 'review-overview',
  'adopt', 'evidence', 'export', 'empty', 'paywall', 'order',
];

export function bindScreenKeys() {
  if (typeof document === 'undefined' || document.__v15Keys) return;
  document.__v15Keys = true;
  const isV15 = () => !!document.querySelector(
    '.page.active.v15-page, .page.active.v15-wb, .page.active.v15-scr'
  );
  const current = () => {
    const h = (window.location.hash || '#homepage').replace('#', '');
    const i = ORDER.indexOf(h);
    return i < 0 ? -1 : i;
  };
  document.addEventListener('keydown', (e) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const t = e.target;
    if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    if (!isV15()) return;
    const i = current();
    if (i < 0) return;
    let next = -1;
    if (e.key === 'ArrowRight') next = Math.min(ORDER.length - 1, i + 1);
    else if (e.key === 'ArrowLeft') next = Math.max(0, i - 1);
    else return;
    if (next === i) return;
    e.preventDefault();
    hardGo('#' + ORDER[next]);
  }, { passive: false });
}

/**
 * 切屏时清场：.page 是 position:relative 顺排的，
 * 旧页还占着自身高度（首屏含三段滚动叙事，高 5632px），
 * 新页会被排到它下面 —— 用户以为「点了没反应」。
 * 所以 V15 内部跳转一律先摘掉旧页，再改 hash。
 */
export function hardGo(hash) {
  try {
    const container = document.querySelector('.page-container');
    if (container) {
      container.querySelectorAll(':scope > .page').forEach((el) => el.remove());
    }
    window.scrollTo(0, 0);
  } catch { /* 忽略 */ }
  window.location.hash = hash;
}

/** 首屏可能被渲染两次（初始化 + hashchange），只保留最后一个 */
export function dedupePages() {
  const list = [...document.querySelectorAll('.page-container > .page')];
  list.slice(0, -1).forEach((el) => el.remove());
}
