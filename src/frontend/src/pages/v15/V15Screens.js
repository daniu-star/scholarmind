/**
 * V15 · 列表/校样类屏
 * 逐像素复刻 Ardot：
 *   32:12 批注总览 / 36:12 诊断中 / 32:24 逐条采纳 / 32:36 证据回链
 * 结构：底图 + 眉标 + 96px 标题 + 三行（或校样纸 + 右栏批注）+ 页脚。
 * 尺寸/间距全部来自 Ardot 节点属性，CSS 里按 1440×1024 的比例换算。
 */

import { bindUnmount, mountMotion } from '../../utils/v15Motion.js';
import { bindLiveProgress, currentTaskId, pendingUpload } from './v15Live.js';
import { bindReview, bindAdopt, bindEvidence } from './v15Findings.js';
import { wireUpload } from './v15Upload.js';
import { wireExport } from './v15Export.js';
import { wireUndo, lastApply } from './v15Undo.js';
import { wireAdoptActions } from './v15Adopt.js';
import { wirePay, lastOrder, currentProduct, productCopy } from './v15Pay.js';

const SERIF = '"Noto Serif SC v15", "Noto Serif SC", "Source Han Serif SC", "Songti SC", STSong, SimSun, serif';

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

/** 底图 + 眉标 + 标题 + 页脚的公共骨架 */
function shell({ page, plate, kicker, title, meta, folio, cta, sub, hint, items, loose }) {
  const root = el('div', 'page active v15-scr ' + page);
  if (plate) root.dataset.plate = plate;
  root.appendChild(el('div', 'v15-plate'));
  root.appendChild(el('div', 'v15-kicker', kicker));
  const h = el('div', 'v15-title' + (loose ? ' is-loose' : ''), title);
  root.appendChild(h);

  if (sub) root.appendChild(el('div', 'v15-sub', sub));

  if (cta) {
    const a = el('a', 'v15-cta' + (cta.left ? ' is-left' : ''), cta.text);
    a.href = cta.href;
    if (cta.upload) a.dataset.v15Upload = '1';
    if (cta.export) a.dataset.v15Export = cta.export === 'pdf' ? 'pdf' : '1';
    root.appendChild(a);
  }

  if (hint) {
    const s = el('div', 'v15-hint', hint);
    if (cta && cta.left) s.classList.add('is-left');
    root.appendChild(s);
  }

  if (items) {
    const box = el('div', 'v15-items');
    items.forEach((t) => box.appendChild(el('div', 'v15-item', t)));
    root.appendChild(box);
  }

  root.appendChild(el('div', 'v15-meta', meta));
  root.appendChild(el('div', 'v15-folio', folio));

  // 入场与视差：结束时必然回到设计稿坐标，不影响逐像素对齐
  queueMicrotask(() => { mountMotion(root); bindUnmount(root); wireUpload(root); });
  return root;
}

/** 三行：序号 + 一句批注 */
function rows(root, items) {
  items.forEach(([num, text, href]) => {
    const a = el('a', 'v15-row');
    a.href = href || '#review-overview';
    a.appendChild(el('span', 'v15-row-num', num));
    a.appendChild(el('span', 'v15-row-text', text));
    root.appendChild(a);
  });
}

/** 校样纸：880×340，行距 44px，行高 24px */
function sheet(root, lines, rotation) {
  const s = el('div', 'v15-sheet');
  if (rotation) s.style.transform = 'rotate(' + rotation + 'deg)';
  lines.forEach(([top, text, marked]) => {
    const p = el('div', 'v15-line' + (marked ? ' is-mark' : ''), text);
    p.style.top = top + '%';
    s.appendChild(p);
  });
  root.appendChild(s);
  return s;
}

/** 一条右栏批注：heading + body，可选引导线 */
function ann(root, { top, heading, body, leadTop }) {
  const box = el('div', 'v15-ann');
  box.style.top = top + '%';
  if (heading) box.appendChild(el('span', 'v15-ann-k', heading));
  // 正文用 span 包起来：真实批注可能三四百字，需要能按行数截断
  box.appendChild(el('span', 'v15-ann-body', body));
  root.appendChild(box);
  if (leadTop != null) {
    const lead = el('div', 'v15-lead');
    lead.style.top = leadTop + '%';
    root.appendChild(lead);
  }
}

/* ---------------------------------------------------------------- 32:12 */
export function V15Review() {
  const root = shell({
    page: 'v15-l2',
    kicker: '批注总览',
    title: '顺着行号找',
    meta: '共 41 条批注 · 已采纳 3 条 · 剩 38 条',
    folio: '002 / 意見',
  });
  rows(root, [
    ['第 41 行', '效应量 0.08 写成显著相关', '#adopt'],
    ['第 12 行', '低流动表述缺少数字线', '#adopt'],
    ['第 67 行', '引文用词与原件页 1362 有出入', '#evidence'],
  ]);
  queueMicrotask(() => bindReview(root, currentTaskId()));
  return root;
}

