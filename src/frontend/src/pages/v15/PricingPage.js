/**
 * V15 · 定价（pricing）
 *
 * 1440 × 1024，沿用校样室那一套：
 *   kicker 13px Inter ls 3.2  #EB9E84  @ (120, 250)
 *   title  96px Noto Serif SC Bold ls 6px @ (112, 290)
 *   四档横排，靠 2px 米线分隔（没有卡片、没有边框、没有底色块）
 *   meta   14px Noto Serif SC #DBCCB3 55%  @ (120, 916)
 *   folio  11px Inter #DBCCB3 55%        @ (1232, 916)
 *
 * 价格全部来自后端 /api/v1/payment/packages（paper_once 499 / paper_bundle_5 1999 /
 * monthly_all 3990 / monthly_pro 5990，单位分），拉不到时用同一组静态值兜底，
 * 不允许出现和真实 SKU 对不上的数字（V7 那次把 4.99 写成 49 的教训）。
 */
import { createElement } from '../../utils/dom.js';
import { mountTopNav } from '../../utils/v15Nav.js';
import { bindUnmount, mountMotion, hardGo } from '../../utils/v15Motion.js';
import { paymentApi } from '../../services/paymentApi.js';

const KICKER = '按篇买';
const TITLE = '四种买法';
const META = '1M token ≈ 65 万字 · 额度当月有效 · 不自动续费';
const FOLIO = '006 / 定價';

// 与后端 PRODUCTS 一一对应（src/backend/services/entitlement_service.py）
const TIERS = [
  {
    id: 'paper_once', name: '单篇', price: '4.99', unit: '元 / 篇', hot: true,
    lines: ['41 条逐行批注', 'Word 修订 · PDF 校样', '导出保留 30 天'],
    cta: '买这一篇 →',
  },
  {
    id: 'paper_bundle_5', name: '进阶包', price: '19.99', unit: '元 / 5 篇', hot: false,
    lines: ['按篇扣次，不限期', '单篇均价 4.0 元', '适合一个月改几篇'],
    cta: '买五篇 →',
  },
  {
    id: 'monthly_all', name: '月度', price: '39.90', unit: '元 / 月 · 1M token', hot: false,
    lines: ['不限篇数，按字数计量', '额度当月有效', '到期不续费，手动再买'],
    cta: '买一个月 →',
  },
  {
    id: 'monthly_pro', name: '专业', price: '59.90', unit: '元 / 月 · 10M token', hot: false,
    lines: ['同一套批注，十倍额度', '适合团队批量改稿', '到期不续费，手动再买'],
    cta: '买专业版 →',
  },
];

const COLS = 4;
const COL_W = 264;   // 264 × 4 + 24 × 3 = 1128，起点 120、终点 1248
const COL_GAP = 24;

function fmtPrice(cents, fallback) {
  const n = Number(cents);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return (n / 100).toFixed(2).replace(/\.00$/, '.00');
}

export function V15Pricing() {
  const page = createElement('div', { className: 'page active v15-pr' });

  const cols = TIERS.map((t, i) => {
    const x = 120 + i * (COL_W + COL_GAP);
    return `
      <a class="v15-pr-col${t.hot ? ' is-hot' : ''}" href="#paywall"
         data-product="${t.id}" style="left:${(x / 1440) * 100}vw; width:${(COL_W / 1440) * 100}vw">
        <span class="v15-pr-name">${t.name}</span>
        <span class="v15-pr-price" data-price="${t.id}">${t.price}</span>
        <span class="v15-pr-unit">${t.unit}</span>
        <span class="v15-pr-rule" aria-hidden="true"></span>
        ${t.lines.map((l) => `<span class="v15-pr-line">${l}</span>`).join('')}
        <span class="v15-pr-cta">${t.cta}</span>
      </a>`;
  }).join('');

  page.innerHTML = `
    <div class="v15-pr-plate" role="presentation"></div>
    <div class="v15-pr-scrim" role="presentation"></div>

    <p class="v15-pr-kicker">${KICKER}</p>
    <h1 class="v15-pr-title">${TITLE}</h1>

    ${cols}

    <p class="v15-pr-meta">${META}</p>
    <p class="v15-pr-folio">${FOLIO}</p>
  `;

  mountMotion(page);
  bindUnmount(page);
  mountTopNav(page);

  // 点某一档：记下这一档，付款墙据此改文案与下单产品
  page.addEventListener('click', (ev) => {
    const col = ev.target.closest && ev.target.closest('.v15-pr-col');
    if (!col) return;
    ev.preventDefault();
    try {
      sessionStorage.setItem('sm_v15_product', col.dataset.product || 'paper_once');
    } catch { /* 隐私模式 */ }
    hardGo('#paywall');
  });

  // 真实价格：拉到了就覆盖，拉不到保留兜底值
  queueMicrotask(() => bindPrices(page));

  return page;
}

async function bindPrices(root) {
  try {
    const res = await paymentApi.listPackages();
    if (!root.isConnected || !res) return;
    const list = res.packages || res.items || [];
    list.forEach((p) => {
      const el = root.querySelector(`[data-price="${p.id}"]`);
      if (el) el.textContent = fmtPrice(p.amount_cents, el.textContent);
    });
  } catch { /* 保留兜底价 */ }
}

export default V15Pricing;
