/**
 * V15 · 付费墙接真实支付
 *
 * 设计稿上「支付 4.99 元解锁」是一个指到 #order 的假链接。
 * 真实链路：
 *   1. 没有登录态 → 回工作台（那边会引导登录），不拦截
 *   2. POST /payment/orders 拿 pay_url，新标签打开支付宝/微信
 *   3. 每 3 秒 GET /payment/orders/{no}/status，paid 就进 #order
 *   4. 5 分钟没付，停轮询并允许重开支付页（不重复下单）
 *
 * 不自动续费、不重复扣款：同一个 order_no 复用，除非它已过期或被关掉。
 */

import { hardGo } from '../../utils/v15Motion.js';
import { paymentApi } from '../../services/paymentApi.js';
import { humanizeError } from './v15Errors.js';

/* 定价页选的是哪一档：默认单篇，付款墙与下单都用它 */
export const PRODUCT_COPY = {
  paper_once: {
    kicker: '解锁本篇',
    title: '4.99 元\n解锁本篇',
    sub: '本篇 18,412 字，41 条批注待查看',
    cta: '支付 4.99 元解锁',
    hint: '不自动续费，解锁后导出保留 30 天',
    items: ['5 篇包 19.99 元，按篇扣次', '月付 39.90 元（1M token）'],
    meta: '另有 59.90 元（10M token）· 不自动续费',
  },
  paper_bundle_5: {
    kicker: '解锁五篇',
    title: '19.99 元\n解锁五篇',
    sub: '按篇扣次 · 单篇均价 4.0 元',
    cta: '支付 19.99 元',
    hint: '不限期用完 · 导出保留 30 天',
    items: ['单篇 4.99 元，改一篇扣一次', '月付 39.90 元（1M token）'],
    meta: '另有 59.90 元（10M token）· 不自动续费',
  },
  monthly_all: {
    kicker: '解锁一个月',
    title: '39.90 元\n这一月不限篇',
    sub: '1M token ≈ 65 万字 · 额度当月有效',
    cta: '支付 39.90 元',
    hint: '到期不续费 · 需要时再手动买',
    items: ['单篇 4.99 元，只改一篇', '专业版 59.90 元（10M token）'],
    meta: '额度当月有效，不跨月累计',
  },
  monthly_pro: {
    kicker: '解锁专业版',
    title: '59.90 元\n这一月不限篇',
    sub: '10M token ≈ 650 万字 · 适合团队批量改稿',
    cta: '支付 59.90 元',
    hint: '到期不续费 · 需要时再手动买',
    items: ['月度版 39.90 元（1M token）', '单篇 4.99 元，只改一篇'],
    meta: '额度当月有效，不跨月累计',
  },
};

export function currentProduct() {
  try {
    const v = sessionStorage.getItem('sm_v15_product');
    if (v && PRODUCT_COPY[v]) return v;
  } catch (e) { /* 隐私模式 */ }
  return 'paper_once';
}

export function productCopy(id) {
  return PRODUCT_COPY[id] || PRODUCT_COPY.paper_once;
}

const PRODUCT_DEFAULT = 'paper_once';
const METHOD = 'alipay';
const POLL_MS = 3000;
const GIVE_UP_MS = 5 * 60 * 1000;
const KEY = 'sm_v15_order';
const PAID = 'sm_v15_paid';

export function lastOrder() {
  try {
    const paid = JSON.parse(sessionStorage.getItem(PAID) || 'null');
    if (paid && paid.order) return paid;
    return JSON.parse(sessionStorage.getItem(KEY) || 'null');
  } catch (e) { return null; }
}

function token() {
  try { return localStorage.getItem('sm_token') || ''; } catch (e) { return ''; }
}

function note(root, text, kind) {
  let n = root.querySelector('.v15-note');
  if (!n) {
    n = document.createElement('div');
    n.className = 'v15-note';
    root.appendChild(n);
  }
  n.textContent = text || '';
  n.classList.toggle('is-on', !!text);
  n.classList.toggle('is-bad', kind === 'bad');
  return n;
}

/** 把新标签打开失败的情况兜住：返回是否成功唤起 */
function openPay(url) {
  const w = window.open(url, '_blank', 'noopener');
  return !!w;
}

