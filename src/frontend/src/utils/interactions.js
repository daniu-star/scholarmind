/**
 * 全站交互层：光标、悬停名牌、下拉菜单、聚光灯、滚动渐显、倾斜卡片、磁吸按钮。
 *
 * 设计约束（对应 design-system.md §6）：
 * - 只有一个光源：聚光灯只提亮亮度阶，不引入彩色光晕。
 * - 二级效果（聚光灯/倾斜/磁吸）只改注意力，不改信息，所以参数必须克制：
 *   倾斜 ±6°，磁吸半径 96px 位移上限 8px，聚光灯同刻只亮一个。
 * - 全部尊重 prefers-reduced-motion；指针为粗指针（触屏）时不启用任何跟随效果。
 * - 单例初始化，重复调用无副作用。
 */

const REDUCE = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const COARSE = () => window.matchMedia('(pointer: coarse)').matches;

const MAG_R = 110; // 磁吸半径 px：96 时最大位移只有 4.7px，看着像没吸住
const MAG_K = 0.28; // 位移系数
const MAG_MAX = 8; // 位移上限 px
const TILT_MAX = 6; // 倾斜角上限 deg
const MENU_DELAY = 1000; // 下拉移开后的收起延迟 ms

let inited = false;
/** @type {Set<Function>} */
const cleanups = [];
/** initReveal() 建立的「重新观测 + 几何补扫」，decorate() 加完 .reveal 后调用。 */
let syncReveal = null;

/* ── 1. 自定义光标 ─────────────────────────────────────────────── */
function initCursor() {
  if (COARSE() || REDUCE()) return;
  if (document.querySelector('.cursor-ring')) return;

  const ring = document.createElement('div');
  ring.className = 'cursor-ring';
  ring.setAttribute('aria-hidden', 'true');
  const dot = document.createElement('div');
  // 按下时方框收小（CSS 在 body.is-pressing 上），抬手立即恢复。
  // 用 body 上的类而不是 :active，因为光标元素自身不接收指针事件。
  const pressOn = () => document.body.classList.add('is-pressing');
  const pressOff = () => document.body.classList.remove('is-pressing');
  document.addEventListener('pointerdown', pressOn, { passive: true });
  document.addEventListener('pointerup', pressOff, { passive: true });
  document.addEventListener('pointercancel', pressOff, { passive: true });
  cleanups.push(() => {
    document.removeEventListener('pointerdown', pressOn);
    document.removeEventListener('pointerup', pressOff);
    document.removeEventListener('pointercancel', pressOff);
  });
  dot.className = 'cursor-dot';
  dot.setAttribute('aria-hidden', 'true');
  document.body.appendChild(ring);
  document.body.appendChild(dot);
  document.body.setAttribute('data-cursor', 'default');
  // 有自定义光标就藏掉系统箭头，否则两个指针并排走、锚点错位。
  // 触屏与 reduced-motion 在上面的早退分支已经返回，不会走到这里。
  document.documentElement.setAttribute('data-cursor-on', '');
  cleanups.push(() => document.documentElement.removeAttribute('data-cursor-on'));

  let mx = window.innerWidth / 2;
  let my = window.innerHeight / 2;
  let rx = mx;
  let ry = my;
  let raf = 0;

  const loop = () => {
    rx += (mx - rx) * 0.09;
    ry += (my - ry) * 0.09;
    ring.style.transform = `translate3d(${rx}px, ${ry}px, 0) translate(-50%, -50%)`;
    if (Math.abs(mx - rx) > 0.2 || Math.abs(my - ry) > 0.2) {
      raf = requestAnimationFrame(loop);
    } else {
      raf = 0;
    }
  };

  const onMove = (e) => {
    mx = e.clientX;
    my = e.clientY;
    dot.style.transform = `translate3d(${mx}px, ${my}px, 0) translate(-50%, -50%)`;
    if (!raf) raf = requestAnimationFrame(loop);
  };

  const setState = (s) => document.body.setAttribute('data-cursor', s);

  const onOver = (e) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (t.closest('input, textarea, [contenteditable="true"], .cm-editor')) {
      setState('text');
    } else if (t.closest('[data-spotlight]')) {
      setState('spot');
    } else if (t.closest('a, button, [role="button"], select, summary, [data-magnetic]')) {
      setState('link');
    } else {
      setState('default');
    }
  };

  const onLeave = () => {
    ring.style.opacity = '0';
    dot.style.opacity = '0';
  };
  const onEnter = () => {
    ring.style.opacity = '';
    dot.style.opacity = '';
  };

  window.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerover', onOver, { passive: true });
  document.addEventListener('pointerleave', onLeave);
  document.addEventListener('pointerenter', onEnter);

  cleanups.push(() => {
    window.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerover', onOver);
    document.removeEventListener('pointerleave', onLeave);
    document.removeEventListener('pointerenter', onEnter);
    if (raf) cancelAnimationFrame(raf);
    ring.remove();
    dot.remove();
    document.body.removeAttribute('data-cursor');
  });
}

