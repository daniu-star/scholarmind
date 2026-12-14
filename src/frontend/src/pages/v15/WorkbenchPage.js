/**
 * V15 工作台 · 稿件列表
 *
 * 逐像素对应 Ardot frame 39:94（1440 × 1024）：
 *   39:95  plate     1440 × 1024  IMAGE
 *   39:96  kicker    13px Inter Regular  ls 3.2px  #EB9E84  @ (120, 250)  「工作台」
 *   39:97  title     96px Noto Serif SC Bold  ls 3px  lh 128%  @ (112, 290)  「稿件工作台」
 *   39:106 表头 未处理 11px Inter  ls 2.2px  #A9A392  @ (120, 552)
 *   39:107 表头 稿名   同上 @ (176, 552)
 *   39:108 表头 上次打开 同上 @ (980, 552)
 *   39:115 分隔线 1200 × 2  #EFE6D3  @ (120, 576)
 *   行 ×4（行距 72）：序号 12px Inter Medium ls 2px #9E4233 @120
 *                    稿名 19px Noto Serif SC      #F2EBDC 90% @176
 *                    时间 14px Inter             #A39687     @980
 *   39:104 meta  14px Noto Serif SC ls 0.8px #DBCCB3 55% @ (120, 916)
 *   39:105 folio 11px Inter ls 3px         #DBCCB3 55% @ (1232, 916)
 *
 * 设计稿里这张表没有卡片、没有边框、没有每一行的横线，
 * 只有表头下面一条 2px 的米色实线。行与行之间靠 72px 的节律。
 */
import { createElement } from '../../utils/dom.js';

const KICKER = '工作台';
const TITLE = '稿件工作台';
const HEADERS = ['未处理', '稿名', '上次打开'];
const FOLIO = '000 / 稿庫';

// 第 4 行是已导出态：序号变灰、稿名后跟「已导出」、整行不再强调
const ROWS = [
  { count: '38', title: '弱关系与求职：一个需要限定条件的结论', when: '刚才', state: 'open' },
  { count: '14', title: '县域医保报销比例与门诊流向', when: '昨天', state: 'open' },
  { count: '6', title: '平台骑手算法调度与工伤认定', when: '3 天前', state: 'open' },
  { count: '0', title: '夜间经济与社区噪声投诉分布', when: '上周', state: 'exported' },
];

import { bindUnmount, mountMotion } from '../../utils/v15Motion.js';
import { mountTopNav } from '../../utils/v15Nav.js';
import { bindWorkbench } from './v15Workbench.js';
import { wireUpload } from './v15Upload.js';

export function V15Workbench() {
  const page = createElement('div', { className: 'page active v15-wb' });

  const rows = ROWS.map((r) => `
    <a class="v15-wb-row" href="#diagnosing"${r.state === 'exported' ? ' data-state="exported"' : ''}>
      <span class="v15-wb-num">${r.count}</span>
      <span class="v15-wb-name">${r.title}${r.state === 'exported' ? '　　已导出' : ''}</span>
      <span class="v15-wb-when">${r.when}</span>
    </a>`).join('');

  page.innerHTML = `
    <div class="v15-wb-plate" role="presentation"></div>

    <p class="v15-wb-kicker">${KICKER}</p>
    <h1 class="v15-wb-title">${TITLE}</h1>

    <p class="v15-wb-head v15-wb-head-1">${HEADERS[0]}</p>
    <p class="v15-wb-head v15-wb-head-2">${HEADERS[1]}</p>
    <p class="v15-wb-head v15-wb-head-3">${HEADERS[2]}</p>
    <span class="v15-wb-rule" aria-hidden="true"></span>

    ${rows}

    <p class="v15-wb-meta">4 篇稿件 · 3 篇在改 · 导出保留 30 天</p>
    <p class="v15-wb-folio">${FOLIO}</p>
  `;

  // 入场与视差：结束时回到设计稿坐标
  mountMotion(page);
  bindUnmount(page);
  mountTopNav(page);
  wireUpload(page);

  // 真项目列表：没登录/没项目时换掉设计稿那四行假数据
  queueMicrotask(() => bindWorkbench(page));

  return page;
}

export default V15Workbench;
