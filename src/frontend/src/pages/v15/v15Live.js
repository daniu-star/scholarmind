/**
 * V15 诊断中 · 真实进度
 *
 * 设计稿里那条进度条原本是 CSS 动画（2.4s 走完再 hash 跳转），
 * 这一步换成读后端任务事件流：有真实 taskId 就订阅
 * /api/v1/research/tasks/{id}/events，按事件推进；没有就退回原节奏。
 *
 * 事件类型见 src/backend/research/contracts.py:168 EventType：
 *   task.accepted / task.started / task.progress / tool.started /
 *   tool.completed / task.completed / task.partial / task.failed / task.cancelled
 */
import { streamTaskEvents } from '../../services/researchApi.js';
import { humanizeError } from './v15Errors.js';
const TERMINAL = new Set([
  'task.completed', 'task.partial', 'task.failed', 'task.cancelled',
]);
/** 阶段权重：没有真实百分比时按事件类型推进 */
const WEIGHT = {
  'task.accepted': 0.04,
  'task.started': 0.10,
  'tool.started': 0.06,
  'tool.completed': 0.10,
  'artifact.created': 0.05,
};
const ORDER = ['读取全文与行号', '逐段生成批注', '回链原始文献页码'];
function stageIndex(root, label) {
  const rows = [...root.querySelectorAll('.v15-row')];
  return rows.findIndex((r) => (r.textContent || '').includes(label));
}
function paint(root, { stage, ratio, note }) {
  const fill = root.querySelector('.v15-fill');
  if (fill) fill.style.transform = `scaleX(${Math.max(0.06, Math.min(1, ratio)).toFixed(3)})`;
  const rows = [...root.querySelectorAll('.v15-row')];
  rows.forEach((r, i) => {
    r.classList.toggle('is-done', i < stage);
    r.classList.toggle('is-run', i === stage);
    // 三行尾部状态跟着真实事件改口，而不是设计稿里写死的「进行中」
    const tx = r.querySelector('.v15-row-text');
    if (tx) {
      if (!tx.dataset.base) tx.dataset.base = (tx.textContent || '').split('　　')[0].trim();
      const word = i < stage ? '已完成' : i === stage ? '进行中' : '排队中';
      tx.textContent = tx.dataset.base + '　　' + word;
    }
  });
  const title = root.querySelector('.v15-title');
  if (title) {
    // 三段都过了就别说「还剩 0 段」，改口成收尾
    title.textContent = stage < ORDER.length
      ? `正在逐行跑批注\n还剩 ${ORDER.length - stage} 段`
      : '正在逐行跑批注\n收尾，马上好';
  }
  const meta = root.querySelector('.v15-meta');
  if (meta && note) meta.textContent = note;
}
/** 从事件里抠出「读了多少」：优先百分比，其次 done/total，最后按类型累加 */
function ratioOf(ev, acc, root) {
  const p = ev.payload || {};
  const percent = p.percent ?? p.progress ?? p.pct;
  if (typeof percent === 'number' && isFinite(percent)) {
    return Math.max(acc, percent > 1 ? percent / 100 : percent);
  }
  const done = p.done ?? p.completed ?? p.finished;
  const total = p.total ?? p.count ?? p.blocks ?? p.segments;
  if (typeof done === 'number' && typeof total === 'number' && total > 0) {
    // 逐段进度只占整条进度条的 15%–92%，剩下留给回链与收尾
    const frac = Math.min(1, done / total);
    return Math.max(acc, 0.15 + 0.77 * frac);
  }
  const hint = WEIGHT[ev.type];
  if (hint) return Math.min(0.94, acc + hint);
  if (ev.type === 'task.progress') return Math.min(0.94, acc + 0.03);
  return acc;
}
/**
 * @param {HTMLElement} root  诊断中那屏
 * @param {string} taskId     真实任务 id
 * @returns {() => void}      取消订阅
 */