/* ── 2. 悬停名牌 + 3. 下拉菜单 ─────────────────────────────────── */
function initMenus() {
  /** @type {Map<Element, number>} */
  const timers = new Map();

  const open = (item) => {
    const t = timers.get(item);
    if (t) {
      clearTimeout(t);
      timers.delete(item);
    }
    item.setAttribute('data-open', '1');
    const trigger = item.querySelector('[aria-haspopup]');
    if (trigger) trigger.setAttribute('aria-expanded', 'true');
  };

  const close = (item, delay) => {
    const run = () => {
      item.removeAttribute('data-open');
      const trigger = item.querySelector('[aria-haspopup]');
      if (trigger) trigger.setAttribute('aria-expanded', 'false');
      timers.delete(item);
    };
    const t = timers.get(item);
    if (t) clearTimeout(t);
    if (delay > 0) timers.set(item, window.setTimeout(run, delay));
    else run();
  };

  const items = () => document.querySelectorAll('.menu-host');
  const onOver = (e) => {
    const host = e.target instanceof Element ? e.target.closest('.menu-host') : null;
    if (!host) return;
    if (timers.has(host)) {
      clearTimeout(timers.get(host));
      timers.delete(host);
    }
    open(host);
  };
  const onOut = (e) => {
    const host = e.target instanceof Element ? e.target.closest('.menu-host') : null;
    if (!host) return;
    const to = e.relatedTarget;
    if (to instanceof Node && host.contains(to)) return;
    close(host, MENU_DELAY);
  };
  const onFocusIn = (e) => {
    const host = e.target instanceof Element ? e.target.closest('.menu-host') : null;
    if (host) open(host);
  };
  const onFocusOut = (e) => {
    const host = e.target instanceof Element ? e.target.closest('.menu-host') : null;
    if (host) close(host, 0);
  };
  const onKey = (e) => {
    if (e.key !== 'Escape') return;
    items().forEach((h) => close(h, 0));
  };

  document.addEventListener('pointerover', onOver, { passive: true });
  document.addEventListener('pointerout', onOut, { passive: true });
  document.addEventListener('focusin', onFocusIn);
  document.addEventListener('focusout', onFocusOut);
  document.addEventListener('keydown', onKey);

  cleanups.push(() => {
    document.removeEventListener('pointerover', onOver);
    document.removeEventListener('pointerout', onOut);
    document.removeEventListener('focusin', onFocusIn);
    document.removeEventListener('focusout', onFocusOut);
    document.removeEventListener('keydown', onKey);
    timers.forEach((t) => clearTimeout(t));
    timers.clear();
  });
}

/* ── 4. 聚光灯：同刻只亮一个 ───────────────────────────────────── */
function initSpotlight() {
  let current = null;
  const onOver = (e) => {
    const el = e.target instanceof Element ? e.target.closest('[data-spotlight]') : null;
    if (el === current) return;
    if (current) current.removeAttribute('data-lit');
    if (el) el.setAttribute('data-lit', '1');
    current = el;
  };
  document.addEventListener('pointerover', onOver, { passive: true });
  cleanups.push(() => {
    document.removeEventListener('pointerover', onOver);
    if (current) current.removeAttribute('data-lit');
  });
}

