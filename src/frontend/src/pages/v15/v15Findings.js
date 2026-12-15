/**
 * V15 · 真实批注
 *
 * 总览 / 逐条采纳 / 证据回链 三屏原先写的是设计稿里的示例批注。
 * 这一步换成读后端真实数据：
 *   GET /api/v1/research/tasks/{id}/findings
 *   GET /api/v1/research/projects/{id}          → documents[0].id
 *   GET /api/v1/research/documents/{id}/blocks  → 段落原文
 *
 * 没有任务、没登录、后端不在时保持设计稿原文不动，
 * 这样静态验收（逐像素对比）仍然跑在未污染的原稿上。
 */
import {
  getFindings, getProject, getDocumentBlocks, getTask,
} from '../../services/researchApi.js';
import { hardGo } from '../../utils/v15Motion.js';
import { mountIndex } from './v15Index.js';

const SEVERITY = { critical: ['严重', 3], major: ['主要', 2], minor: ['轻微', 1] };
const CATEGORY = {
  method: '方法', evidence: '证据', argument: '论证', format: '格式', expression: '表述',
};
const FOCUS_KEY = 'sm_v15_focus';
const SEEN_PREFIX = 'sm_v15_seen:';

const sget = (k) => { try { return sessionStorage.getItem(k) || ''; } catch { return ''; } };
const sset = (k, v) => { try { sessionStorage.setItem(k, v); } catch { /* 隐私模式 */ } };

function severityOf(f) {
  return SEVERITY[f.severity] || SEVERITY.major;
}

/** 两个字符串的最长公共子串长度（只在 ≤120 字的句子上用，O(n·m) 可接受） */
function lcsLen(a, b) {
  if (!a || !b) return 0;
  const prev = new Array(b.length + 1).fill(0);
  let best = 0;
  for (let i = 1; i <= a.length; i += 1) {
    let diag = 0;
    for (let j = 1; j <= b.length; j += 1) {
      const up = prev[j];
      prev[j] = a[i - 1] === b[j - 1] ? diag + 1 : 0;
      if (prev[j] > best) best = prev[j];
      diag = up;
    }
  }
  return best;
}

/**
 * 命中句在第几行。
 * 后端有时不逐字照抄原文（改写了标点或缩了句），所以不能只靠 includes：
 *   1. 前 6 字整段匹配 —— 大多数情况走这条
 *   2. 最长公共子串 ≥ 8 字 —— 改写几个字也能认出来
 *   3. 关键词（quote 里最长的汉语片段）出现在某行 —— 兜底
 * 返回 -1 表示没找到，调用方从第一行开始显示。
 */
export function hitLine(lines, quote) {
  const q = String(quote || '').replace(/\s+/g, '');
  if (!q || !lines.length) return -1;

  const exact = lines.findIndex((t) => t && t.replace(/\s+/g, '').includes(q.slice(0, 6)));
  if (exact >= 0) return exact;

  const flat = lines.map((t) => String(t || '').replace(/\s+/g, ''));
  let best = { idx: -1, score: 0 };
  flat.forEach((t, i) => {
    const n = lcsLen(t, q);
    if (n > best.score) best = { idx: i, score: n };
  });
  if (best.score >= 8) return best.idx;

  // 二元组重合度：改写时顺序会变，LCS 会断，但 2-gram 仍能认出同一句
  const grams = [];
  for (let i = 0; i < q.length - 1; i += 1) grams.push(q.slice(i, i + 2));
  if (grams.length >= 4) {
    let pick = { idx: -1, ratio: 0 };
    flat.forEach((t, i) => {
      if (!t) return;
      let hit = 0;
      grams.forEach((g) => { if (t.includes(g)) hit += 1; });
      const ratio = hit / grams.length;
      if (ratio > pick.ratio) pick = { idx: i, ratio };
    });
    if (pick.ratio >= 0.55) return pick.idx;
  }

  // 关键词兜底：取 quote 里最长的一段连续汉字（≥6 字）
  const runs = q.match(/[\u4e00-\u9fa5]{6,}/g) || [];
  for (const run of runs) {
    for (let len = Math.min(run.length, 10); len >= 6; len -= 1) {
      const piece = run.slice(0, len);
      const i = flat.findIndex((t) => t.includes(piece));
      if (i >= 0) return i;
    }
  }
  return -1;
}

/** 已看记录：按任务存在 localStorage，关掉页面再回来还在 */
export function seenSet(taskId) {
  try {
    const raw = localStorage.getItem(SEEN_PREFIX + taskId);
    return new Set(raw ? JSON.parse(raw) : []);
  } catch { return new Set(); }
}