/* ---------------------------------------------------------------- 36:12 */
export function V15Diagnosing() {
  const root = shell({
    page: 'v15-diag',
    kicker: '诊断中',
    title: '正在逐行跑批注',
    meta: '共 18,412 字 · 约 3 分钟 · 离开不中断',
    folio: '002 / 意見',
  });
  rows(root, [
    ['01', '读取全文与行号　　已完成', '#review-overview'],
    ['02', '逐段生成批注　　进行中', '#review-overview'],
    ['03', '回链原始文献页码　　排队中', '#review-overview'],
  ]);
  const track = el('div', 'v15-track');
  track.appendChild(el('span', 'v15-fill'));
  root.appendChild(track);

  // 有真实 taskId 就订阅事件流，进度由后端任务驱动；没有才退回原型节奏
  const taskId = currentTaskId();
  const pending = pendingUpload();
  if (taskId) {
    root.classList.add('is-live');
    queueMicrotask(() => {
      const off = bindLiveProgress(root, taskId);
      const t = window.setInterval(() => {
        if (!document.body.contains(root)) { window.clearInterval(t); off(); }
      }, 400);
    });
  } else if (pending) {
    // 文件已选、任务还没受理：先给「正在上传」的真实反馈，受理后再接事件流
    root.classList.add('is-live', 'is-uploading');
    queueMicrotask(() => {
      const rowsNow = [...root.querySelectorAll('.v15-row')];
      const labels = ['读取原稿与行号', '生成批注', '回链原始文献页码'];
      rowsNow.forEach((r, i) => {
        r.querySelector('.v15-row-t')?.replaceChildren(document.createTextNode(`${i + 1 < 10 ? '0' + (i + 1) : i + 1} ${labels[i]}　　排队中`));
        r.classList.remove('is-done', 'is-run');
      });
      const tEl = root.querySelector('.v15-title');
      if (tEl) tEl.textContent = `正在上传\n${String(pending.name || '稿件').slice(0, 14)}`;
      const mEl = root.querySelector('.v15-meta');
      if (mEl) mEl.textContent = '校验格式 · 读取行号 · 送进诊断，通常 3 秒内开始';

      let off = null;
      const start = (id) => {
        if (off || !id) return;
        root.classList.remove('is-uploading');
        off = bindLiveProgress(root, id);
      };
      const onTask = (e) => start(e.detail?.taskId);
      const onFail = (e) => {
        const note = root.querySelector('.v15-note') || (() => {
          const n = el('p', 'v15-note'); root.appendChild(n); return n;
        })();
        const d = e.detail || {};
        const head = d.title || '这次没成';
        const tail = d.advice || '回工作台再试一次';
        note.textContent = `${head}。${tail}`;
        note.classList.add('is-on');
        const tEl = root.querySelector('.v15-title');
        if (tEl) tEl.textContent = `${head}\\n${tail.split('，')[0]}`;
        window.setTimeout(() => { hardGo('#workspace'); }, 2400);
      };
      window.addEventListener('v15-task', onTask);
      window.addEventListener('v15-upload-fail', onFail);
      const t = window.setInterval(() => {
        if (!document.body.contains(root)) {
          window.clearInterval(t);
          window.removeEventListener('v15-task', onTask);
          window.removeEventListener('v15-upload-fail', onFail);
          if (off) off();
        }
      }, 400);
    });
  } else {
    window.setTimeout(() => {
      if (document.body.contains(root) && root.classList.contains('active')) {
        window.location.hash = '#review-overview';
      }
    }, 2800);
  }
  return root;
}

/* ---------------------------------------------------------------- 32:24 */
export function V15Adopt() {
  const root = shell({
    page: 'v15-adopt',
    kicker: '逐条采纳',
    title: '改完回原行',
    meta: '第 41 行 · 已采纳 3 条 · 剩 38 条',
    folio: '003 / 採用',
    cta: { text: '下一条批注 →', href: '#evidence' },
  });

  sheet(
    root,
    [
      [7.94, '样本覆三省十二城，有效问卷 1,420 份。', false],
      [20.88, '控制学历与工龄后，弱关系路径呈正向趋势。', false],
      [33.83, '但在高流动行业组中，该项系数明显收窄。', false],
      [46.77, '弱关系与起薪呈显著相关（效应量 0.08）。', true],
      [59.71, '因此前文关于跨层跳槽的推论需要加上边界。', false],
      [72.65, '下节将按行业流动率分组，重估交互项。', false],
    ],
    -0.8
  );

  ann(root, {
    top: 58.79,
    heading: '第 41 行 · 边界提示',
    body: '此处补一句行业条件，免得与第 42 行冲突',
    leadTop: 59.57,
  });
  ann(root, {
    top: 67.77,
    heading: '第 41 行 · 措辞过强',
    body: '效应量 0.08 不宜写显著相关，改弱相关',
    leadTop: 68.55,
  });
  queueMicrotask(() => {
    bindAdopt(root, currentTaskId());
    wireAdoptActions(root);
  });
  return root;
}

