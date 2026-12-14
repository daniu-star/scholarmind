/**
 * V15 首屏 · 灯下校样
 *
 * 与 Ardot 页「V15 · 编辑」首帧 frame 32:2 一一对应（1440 × 1024）：
 *   32:4  kicker   13px Inter Regular       @ (120, 286)  420 × 20
 *   32:5  朱砂方点  14 × 14 rect            @ ( 96, 322)
 *   32:6  title   126px Noto Serif SC Bold @ (112, 340)  820 × 190  单行
 *   32:7  sub      23px Noto Serif SC Reg. @ (120, 572)  560 × 36
 *   32:8  CTA     212 × 58                 @ (120, 648)
 *   32:11 CTA 文字 16px Noto Sans SC Medium
 *   32:9  meta     13px Inter               @ (120, 916)  620 × 20
 *   32:10 folio    11px Inter               @ (1228, 916) 116 × 20
 *
 * 设计稿只有这七个元素。导航、纸页、批注、三步、页脚都不存在 ——
 * 上一版把它们全补上了，那不是实现这个版面，是换了一个版面。
 *
 * 注意：router.js 的 renderCurrent 约定「页面组件返回一个 DOM 元素」
 * （它要直接写 newPage.style.opacity 做转场），返回 HTML 字符串会
 * 抛 TypeError: Cannot set properties of undefined。
 */
import { createElement } from '../utils/dom.js';

const KICKER = '按行号批注';
const TITLE = '批注落到行';
const SUB = 'Word 或 PDF · 3 万字内 · 约 3 分钟';
const CTA = '上传稿件';
const META = '单篇 4.99 元 · 原样导出，不套期刊模板';
const FOLIO = '001 / 試樣';

import { bindUnmount } from '../utils/v15Motion.js';
import { mountTopNav } from '../utils/v15Nav.js';
import { buildActs, bindActs } from './v15/ActSection.js';
import { wireUpload } from './v15/v15Upload.js';

export function LandingPage() {
  const page = createElement('div', { className: 'page active v15-page' });

  page.innerHTML = `
    <div class="v15-plate" role="presentation"></div>

    <p class="v15-kicker">${KICKER}</p>
    <span class="v15-seal" aria-hidden="true"></span>

    <h1 class="v15-title">${TITLE}</h1>

    <p class="v15-sub">${SUB}</p>

    <a class="v15-cta" href="#workspace" data-v15-upload>
      <span class="v15-cta-text">${CTA}</span>
    </a>

    <p class="v15-meta">${META}</p>
    <p class="v15-folio">${FOLIO}</p>
  `;

  // 首屏之下：同一份稿子的三段（原稿 → 批注 → 导出）
  const acts = buildActs();
  page.appendChild(acts);
  const offActs = bindActs(acts);
  wireUpload(page);

  // 设计稿没有导航，但链路需要出口（价格 / 关于 / 登录），放在 y≈48 的空白右上角
  mountTopNav(page);

  // 入场与视差：结束时回到设计稿坐标
  bindUnmount(page);

  // 页面被路由移除后，滚动监听与 rAF 要一起停
  const iv = window.setInterval(() => {
    if (!page.isConnected) {
      offActs();
      window.clearInterval(iv);
    }
  }, 400);

  return page;
}

export default LandingPage;
