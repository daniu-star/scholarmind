// Re-verify prototype: desktop 10 screens, narrow branch, interaction chain.
const { chromium } = require('playwright');
const path = require('path');
const fs = require('fs');

const URL = 'file:///' + path.resolve('tmp/v15/proto/index.html').replace(/\\/g, '/');
const OUT = 'tmp/v15/proto-shots';

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const errs = [];

  // ---- 桌面 ----
  const page = await browser.newPage({ viewport: { width: 1520, height: 1100 }, deviceScaleFactor: 2 });
  page.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  page.on('pageerror', e => errs.push('pageerror: ' + e.message));
  await page.goto(URL + '#00');
  await page.waitForTimeout(600);

  const click = (k) => page.evaluate(k => {
    const b = [...document.querySelectorAll('#nav button')].find(x => x.dataset.k === k);
    if (b) b.click();
  }, k);

  for (const k of ['00','01','02','03','04','05','06','07','08','09']) {
    await click(k);
    await page.waitForTimeout(k === '02' ? 900 : 560);
    await page.locator('#stage').screenshot({ path: `${OUT}/p${k}.png` });
  }

  // 交互链路：00 → 点第一行 → 02 → 自动 03 → 点批注 → 04
  await click('00'); await page.waitForTimeout(400);
  await page.locator('.row').first().click(); await page.waitForTimeout(360);
  const h1 = await page.evaluate(() => location.hash);
  await page.waitForTimeout(2500);
  const h2 = await page.evaluate(() => location.hash);
  await page.locator('.find-item').first().click(); await page.waitForTimeout(380);
  const h3 = await page.evaluate(() => location.hash);

  // 07 → 上传 → 01
  await click('07'); await page.waitForTimeout(360);
  await page.locator('.screen[data-screen="07"] .cta').click(); await page.waitForTimeout(360);
  const h4 = await page.evaluate(() => location.hash);

  // 键盘
  await click('01'); await page.waitForTimeout(300);
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(360);
  const h5 = await page.evaluate(() => location.hash);

  // 首屏真实体积（file:// 下 transferSize 为 0，用 encodeBodySize 兜底）
  const assets = [];
  for (const f of fs.readdirSync('tmp/v15/proto/assets')) {
    assets.push({ n: f, kb: Math.round(fs.statSync('tmp/v15/proto/assets/' + f).size / 1024) });
  }

  // ---- 窄屏 390 ----
  const mob = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  mob.on('pageerror', e => errs.push('mob pageerror: ' + e.message));
  await mob.goto(URL);
  await mob.waitForTimeout(700);
  await mob.screenshot({ path: `${OUT}/mob-1.png` });
  await mob.locator('#mob .tap b[data-mv="1"]').click({ position: { x: 40, y: 200 } });
  await mob.waitForTimeout(450);
  await mob.screenshot({ path: `${OUT}/mob-2.png` });
  const cap = await mob.locator('#mobcap').textContent();
  const mobVisible = await mob.evaluate(() => getComputedStyle(document.getElementById('mob')).display);

  // ---- 平板 820 ----
  const tab = await browser.newPage({ viewport: { width: 820, height: 1180 } });
  await tab.goto(URL + '#01'); await tab.waitForTimeout(700);
  await tab.screenshot({ path: `${OUT}/tab.png` });

  console.log(JSON.stringify({
    chain: { rowTo: h1, autoTo: h2, findTo: h3, emptyCtaTo: h4, keyRight: h5 },
    cap, mobVisible, errors: errs,
    assetsKb: assets.reduce((a,b)=>a+b.kb,0), assets
  }, null, 1));

  await browser.close();
})();