/* ---------------------------------------------------------------- 32:36 */
export function V15Evidence() {
  const root = shell({
    page: 'v15-evidence',
    kicker: '证据回链',
    title: '翻出底本核',
    meta: '已回链底本 · Granovetter 1973',
    folio: '004 / 出處',
    cta: { text: '看导出版本 →', href: '#export' },
  });

  sheet(
    root,
    [
      [12.65, '既有研究多把弱关系直接等同于内推机会。', false],
      [25.59, '这一用法在中文转引中常被默认放大。', false],
      [38.53, '原文称弱关系直接带来求职内推。', true],
      [51.47, '本文后续测量沿用这一操作定义。', false],
    ],
    -0.6
  );

  // 设计稿这一屏只有一段批注正文，没有小标题
  ann(root, {
    top: 66.21,
    body: '原文用词 information，未提内推（页 1362）',
    leadTop: 65.82,
  });
  queueMicrotask(() => {
    bindEvidence(root, currentTaskId());
    if (lastApply()) {
      const a = document.createElement('a');
      a.className = 'v15-export-alt v15-undo-alt';
      a.href = '#evidence';
      a.dataset.v15Undo = '1';
      a.textContent = '撤销刚才的采纳';
      root.appendChild(a);
    }
    wireUndo(root);
  });
  return root;
}

/* ---------------------------------------------------------------- 32:48 */
export function V15Export() {
  const root = shell({
    page: 'v15-export',
    kicker: '导出版本',
    title: '带批注出稿',
    meta: '原样版式，不套期刊模板 · 保留 30 天',
    folio: '005 / 匯出',
    cta: { text: '导出 Word →', href: '#export', export: true },
  });

  // PDF 入口放在 CTA 下方一行：不挤动标题、纸页与页脚，只是多一条更小的选择。
  const pdf = document.createElement('a');
  pdf.className = 'v15-export-alt';
  pdf.href = '#export';
  pdf.dataset.v15Export = 'pdf';
  pdf.textContent = '或导出 PDF · 带校样框';
  root.appendChild(pdf);

  queueMicrotask(() => wireExport(root));

  const s = el('div', 'v15-sheet v15-sheet--wide');
  s.style.transform = 'rotate(-0.7deg)';
  s.appendChild(el('div', 'v15-sheet-bar'));

  [
    ['13.53', 'Word 修订　保留修订红线与批注', false],
    ['26.47', '批注随文　页边批注按行号排好', false],
    ['39.41', '原样版式　不套期刊模板，可直接投', true],
  ].forEach(([top, text, marked]) => {
    const p = el('div', 'v15-line' + (marked ? ' is-mark' : ''), text);
    p.style.top = top + '%';
    s.appendChild(p);
  });

  s.appendChild(el('div', 'v15-sheet-tag', 'WORD 修订 · 留痕保留'));
  const proof = el('div', 'v15-sheet-proof');
  proof.appendChild(el('span', null, '校样 03/12'));
  s.appendChild(proof);

  root.appendChild(s);
  wireExport(root);
  return root;
}

/* ---------------------------------------------------------------- 38:1 */
export function V15Empty() {
  const root = shell({
    page: 'v15-empty',
    kicker: '空态',
    title: '还没有稿件',
    sub: 'Word 或 PDF · 单篇 3 万字内 · 约 3 分钟',
    cta: { text: '上传第一篇稿件', href: '#homepage', left: true, upload: true },
    hint: '约 3 分钟出批注，导出保留 30 天',
    meta: '单篇 4.99 元 · 原样导出，不套期刊模板',
    folio: '002 / 意見',
  });
  return root;
}

/* ---------------------------------------------------------------- 38:19 */
export function V15Paywall() {
  // 文案跟着定价页选的那一档换；没选过就是单篇（与设计稿一致）
  const copy = productCopy(currentProduct());
  const root = shell({
    page: 'v15-paywall',
    kicker: copy.kicker,
    title: copy.title,
    sub: copy.sub,
    cta: { text: copy.cta, href: '#order', left: true },
    hint: copy.hint,
    items: copy.items,
    meta: copy.meta,
    folio: '002 / 意見',
  });
  queueMicrotask(() => wirePay(root));
  return root;
}

/* ---------------------------------------------------------------- 38:31 */
export function V15Order() {
  // 订单号优先用真实那一笔（付款墙把单号写进 sessionStorage）
  const real = lastOrder();
  const root = shell({
    page: 'v15-order',
    kicker: '已付款',
    title: '单篇已解锁',
    sub: real && real.order ? '订单号 ' + real.order : '订单号 SP-2026-1211-0347',
    cta: { text: '查看诊断进度', href: '#diagnosing', left: true },
    hint: '约 3 分钟出结果，离开不中断',
    items: ['实付 4.99 元 · 单篇解锁', '稿件 18,412 字 · 保留 30 天'],
    meta: '不自动续费 · 原样导出，不套期刊模板',
    folio: '002 / 意見',
  });
  return root;
}