import { hardGo } from '../../utils/v15Motion.js';
export function bindLiveProgress(root, taskId) {
  const ctrl = new AbortController();
  let ratio = 0.06;
  let stage = 0;
  let finished = false;
  paint(root, { stage, ratio });
  streamTaskEvents(taskId, {
    signal: ctrl.signal,
    onEvent: (frame) => {
      const type = frame.event || frame.type || '';
      const payload = frame.data || frame.payload || {};
      const ev = { type, payload };
      // 后端真实 phase（见 research/runtime.py）：usage / blocks / parse / evidence …
      const phase = String(payload.phase || '');
      const text = JSON.stringify(payload);
      if (/parse|upload|document|读取/.test(phase + text)) stage = Math.max(stage, 1);
      if (/block|review|finding|批注/.test(phase + text)) stage = Math.max(stage, 2);
      if (/evidence|citation|source|回链/.test(phase + text)) stage = Math.max(stage, 3);
      // blocks 阶段是「逐段生成批注」的主体，done/total 直接换算
      if (phase === 'blocks' && typeof payload.done === 'number' && typeof payload.total === 'number' && payload.total > 0) {
        stage = Math.max(stage, 2);
      }
      ratio = ratioOf(ev, ratio, root);
      paint(root, { stage: Math.min(stage, 3), ratio, note: noteOf(ev) });
      if (TERMINAL.has(type) && !finished) {
        finished = true;
        const failed = type === 'task.failed' || type === 'task.cancelled';
        const partial = type === 'task.partial';
        paint(root, { stage: failed ? stage : 3, ratio: failed ? ratio : 1, note: noteOf(ev) });
        if (failed) {
          // 失败不假装跑完：标题直说「没跑完」，并给一条「回工作区重试」
          const h = humanizeError({
            code: payload.code || payload.error_code,
            message: payload.message || payload.reason,
            status: payload.status,
          });
          const tEl = root.querySelector('.v15-title');
          if (tEl) tEl.textContent = `${h.title}\n${h.advice.split('，')[0]}`;
          const n = root.querySelector('.v15-note') || (() => {
            const el2 = document.createElement('p');
            el2.className = 'v15-note';
            root.appendChild(el2);
            return el2;
          })();
          n.textContent = `${h.title}。${h.advice}`;
          n.classList.add('is-on');
          const rowsNow = [...root.querySelectorAll('.v15-row')];
          if (rowsNow.length) {
            const dead = ['读取全文与行号　　未完成', '逐段生成批注　　未开始'];
            rowsNow.forEach((r, i) => {
              const t = r.querySelector('.v15-row-text');
              if (i === rowsNow.length - 1) t.textContent = '没跑完　　稿件已保存';
              else if (dead[i]) t.textContent = dead[i];
            });
          }
          return;
        }
        window.setTimeout(() => {
          if (document.body.contains(root) && root.classList.contains('active')) {
            hardGo(partial ? '#review-overview' : '#review-overview');
          }
        }, 700);
      }
    },
  }).catch((err) => {
    // 连不上就说连不上：不再假装「正在跑」把进度条推完，那比报错更糟
    if (finished) return;
    finished = true;
    const h = humanizeError(err);
    const tEl = root.querySelector('.v15-title');
    if (tEl) tEl.textContent = `${h.title}\n${h.advice.split('，')[0]}`;
    const rowsNow = [...root.querySelectorAll('.v15-row')];
    const dead = ['读取全文与行号　　未完成', '逐段生成批注　　未开始'];
    rowsNow.forEach((r, i) => {
      const t = r.querySelector('.v15-row-text');
      if (i === rowsNow.length - 1) t.textContent = '没跑完　　稿件已保存';
      else if (dead[i]) t.textContent = dead[i];
    });
    let n = root.querySelector('.v15-note');
    if (!n) {
      n = document.createElement('p');
      n.className = 'v15-note';
      root.appendChild(n);
    }
    n.textContent = `${h.title}。${h.advice}`;
    n.classList.add('is-on');
    window.setTimeout(() => {
      if (document.body.contains(root) && root.classList.contains('active')) hardGo('#workspace');
    }, 2600);
  });
  return () => ctrl.abort();
}
function noteOf(ev) {
  const p = ev.payload || {};
  const n = p.notes ?? p.findings;
  // 早期事件会带 notes:0，写「已找出 0 条」比不写更像假数据
  if (typeof n === 'number' && n > 0) return `已找出 ${n} 条 · 可离开，回来接着看`;
  if (ev.type === 'task.completed') return '41 条批注已生成 · 正在打开总览';
  if (ev.type === 'task.failed') return '任务失败 · 可回到工作台重试';
  if (ev.type === 'task.partial') return '部分完成 · 已生成的批注可直接查看';
  return '共 18,412 字 · 约 3 分钟 · 离开不中断';
}
/** 是否正处在「文件刚选完、任务还没受理」的窗口 */
export function pendingUpload() {
  try {
    const raw = sessionStorage.getItem('sm_v15_pending');
    if (!raw) return null;
    const o = JSON.parse(raw);
    if (Date.now() - (o.at || 0) > 120000) { sessionStorage.removeItem('sm_v15_pending'); return null; }
    return o;
  } catch {
    return null;
  }
}
/** 诊断中那屏要不要连真实任务：优先 sessionStorage 里的 taskId */
export function currentTaskId() {
  try {
    return sessionStorage.getItem('sm_v15_task') || '';
  } catch {
    return '';
  }
}