/* ── 5. 滚动渐显 ───────────────────────────────────────────────── */
function initReveal() {
  const all = () => document.querySelectorAll('.reveal:not([data-in="1"])');
  if (!('IntersectionObserver' in window)) {
    all().forEach((el) => el.setAttribute('data-in', '1'));
    return;
  }
  const io = new IntersectionObserver(
    (entries) => {
      entries.forEach((en) => {
        // threshold 0.01 在超高章节上仍可能漏；滚过头（top < 0）也算看过。
        if (en.isIntersecting || en.boundingClientRect.top < 0) {
          en.target.setAttribute('data-in', '1');
          io.unobserve(en.target);
        }
      });
    },
    { rootMargin: '0px 0px -8% 0px', threshold: 0.01 },
  );

  const observeAll = () => all().forEach((el) => io.observe(el));

  // 兜底：快速跳转（如 scrollTo 到底）时 IO 可能只报 not-intersecting，
  // 用 rAF 合并的滚动回调补一次几何判定。
  let queued = false;
  const sweep = () => {
    queued = false;
    const h = window.innerHeight;
    all().forEach((el) => {
      const top = el.getBoundingClientRect().top;
      if (top < h * 0.92) {
        el.setAttribute('data-in', '1');
        io.unobserve(el);
      }
    });
  };
  const onScroll = () => {
    if (queued) return;
    queued = true;
    requestAnimationFrame(sweep);
  };

  // 给 decorate() 用：新加的 .reveal 必须重新 observe 并立刻做一次几何判定，
  // 否则首屏内的元素会一直停在 opacity:0（IO 不会对未观测节点回调）。
  syncReveal = () => {
    observeAll();
    sweep();
  };

  syncReveal();
  window.addEventListener('scroll', onScroll, { passive: true });

  // 路由切换后新页面才有 .reveal 节点
  const mo = new MutationObserver(() => {
    observeAll();
    sweep();
  });
  mo.observe(document.body, { childList: true, subtree: true });

  cleanups.push(() => {
    io.disconnect();
    mo.disconnect();
    window.removeEventListener('scroll', onScroll);
    syncReveal = null;
  });
}

/* ── 6. 倾斜卡片 ───────────────────────────────────────────────── */
function initTilt() {
  if (COARSE() || REDUCE()) return;
  let current = null;
  let queued = false;
  let px = 0;
  let py = 0;

  const apply = () => {
    queued = false;
    if (!current) return;
    current.style.transform =
      `perspective(900px) rotateX(${(-py * TILT_MAX).toFixed(2)}deg) ` +
      `rotateY(${(px * TILT_MAX).toFixed(2)}deg)`;
  };

  const onMove = (e) => {
    const el = e.target instanceof Element ? e.target.closest('[data-tilt]') : null;
    if (el !== current) {
      if (current) current.style.transform = '';
      current = el;
    }
    if (!current) return;
    const r = current.getBoundingClientRect();
    px = (e.clientX - r.left) / r.width - 0.5;
    py = (e.clientY - r.top) / r.height - 0.5;
    if (!queued) {
      queued = true;
      requestAnimationFrame(apply);
    }
  };

  const onOut = (e) => {
    const el = e.target instanceof Element ? e.target.closest('[data-tilt]') : null;
    if (!el) return;
    const to = e.relatedTarget;
    if (to instanceof Node && el.contains(to)) return;
    el.style.transform = '';
    if (current === el) current = null;
  };

  document.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('pointerout', onOut, { passive: true });
  cleanups.push(() => {
    document.removeEventListener('pointermove', onMove);
    document.removeEventListener('pointerout', onOut);
    if (current) current.style.transform = '';
  });
}

/* ── 7. 磁吸按钮 ───────────────────────────────────────────────── */
function initMagnetic() {
  if (COARSE() || REDUCE()) return;
  let queued = false;
  let lx = 0;
  let ly = 0;

  // 关键：监听 window 而不是按钮本身。指针在按钮**外**时按钮收不到
  // pointermove，「靠近才吸」就永远不成立。
  const apply = () => {
    queued = false;
    document.querySelectorAll('[data-magnetic]').forEach((el) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2;
      const cy = r.top + r.height / 2;
      const dx = lx - cx;
      const dy = ly - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > MAG_R || dist === 0) {
        if (el.style.transform) el.style.transform = '';
        return;
      }
      const k = 1 - dist / MAG_R;
      const ox = Math.max(-MAG_MAX, Math.min(MAG_MAX, dx * MAG_K * k));
      const oy = Math.max(-MAG_MAX, Math.min(MAG_MAX, dy * MAG_K * k));
      el.style.transform = `translate3d(${ox.toFixed(2)}px, ${oy.toFixed(2)}px, 0)`;
    });
  };

  const onMove = (e) => {
    lx = e.clientX;
    ly = e.clientY;
    if (!queued) {
      queued = true;
      requestAnimationFrame(apply);
    }
  };

  window.addEventListener('pointermove', onMove, { passive: true });
  cleanups.push(() => {
    window.removeEventListener('pointermove', onMove);
    document.querySelectorAll('[data-magnetic]').forEach((el) => {
      el.style.transform = '';
    });
  });
}