export function markSeen(taskId, findingId) {
  if (!taskId || !findingId) return;
  const set = seenSet(taskId);
  if (set.has(findingId)) return;
  set.add(findingId);
  try { localStorage.setItem(SEEN_PREFIX + taskId, JSON.stringify([...set])); } catch { /* 隐私模式 */ }
}

/** 一段话切成短行：先按句号类标点切，超长再按逗号切 */
function toLines(text) {
  const clean = String(text || '').replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const out = [];
  clean.split(/(?<=[。！？；])/).forEach((s) => {
    // 切句后可能留下以「、，；」开头的碎片，去掉首部标点，别让某一行从顿号开始
    const t = s.trim().replace(/^[、，,；;：:）)\]」』"'“”]+/, '').trim();
    if (!t) return;
    if (t.length <= 26) { out.push(t); return; }
    let rest = t;
    while (rest.length > 26) {
      let cut = rest.lastIndexOf('，', 25);
      if (cut < 8) cut = 25;
      out.push(rest.slice(0, cut + 1));
      rest = rest.slice(cut + 1).replace(/^[、，,；;：:]+/, '');
    }
    if (rest) out.push(rest);
  });
  return out;
}

let cache = { taskId: '', findings: null };

/** 取数：一次拿全，三屏共用 */
export async function loadFindings(taskId) {
  if (!taskId) return null;
  if (cache.taskId === taskId && cache.findings) return cache.findings;
  const res = await getFindings(taskId, { limit: 50 });
  const items = (res.items || []).slice().sort((a, b) => severityOf(b)[1] - severityOf(a)[1]);
  cache = { taskId, findings: { items, total: res.total ?? items.length } };
  return cache.findings;
}

/** 段落原文：projectId 由上传时记下，取不到就只显示引用句 */
export async function loadBlockTexts(taskId, versionId) {
  if (!taskId) return {};
  const task = await getTask(taskId);
  const projectId = task?.project_id;
  if (!projectId) return {};
  const project = await getProject(projectId);
  const doc = (project?.documents || [])[0];
  if (!doc) return {};
  // 批注的 locator 属于「诊断时的那个版本」。文档被采纳写回后，当前版本的正文已经是改过的，
  // 拿它来拼补丁会出现「原句已经变成新句」，所以优先按快照版本取块。
  const snapshot = versionId
    || (task.snapshot_summary
      && task.snapshot_summary.input_version_ids
      && task.snapshot_summary.input_version_ids.document_version_id)
    || '';
  // blocks 接口按 document_id 取（不是 version_id），版本用 query 指定
  const res = await getDocumentBlocks(doc.id, snapshot ? { version_id: snapshot } : {});
  const map = {};
  (res.items || []).forEach((b) => { map[b.id] = b.text; });
  return map;
}

/** 总览一行只放得下约 26 个汉字，取问题描述的第一个短句 */
function shortProblem(text, max = 26) {
  const s = String(text || '').replace(/\s+/g, ' ').trim();
  if (!s) return '';
  const head = s.split(/(?<=[。；])/)[0];
  if (head.length <= max) return head;
  const cut = head.lastIndexOf('，', max - 1);
  if (cut > 6) return head.slice(0, cut) + '。';
  return head.slice(0, max) + '…';
}

