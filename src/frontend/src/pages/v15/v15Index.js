/**
 * 采纳屏的「段落索引尺」。
 *
 * 后端只给 block_ordinal（第几段），不给行号 —— 所以这把尺子量的是段落，不假装量行。
 * 它把每条批注按段落位置钉在一条 1px 细线上，颜色只表示严重度；点一下就跳到那一条。
 */

const SEV = {
  critical: { key: 'critical', label: '严重', color: 'rgba(158,66,51,0.95)' },
  major: { key: 'major', label: '需补证', color: 'rgba(196,146,84,0.92)' },
  minor: { key: 'minor', label: '可选', color: 'rgba(180,174,158,0.85)' },
};

function sevOf(item) {
  const s = String(item?.severity || 'minor').toLowerCase();
  if (s === 'critical' || s === 'high' || s === 'blocker') return SEV.critical;
  if (s === 'major' || s === 'medium' || s === 'warning') return SEV.major;
  return SEV.minor;
}

export function mountIndex(root, items, opts = {}) {
  if (!root || !items || !items.length) return null;
  const list = root.querySelector('.v15-adopt-list');
  if (!list) return null;

  const wrap = document.createElement('div');
  wrap.className = 'v15-idx';
  // 索引尺放进批注栏内部（同一列、流式排布），避免绝对定位与列表互相压住
  const col = root.querySelector('.v15-anns');

  const head = document.createElement('div');
  head.className = 'v15-idx-head';
  head.innerHTML = '<span class="v15-idx-label">段落索引</span>';

  const rail = document.createElement('div');
  rail.className = 'v15-idx-rail';
  const line = document.createElement('div');
  line.className = 'v15-idx-line';
  rail.appendChild(line);

  const blocks = items.map((f) => Number(f?.locator?.block_ordinal ?? 0));
  const lo = Math.min(...blocks);
  const hi = Math.max(...blocks);
  const span = Math.max(1, hi - lo);

  const ticks = [];
  const seenAt = new Map(); // 同一段落有多条批注时，竖向错开，避免刻度叠在一起点不中
  items.forEach((f, i) => {
    const t = document.createElement('button');
    t.type = 'button';
    t.className = 'v15-idx-tick';
    t.dataset.i = String(i);
    const sev = sevOf(f);
    const dup = seenAt.get(blocks[i]) || 0;
    seenAt.set(blocks[i], dup + 1);
    t.dataset.dup = String(dup);
    if (dup) t.style.marginTop = (-0.6348 + dup * 1.45).toFixed(2) + 'vh';
    // 刻度内缩 1.4%：否则处于首/末段的刻度会有一半落在尺子外面被裁掉
    t.style.left = (1.4 + ((blocks[i] - lo) / span) * 97.2).toFixed(2) + '%';
    t.style.background = sev.color;
    if (dup === 0) t.classList.add('is-first');
    t.setAttribute('aria-label', `跳到第 ${blocks[i] + 1} 段`);
    rail.appendChild(t);
    ticks.push(t);
  });

  const count = document.createElement('span');
  count.className = 'v15-idx-count';
  count.textContent = `${items.length} 条 · 第 ${lo + 1}–${hi + 1} 段`;
  head.appendChild(count);

  const filters = document.createElement('div');
  filters.className = 'v15-idx-filters';
  const FILTERS = [
    ['all', '全部'],
    ['critical', '严重'],
    ['major', '需补证'],
    ['minor', '可选'],
  ];
  const counts = {
    all: items.length,
    critical: items.filter((f) => sevOf(f) === SEV.critical).length,
    major: items.filter((f) => sevOf(f) === SEV.major).length,
    minor: items.filter((f) => sevOf(f) === SEV.minor).length,
  };
  let active = 'all';
  const fBtns = FILTERS.map(([k, label]) => {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'v15-idx-f' + (k === 'all' ? ' is-on' : '');
    b.dataset.f = k;
    b.innerHTML = `<span>${label}</span><i>${counts[k]}</i>`;
    filters.appendChild(b);
    return b;
  });

  wrap.append(head, rail, filters);
  root.appendChild(wrap);

  function applyFilter(k) {
    active = k;
    fBtns.forEach((b) => b.classList.toggle('is-on', b.dataset.f === k));
    let shown = 0;
    items.forEach((f, i) => {
      const row = list.querySelector(`[data-finding-id="${f.id}"]`);
      const hit = k === 'all' || sevOf(f).key === k;
      if (row) row.classList.toggle('is-hidden', !hit);
      ticks[i].classList.toggle('is-dim', !hit);
      if (hit) shown += 1;
    });
    root.dataset.visible = String(shown);
  }

  function pick(i) {
    ticks.forEach((t) => t.classList.remove('is-cur'));
    ticks[i].classList.add('is-cur');
    if (typeof opts.onPick === 'function') opts.onPick(i);
  }

  wrap.addEventListener('click', (e) => {
    const tick = e.target.closest('.v15-idx-tick');
    if (tick) { pick(Number(tick.dataset.i)); return; }
    const fb = e.target.closest('.v15-idx-f');
    // 鼠标点完不该留下焦点环（只有键盘 Tab 过来才配 focus-visible）
    if (fb && e.detail > 0) fb.blur();
    if (fb) applyFilter(fb.dataset.f);
  });

  root.__v15Index = {
    items,
    pick,
    filter: applyFilter,
    cursor(i) {
      ticks.forEach((t) => t.classList.remove('is-cur'));
      if (typeof i === 'number' && ticks[i]) ticks[i].classList.add('is-cur');
    },
    setHidden(i) { if (ticks[i]) ticks[i].classList.add('is-hidden'); },
  };

  return root.__v15Index;
}