/** 初始化全部交互。重复调用安全。 */
export function initInteractions() {
  if (inited) return () => {};
  inited = true;
  initCursor();
  initMenus();
  initSpotlight();
  initTilt();
  initMagnetic();
  // 顺序要紧：先给首屏打 .reveal，再建 IntersectionObserver，
  // 否则 observeAll() 扫不到任何节点，首屏内容会一直透明。
  decorate();
  initReveal();
  if (typeof syncReveal === 'function') syncReveal();

  // 懒加载出来的卡片（素材面板、右键菜单之后展开的列表）也需要标记。
  // 用 rAF 合并，避免流式渲染时每帧都扫一遍 DOM。
  let decorQueued = false;
  const mo = new MutationObserver(() => {
    if (decorQueued) return;
    decorQueued = true;
    requestAnimationFrame(() => {
      decorQueued = false;
      decorate();
    });
  });
  mo.observe(document.body, { childList: true, subtree: true });
  cleanups.push(() => mo.disconnect());

  return () => {
    cleanups.forEach((fn) => {
      try {
        fn();
      } catch (e) {
        console.warn('[interactions] cleanup failed', e);
      }
    });
    cleanups.length = 0;
    inited = false;
  };
}

/**
 * 给页面元素打上交互标记。写死在 HTML 里的页面各自加属性不现实，
 * 所以按语义选择器统一注入；已经在原型里手写过的元素不会重复处理。
 *
 * 克制原则：
 * - 倾斜只给「卡片」，不给按钮和输入框（会干扰点击热区）。
 * - 聚光灯只给「卡片」，同刻只亮一个（见 initSpotlight）。
 * - 磁吸只给「主按钮」，不给所有按钮（满屏乱动反而廉价）。
 */
const DECOR = [
  [
    '.card, .rw-card, .task-card, .discipline-card, .landing-card, .prompt-card, ' +
    '.about-card, .price-card, .pricing-card, .asset-card, .level-card, .mockup-rag-card, .feature-card, ' +
    '.stat-card, .home-toolbar-btn, .insight-card',
    'tilt-spot',
  ],
  ['.btn-primary, .btn-cta', 'magnetic'],
];

/**
 * 页面级区块渐显：页面文件之间结构不统一（有的是 section，有的直接是 div），
 * 所以按「.page 的直接子节点」判断，跳过页头页脚这类不该做入场动画的容器。
 */
const REVEAL_SKIP = ['site-header', 'site-footer', 'version-footer', 'page-loading'];

function decorateReveal(root) {
  const page = root.querySelector ? root.querySelector('.page.active') : null;
  if (!page) return 0;
  let added = 0;
  Array.from(page.children).forEach((el) => {
    if (REVEAL_SKIP.some((cls) => el.classList.contains(cls))) return;
    if (el.hasAttribute('data-in')) return;
    if (el.classList.contains('reveal')) return;
    el.classList.add('reveal');
    el.style.transitionDelay = String(Math.min(added, 6) * 55) + 'ms';
    added += 1;
  });
  return added;
}

/**
 * 悬停名牌：图标按钮只有图标，靠 aria-label 补一个可见名称。
 * 只给「无文字」的按钮加，带文字的按钮再挂名牌属于重复信息。
 */
function decorateLabels(root) {
  root.querySelectorAll('button[aria-label], a[aria-label]').forEach((el) => {
    if (el.hasAttribute('data-label')) return;
    if ((el.textContent || '').trim()) return;
    const label = el.getAttribute('aria-label');
    if (label && label.length <= 8) el.setAttribute('data-label', label);
  });
}

export function decorate(root = document) {
  DECOR.forEach(([sel, kind]) => {
    root.querySelectorAll(sel).forEach((el) => {
      if (kind === 'tilt-spot') {
        if (!el.hasAttribute('data-tilt') && !el.matches('button, input, textarea')) {
          el.setAttribute('data-tilt', '');
          el.setAttribute('data-spotlight', '');
        }
      } else if (kind === 'magnetic') {
        if (!el.hasAttribute('data-magnetic')) el.setAttribute('data-magnetic', '');
      }
    });
  });
  const added = decorateReveal(root);
  // 新加的 .reveal 若已在视口内，立刻置 data-in，不等滚动。
  if (added > 0 && typeof syncReveal === 'function') syncReveal();
  decorateLabels(root);
}

/** 重新扫描（路由切换后调用，用于重绑新页面的 .reveal / 下拉）。 */
export function refreshInteractions() {
  decorate();
  document.querySelectorAll('.reveal:not([data-in="1"])').forEach((el) => {
    const top = el.getBoundingClientRect().top;
    if (top < window.innerHeight * 0.92) el.setAttribute('data-in', '1');
  });
}