/* ----------------------------------------------------------- 总览 32:12 */
export function bindReview(root, taskId) {
  if (!taskId) return;
  loadFindings(taskId).then((data) => {
    if (!data || !document.body.contains(root)) return;
    const rows = [...root.querySelectorAll('.v15-row')];

    // 条目超过三行：把三行收进一个滚动区，真实条目全放进去（不再折叠成「等 N 条」）
    if (data.items.length > rows.length) {
      const box = document.createElement('div');
      box.className = 'v15-rows';
      rows[0].parentNode.insertBefore(box, rows[0]);
      rows.forEach((r) => box.appendChild(r));
      root.classList.add('is-scroll');
      for (let i = rows.length; i < data.items.length; i += 1) {
        const a = document.createElement('a');
        a.className = 'v15-row';
        a.href = '#adopt';
        const num = document.createElement('span');
        num.className = 'v15-row-num';
        const tx = document.createElement('span');
        tx.className = 'v15-row-text';
        a.appendChild(num);
        a.appendChild(tx);
        box.appendChild(a);
      }
    }

    const all = [...root.querySelectorAll('.v15-row')];
    data.items.forEach((f, i) => {
      const r = all[i];
      if (!r) return;
      const [sevText] = severityOf(f);
      const cat = CATEGORY[f.category] || '批注';
      const ord = f.locator?.block_ordinal;
      const num = r.querySelector('.v15-row-num');
      const tx = r.querySelector('.v15-row-text');
      if (num) num.textContent = typeof ord === 'number' ? `第 ${ord + 1} 段` : sevText;
      // 列表现在是可滚的，一行能放约 34 个汉字，不必像三行版那样收到 26
      if (tx) tx.textContent = `${sevText} · ${cat} · ${shortProblem(f.problem, 68)}`;
      r.dataset.findingId = f.id;
      r.addEventListener('click', () => { sset(FOCUS_KEY, f.id); });
    });

    // 已看过的那几条压暗一点，回来看列表时知道哪些翻过了
    const seen = seenSet(taskId);
    all.forEach((r) => {
      if (r.dataset.findingId && seen.has(r.dataset.findingId)) r.classList.add('is-seen');
    });
    bindRowKeys(root);

    const meta = root.querySelector('.v15-meta');
    if (meta) {
      const critical = data.items.filter((f) => f.severity === 'critical').length;
      const more = data.items.length > rows.length ? ' · 可向下滚' : '';
      const seenNow = seenSet(taskId);
      const didRead = data.items.filter((f) => seenNow.has(f.id)).length;
      const done = didRead ? ` · 已看 ${didRead}/${data.items.length}` : '';
      meta.textContent = `共 ${data.total} 条批注${critical ? ` · ${critical} 条严重` : ''}${done}${more} · 点任一条进正文`;
    }
  }).catch(() => { /* 取不到就保持设计稿原文 */ });
}

/** 键盘：↑↓ 在条目之间移动，⏎ 打开；列表本身不改版式，只加一个选中态 */
function bindRowKeys(root) {
  const rows = [...root.querySelectorAll('.v15-row')];
  if (!rows.length) return;
  let idx = -1;
  const paint = (next) => {
    if (idx >= 0 && rows[idx]) rows[idx].classList.remove('is-active');
    idx = next;
    if (idx >= 0 && rows[idx]) {
      rows[idx].classList.add('is-active');
      rows[idx].scrollIntoView({ block: 'nearest' });
    }
  };
  root.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      paint(Math.min(rows.length - 1, Math.max(0, idx + (e.key === 'ArrowDown' ? 1 : -1))));
    } else if (e.key === 'Enter' && idx >= 0) {
      e.preventDefault();
      rows[idx].click();
      hardGo('#adopt');
    }
  });
  root.setAttribute('tabindex', '0');
}

/** 当前聚焦的那条（总览点进来的） */
function focusFinding(items) {
  const id = sget(FOCUS_KEY);
  return items.find((f) => f.id === id) || items[0] || null;
}