export function wirePay(root) {
  const cta = root.querySelector('.v15-cta');
  if (!cta || cta.dataset.payWired === '1') return;
  cta.dataset.payWired = '1';

  const st = { order: null, url: null, timer: 0, started: 0, disabled: false };

  // 支付开关在服务端（PAYMENT_ENABLED）。开着的时候这个请求没人注意；
  // 关着的时候不能再让按钮看着像能付 —— 点下去才报「支付还没开放」是骗点击。
  queueMicrotask(() => {
    paymentApi.listPackages().then((res) => {
      if (!root.isConnected || !res) return;
      if (res.payment_enabled !== false) return;
      st.disabled = true;
      cta.classList.add('is-off');
      cta.dataset.payDisabled = '1';
      const label = cta.querySelector('.v15-cta-text') || cta;
      label.textContent = '支付暂未开放';
      note(root, '支付还没开放 · 稿子先存着，开了就能直接付', '');
    }).catch(() => { /* 读不到目录就按可付处理，点下去仍会拿到准确报错 */ });
  });

  // 跨屏回来还在同一笔下：订单号存在 sessionStorage，
  // 付款仍在进行时切走再回来不能再下一单（会变成两张待支付）。
  const saved = lastOrder();
  if (saved && saved.order && Date.now() - saved.at < GIVE_UP_MS) {
    st.order = saved.order;
    st.url = saved.url;
    st.started = saved.at;
    note(root, '这笔还没付 · 点按钮回到支付页', '');
  }

  const stop = () => { if (st.timer) { clearInterval(st.timer); st.timer = 0; } };

  const poll = async () => {
    try {
      const s = await paymentApi.getOrderStatus(st.order);
      if (s && s.status === 'paid') {
        stop();
        try {
          sessionStorage.removeItem(KEY);
          sessionStorage.setItem(PAID, JSON.stringify({ order: st.order, at: Date.now() }));
        } catch (e) {}
        note(root, '已付 · 正在打开你的这一篇', '');
        setTimeout(() => hardGo('#order'), 600);
        return;
      }
      if (s && (s.status === 'failed' || s.status === 'expired' || s.status === 'cancelled')) {
        stop();
        st.order = null;
        try { sessionStorage.removeItem(KEY); } catch (e) {}
        note(root, '这一单没付成，点按钮可以重新开一张', 'bad');
        return;
      }
      if (Date.now() - st.started > GIVE_UP_MS) {
        stop();
        note(root, '等了 5 分钟还没收到付款，点按钮可以继续这笔订单', 'bad');
      }
    } catch (e) {
      // 轮询失败不改口，等下一轮；真正失败在下面 handle() 里说
    }
  };

  // 从别的屏回来时把轮询接上（不新开订单）
  if (st.order && st.url) {
    stop();
    st.timer = setInterval(poll, POLL_MS);
  }

  const go = async (e) => {
    e.preventDefault();
    if (st.disabled) {
      note(root, '支付还没开放 · 稿子先存着，开了就能直接付', '');
      return;
    }
    if (!token()) {
      // 没登录就不该看到「已解锁」那一屏，直接回工作台走登录
      note(root, '先登录 · 登录后回到这一篇', '');
      setTimeout(() => hardGo('#workspace'), 500);
      return;
    }
    if (st.order) {
      // 已有待支付订单：只重开支付页，不再下一单
      if (!openPay(st.url)) note(root, '支付页被拦住了 · 点按钮再开一次', 'bad');
      return;
    }
    cta.setAttribute('aria-busy', 'true');
    note(root, '正在开支付页…', '');
    try {
      const r = await paymentApi.createOrder(currentProduct() || PRODUCT_DEFAULT, METHOD);
      st.order = r.order_no;
      st.url = r.pay_url;
      st.started = Date.now();
      try { sessionStorage.setItem(KEY, JSON.stringify({ order: st.order, url: st.url, at: st.started })); } catch (e) {}
      const ok = openPay(r.pay_url);
      note(
        root,
        ok ? '支付页已打开 · 付完这页会自动解锁' : '支付页被拦住了 · 点按钮再开一次',
        ok ? '' : 'bad',
      );
      stop();
      st.timer = setInterval(poll, POLL_MS);
      setTimeout(poll, 1200);
    } catch (err) {
      const h = humanizeError(err);
      const n = note(root, h.title + ' · ' + h.advice, 'bad');
      n.dataset.raw = h.raw || '';
      st.order = null;
    } finally {
      cta.removeAttribute('aria-busy');
    }
  };

  cta.addEventListener('click', go, true);

  // 离开这一屏就停轮询
  const guard = setInterval(() => {
    if (!root.isConnected || !root.classList.contains('active')) {
      stop();
      clearInterval(guard);
    }
  }, 500);
}
