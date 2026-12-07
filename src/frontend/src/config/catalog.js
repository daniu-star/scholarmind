// 价格展示的唯一入口。
//
// 事实源在后端：`src/backend/services/entitlement_service.py` 的 `PRODUCTS`
// （amount_cents 是权威值，`GET /api/v1/payment/packages` 负责换算成字符串）。
// 前端只保留「怎么展示」——分档文案、权益清单、周期后缀——不再各自写死金额。
//
// 为什么要这样：About 与 Pricing 两份价格表曾经各写一套（¥39.9 / ¥39.9/30天），
// 后端改价时只改一处就会出现两个页面互相打脸。这里把金额收敛成一个来源，
// 页面只负责把返回的数字套进自己的版式。

import { paymentApi } from '../services/paymentApi.js';

//: 后端不可达时的兜底值。**必须与后端 PRODUCTS 一致**，由后端测试
//: `test_payment_catalog.py` 保证；改价时两边一起改，或只改后端并让
//: 这个兜底过期——但不要只改一处而不改另一处。
export const FALLBACK_PRICES = {
  paper_once: 4.99,
  paper_bundle_5: 19.99,
  monthly_all: 39.9,
  monthly_pro: 59.9,
};

let cache = null;

/** 金额格式化：去掉无意义的尾零（39.90 → 39.9，4.99 保持两位）。 */
export function formatAmount(value) {
  const num = Number(value);
  if (!Number.isFinite(num)) return '--';
  return String(Number(num.toFixed(2)));
}

function suffixOf(id) {
  return String(id).startsWith('monthly_') ? '/30天' : '';
}

/** 兜底展示文案（后端未响应时用，保证页面不空）。 */
export function fallbackPriceText(id) {
  const amount = FALLBACK_PRICES[id];
  if (amount === undefined) return '--';
  return `¥${formatAmount(amount)}${suffixOf(id)}`;
}

/**
 * 读取后端目录。失败时返回兜底值，绝不抛错——价格页不该因为网络问题白屏。
 * @returns {Promise<Record<string, {price: string, name: string}>>}
 */
export async function loadPlanPrices() {
  if (cache) return cache;
  const prices = {};
  Object.keys(FALLBACK_PRICES).forEach((id) => {
    prices[id] = { price: fallbackPriceText(id), name: '' };
  });
  try {
    const data = await paymentApi.getPackages();
    (data?.packages || []).forEach((pkg) => {
      if (!pkg || !pkg.id) return;
      const amount = pkg.price !== undefined ? pkg.price : pkg.amount_cents / 100;
      prices[pkg.id] = {
        price: `¥${formatAmount(amount)}${suffixOf(pkg.id)}`,
        name: pkg.name || '',
      };
    });
  } catch (err) {
    // 静默降级：兜底值已经就位，控制台留一条便于排查
    console.warn('[catalog] 读取后端价格失败，使用兜底值', err);
  }
  cache = prices;
  return prices;
}

/** 供测试或退出登录后重置缓存。 */
export function resetPlanPriceCache() {
  cache = null;
}