/* ------------------------------------------------------- 逐条采纳 32:24 */
export function bindAdopt(root, taskId) {
  if (!taskId) return;
  Promise.all([loadFindings(taskId), loadBlockTexts(taskId).catch(() => ({}))])
    .then(([data, blocks]) => {
      if (!data || !document.body.contains(root)) return;
      const f = focusFinding(data.items);
      if (f) markSeen(taskId, f.id);
      if (!f) return;

      // 纸页换成真实段落：定位到 finding 所在块，命中句加朱砂
      const sheet = root.querySelector('.v15-sheet');
      const raw = blocks[f.locator?.block_id] || f.quote || '';
      const lines = toLines(raw);
      if (sheet && lines.length) {
        sheet.querySelectorAll('.v15-line').forEach((n) => n.remove());

        // 命中句可能在第 12 句，纸页只放得下 7 行：以命中行为中心开窗，别让它被切掉
        const hitIdx = hitLine(lines, f.quote);
        const rows = 6;
        let from = 0;
        if (hitIdx >= 0) from = Math.max(0, Math.min(hitIdx - 2, lines.length - rows));
        const view = lines.slice(from, from + rows);

        view.forEach((text, i) => {
          const p = document.createElement('div');
          const isHit = hitIdx >= 0 && from + i === hitIdx;
          p.className = 'v15-line' + (isHit ? ' is-mark' : '');
          p.textContent = text;
          p.style.top = (7.94 + i * 12.94).toFixed(2) + '%';
          sheet.appendChild(p);
        });
        sheet.classList.add('is-real');
        if (from > 0 || from + rows < lines.length) {
          sheet.classList.add('is-window');
          sheet.dataset.range = `${from + 1}–${Math.min(from + rows, lines.length)} / ${lines.length}`;
        }
      }

      // 右栏：把这一版诊断的每一条都摆出来，可多选一起采纳（静态帧里只有两条批注）
      root.classList.add('is-real');
      const anns = [...root.querySelectorAll('.v15-ann')];
      if (anns.length) {
        let col = root.querySelector('.v15-anns');
        if (!col) {
          col = document.createElement('div');
          col.className = 'v15-anns';
          anns[0].parentNode.insertBefore(col, anns[0]);
        }
        // 右栏几何写死在这里：索引尺在上、列表在下，整列固定高度，列表内部滚动
        col.style.cssText = 'position:absolute;left:69.3056vw;top:55.6641vh;width:23vw;'
          + 'height:24.4141vh;display:flex;flex-direction:column;gap:1.1719vh;overflow:hidden;z-index:2';
        anns.forEach((a) => a.remove());
        if (!root.querySelector('.v15-adopt-veil')) {
          const veil = document.createElement('div');
          veil.className = 'v15-adopt-veil';
          veil.style.cssText = 'position:absolute;left:67.7vw;top:41.6016vh;width:29vw;'
            + 'height:48vh;z-index:1;pointer-events:none;'
            + 'background:linear-gradient(90deg,rgba(8,9,10,0) 0%,rgba(8,9,10,.62) 9%,'
            + 'rgba(8,9,10,.78) 26%,rgba(8,9,10,.78) 100%);';
          col.parentNode.insertBefore(veil, col);
        }
        col.textContent = '';
        const list = document.createElement('ol');
        list.className = 'v15-adopt-list';
        list.style.cssText = 'flex:1 1 auto;min-height:0;overflow-y:auto;overflow-x:hidden;'
          + 'padding-right:0.28vw;scrollbar-width:thin;';
        data.items.forEach((item, i) => {
          const li = document.createElement('li');
          li.className = 'v15-adopt-row';
          li.dataset.findingId = item.id;
          li.tabIndex = 0;
          const no = document.createElement('span');
          no.className = 'v15-adopt-no';
          no.textContent = String(i + 1).padStart(2, '0');
          const body = document.createElement('span');
          body.className = 'v15-adopt-body';
          const head = document.createElement('span');
          head.className = 'v15-adopt-head';
          const section = (item.locator?.section_path || '').split('>').pop().trim();
          head.textContent = `${severityOf(item)[0]} · ${CATEGORY[item.category] || '批注'}${section ? ` · ${section}` : ''}`;
          const text = document.createElement('span');
          text.className = 'v15-adopt-text';
          text.textContent = item.problem;
          body.append(head, text);
          const skip = document.createElement('button');
          skip.type = 'button';
          skip.className = 'v15-skip';
          skip.textContent = '跳过';
          li.append(no, body, skip);
          list.appendChild(li);
        });
        col.appendChild(list);
        root.dataset.findingCount = String(data.items.length);

        // 段落索引尺：每条批注按所在段落钉在一条细线上，点一下就跳过去
        mountIndex(root, data.items, {
          onPick(i) {
            const item = data.items[i];
            if (!item) return;
            markSeen(taskId, item.id);
            paintFocus(root, item, blocks, data.items);
            const row = list.querySelector(`[data-finding-id="${item.id}"]`);
            // 点刻度也要把「当前是哪一条」标出来，否则键盘游标与刻度对不上
            list.querySelectorAll('.v15-adopt-row').forEach((r) => r.classList.toggle('is-cursor', r === row));
            if (item.id) root.dataset.findingId = item.id;
            if (row && typeof row.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' });
          },
        });
      }

      const meta = root.querySelector('.v15-meta');
      if (meta) {
        const tag = `第 ${(f.locator?.block_ordinal ?? 0) + 1} 段`;
        const win = sheet && sheet.dataset.range ? ` · 句 ${sheet.dataset.range}` : '';
        meta.textContent = `${tag} · ${severityOf(f)[0]} · ${CATEGORY[f.category] || '批注'} · ${data.items.indexOf(f) + 1}/${data.items.length}${win}`;
      }
      root.dataset.findingId = f.id;
      // 键盘换条目时要用到同一份数据，别为了切一段再请求一次
      root.__v15Cache = { items: data.items, blocks };
    })
    .catch(() => { /* 保持设计稿原文 */ });
}

/**
 * 把纸页 / 批注 / 页脚整体切到某一条批注。
 * 采纳屏用键盘 ↑↓ 换条目时调它：正文跟着换段落，命中句跟着换位置。
 */
export function paintFocus(root, f, blocks, items) {
  if (!root || !f) return false;
  const sheet = root.querySelector('.v15-sheet');
  const raw = (blocks && blocks[f.locator?.block_id]) || f.quote || '';
  const lines = toLines(raw);
  if (sheet && lines.length) {
    sheet.querySelectorAll('.v15-line').forEach((n) => n.remove());
    const hitIdx = hitLine(lines, f.quote);
    const rows = root.classList.contains('v15-adopt') ? 6 : 5;
    let from = 0;
    if (hitIdx >= 0) from = Math.max(0, Math.min(hitIdx - (rows > 5 ? 2 : 1), lines.length - rows));
    lines.slice(from, from + rows).forEach((text, i) => {
      const p = document.createElement('div');
      const isHit = hitIdx >= 0 && from + i === hitIdx;
      p.className = 'v15-line' + (isHit ? ' is-mark' : '');
      p.textContent = text;
      p.style.top = ((root.classList.contains('v15-adopt') ? 7.94 : 12.65) + i * 12.94).toFixed(2) + '%';
      sheet.appendChild(p);
    });
    sheet.classList.add('is-real');
    // 只有真的截了一段才标注「句 x–y / n」；整段都在纸上时标了反而像有隐藏内容
    const windowed = from > 0 || from + rows < lines.length;
    sheet.classList.toggle('is-window', windowed);
    if (windowed) sheet.dataset.range = `${from + 1}–${Math.min(from + rows, lines.length)} / ${lines.length}`;
    else delete sheet.dataset.range;
  }

  const ann = root.querySelector('.v15-ann');
  if (ann) {
    const body = ann.lastChild;
    if (body && body.nodeType === 1 && body.textContent !== (f.reason || f.problem)) {
      body.textContent = f.reason || f.problem;
    }
  }

  const meta = root.querySelector('.v15-meta');
  if (meta && items) {
    const tag = `第 ${(f.locator?.block_ordinal ?? 0) + 1} 段`;
    const win = sheet && sheet.dataset.range ? ` · 句 ${sheet.dataset.range}` : '';
    const at = items.indexOf(f) + 1;
    meta.textContent = `${tag} · ${severityOf(f)[0]} · ${CATEGORY[f.category] || '批注'} · ${at}/${items.length}${win}`;
  }
  root.dataset.findingId = f.id;
  return true;
}

/** 键盘游标换到另一条批注时，把纸页一起切过去 */
export function focusFindingRow(root, id) {
  const cache = root && root.__v15Cache;
  if (!cache || !id) return false;
  const f = cache.items.find((x) => x.id === id);
  if (!f) return false;
  return paintFocus(root, f, cache.blocks, cache.items);
}

/* ------------------------------------------------------- 证据回链 32:36 */
export function bindEvidence(root, taskId) {
  if (!taskId) return;
  Promise.all([loadFindings(taskId), loadBlockTexts(taskId).catch(() => ({}))])
    .then(([data, blocks]) => {
      if (!data || !document.body.contains(root)) return;
      // 优先展示带证据类的那条，没有就沿用总览聚焦的那条
      const f = data.items.find((x) => x.category === 'evidence') || focusFinding(data.items);
      if (!f) return;

      const sheet = root.querySelector('.v15-sheet');
      const raw = blocks[f.locator?.block_id] || f.quote || '';
      const lines = toLines(raw);
      if (sheet && lines.length) {
        sheet.querySelectorAll('.v15-line').forEach((n) => n.remove());
        const hitIdx = lines.findIndex((t) => f.quote && t.includes(f.quote.slice(0, 6)));
        const rows = 5;
        let from = 0;
        if (hitIdx >= 0) from = Math.max(0, Math.min(hitIdx - 1, lines.length - rows));
        lines.slice(from, from + rows).forEach((text, i) => {
          const p = document.createElement('div');
          const isHit = hitIdx >= 0 && from + i === hitIdx;
          p.className = 'v15-line' + (isHit ? ' is-mark' : '');
          p.textContent = text;
          p.style.top = (12.65 + i * 12.94).toFixed(2) + '%';
          sheet.appendChild(p);
        });
        sheet.classList.add('is-real');
      }

      const ann = root.querySelector('.v15-ann');
      if (ann) ann.lastChild.textContent = f.reason || f.problem;

      const meta = root.querySelector('.v15-meta');
      if (meta) {
        const sec = (f.locator?.section_path || '').split('>').pop().trim();
        meta.textContent = sec ? `回链到「${sec}」· 原文未引文献时标待核` : meta.textContent;
      }
    })
    .catch(() => { /* 保持设计稿原文 */ });
}

/** 供页面切换时清掉聚焦项（避免下次进来还停在旧条目） */
export function clearFocus() {
  try { sessionStorage.removeItem(FOCUS_KEY); } catch { /* 隐私模式 */ }
}

export { hardGo };
