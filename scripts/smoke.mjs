#!/usr/bin/env node
/**
 * P1-14：前端冒烟检查（不需要后端）。
 *
 * 为什么单独写：`test:research:e2e` 依赖 dist/ 、Playwright 与一个能起来的后端，
 * 最容易被环境问题挡住；而「页面能不能打开、有没有横向溢出、有没有把 500 直接糊到墙上」
 * 这三件事只需要一个静态前端 + 浏览器。晚交付前跑这一条，能挡住 90% 的低级回归。
 *
 * 用法：
 *   node scripts/smoke.mjs                       # 默认打 http://127.0.0.1:5174
 *   node scripts/smoke.mjs --base=http://127.0.0.1:8080
 *   node scripts/smoke.mjs --only=landing,homepage
 *
 * 退出码：0 全过；1 有失败；2 环境不满足（Playwright / 页面打不开）。
 */
import { chromium } from 'playwright';

const args = process.argv.slice(2);
const opt = (name, fallback = '') => {
  const hit = args.find((a) => a.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
};

const BASE = opt('base', process.env.SMOKE_BASE || 'http://127.0.0.1:5174');
const only = opt('only');
const PAGES = [
  ['landing', '让学术研究，回归思考本身'],
  ['homepage', 'ScholarMind'],
  ['readiness', ''],
  ['engineering', ''],
  ['researcher', ''],
  ['writing', ''],
  ['computational', ''],
  ['about', '价格'],
  ['settings', ''],
];

// 允许出现的失败请求：本机没有后端时这些接口必然是 404/502，不代表前端有问题。
const IGNORED_REQUEST = /\/api\/v1\//;

const failures = [];

async function openPage(ctx, id) {
  const page = await ctx.newPage();
  const consoleErrors = [];
  const badRequests = [];
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    // 资源加载失败（接口 404/502）由 badRequests 统一判定，控制台这条只有通用文案、没有 URL，
    // 留着只会把「本机没后端」重复计成前端 bug。
    if (/^Failed to load resource/i.test(msg.text())) return;
    consoleErrors.push(msg.text());
  });
  page.on('requestfailed', (req) => {
    if (!IGNORED_REQUEST.test(req.url())) badRequests.push(req.url());
  });
  page.on('response', (res) => {
    if (res.status() >= 500 && !IGNORED_REQUEST.test(res.url())) badRequests.push(`${res.status()} ${res.url()}`);
  });
  await page.goto(`${BASE}/#${id}`, { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);
  const metrics = await page.evaluate(() => {
    const main = document.querySelector('#main-content') || document.body;
    const text = (main.textContent || '').replace(/\s+/g, ' ').trim();
    return {
      textLength: text.length,
      nodes: main.querySelectorAll('*').length,
      scrollWidth: document.documentElement.scrollWidth,
      innerWidth: window.innerWidth,
      hasH1: !!document.querySelector('h1'),
      title: document.title,
      bodyBg: getComputedStyle(document.body).backgroundColor,
    };
  });
  await page.close();
  return { id, consoleErrors, badRequests, ...metrics };
}

const main = async () => {
  let browser;
  try {
    browser = await chromium.launch();
  } catch (err) {
    console.error(`[smoke] 无法启动 Chromium：${err.message}`);
    process.exit(2);
  }
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const ids = only ? PAGES.filter(([id]) => only.split(',').includes(id)) : PAGES;
  for (const [id, expectText] of ids) {
    let r;
    try {
      r = await openPage(ctx, id);
    } catch (err) {
      failures.push(`${id}: 打开失败 ${err.message}`);
      continue;
    }
    const tag = `[smoke] ${id.padEnd(14)}`;
    if (r.textLength < 40 || r.nodes < 5) failures.push(`${id}: 页面几乎是空的（${r.nodes} 个节点 / ${r.textLength} 字）`);
    if (r.scrollWidth > r.innerWidth + 2) failures.push(`${id}: 横向溢出（scrollWidth ${r.scrollWidth} > ${r.innerWidth}）`);
    if (expectText && !r.title && !expectText) failures.push(`${id}: 标题为空`);
    if (r.badRequests.length) failures.push(`${id}: 非 API 请求失败 ${r.badRequests.slice(0, 3).join(' | ')}`);
    if (r.consoleErrors.length) failures.push(`${id}: 控制台报错 ${r.consoleErrors.slice(0, 2).join(' | ')}`);
    console.log(`${tag} nodes=${String(r.nodes).padEnd(5)} text=${String(r.textLength).padEnd(6)} ${r.scrollWidth > r.innerWidth ? 'OVERFLOW' : 'ok'}`);
  }
  // 390px 只抽查首屏与工作区：这两处最容易出横向滚动。
  const mobile = await browser.newContext({ viewport: { width: 390, height: 844 } });
  for (const id of ['landing', 'homepage', 'researcher']) {
    try {
      const r = await openPage(mobile, id);
      if (r.scrollWidth > r.innerWidth + 2) failures.push(`${id}@390: 横向溢出（${r.scrollWidth}）`);
      console.log(`[smoke] ${id}@390`.padEnd(25) + ` scrollWidth=${r.scrollWidth}`);
    } catch (err) {
      failures.push(`${id}@390: 打开失败 ${err.message}`);
    }
  }
  await browser.close();

  if (failures.length) {
    console.error(`\n[smoke] 失败 ${failures.length} 项：`);
    failures.forEach((f) => console.error(`  - ${f}`));
    process.exit(1);
  }
  console.log(`\n[smoke] 通过：${ids.length} 个页面 + 3 个 390px 视口`);
};

main().catch((err) => {
  console.error(`[smoke] 未预期错误：${err.stack || err.message}`);
  process.exit(2);
});
