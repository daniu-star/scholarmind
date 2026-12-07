import { createElement } from '../../utils/dom.js';
import { showToast } from '../ConfirmDialog.js';

// 素材收集师：两级素材源。
// 一级 = 联网检索（Openverse，仅 CC0 / 公有领域，浏览器直连，无需后端）；
// 二级 = 本地种子（自有 / CC0），断网或检索失败时兜底，不出现空面板。
const SEED = [
  { id: 'paper-fiber-real', title: '帘纹纸 · 真纤维', tag: '纹理', file: '/seed-assets/paper-fiber-real.webp', w: 1024, h: 1024, license: 'Public domain' },
  { id: 'paper-fiber', title: '纸纤维 · 横', tag: '纹理', file: '/seed-assets/paper-fiber.svg', w: 864, h: 486, license: '自有 · CC0' },
  { id: 'geometry-circles', title: '同心圆 · 朱砂', tag: '纹样', file: '/seed-assets/geometry-circles.svg', w: 864, h: 486, license: '自有 · CC0' },
  { id: 'ridge-chart', title: '山脊线 · 折线', tag: '图表', file: '/seed-assets/ridge-chart.svg', w: 864, h: 486, license: '自有 · CC0' },
  { id: 'seal-block', title: '印章块 · 方形', tag: '元素', file: '/seed-assets/seal-block.svg', w: 480, h: 480, license: '自有 · CC0' },
  { id: 'light-dust', title: '光尘 · 暖', tag: '氛围', file: '/seed-assets/light-dust.svg', w: 864, h: 486, license: '自有 · CC0' },
  { id: 'cloth-weave', title: '布纹 · 十字', tag: '纹理', file: '/seed-assets/cloth-weave.svg', w: 864, h: 486, license: '自有 · CC0' },
];

// 中文检索词在 Openverse 上覆盖很差（「纸纹」只有 2 条且标题乱码），
// 固定把设计类词汇映射到英文关键词；用户直接输入英文也照常透传。
const TERMS = {
  纸纹: 'paper texture', 纸张: 'paper texture', 纹理: 'texture', 麻纸: 'washi paper',
  水墨: 'ink wash painting', 国画: 'chinese painting', 书法: 'calligraphy', 印章: 'seal stamp',
  纹样: 'ornament pattern', 几何: 'geometric pattern', 图表: 'data chart', 数据: 'data visualization',
  光: 'light rays', 山: 'mountain landscape', 云: 'clouds', 书: 'open book', 手稿: 'manuscript',
};
const QUICK = [
  { label: '纸纹', q: 'paper texture' },
  { label: '水墨', q: 'ink wash painting' },
  { label: '纹样', q: 'ornament pattern' },
  { label: '图表', q: 'data chart' },
];

function toQuery(raw) {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (TERMS[s]) return TERMS[s];
  const hit = Object.keys(TERMS).find((k) => s.includes(k));
  if (hit && /[\u4e00-\u9fa5]/.test(s)) return TERMS[hit] + (s.length > hit.length ? ' ' + s.replace(hit, '').trim() : '');
  return s;
}

// Openverse 的 Flickr 源里有大量乱码标题（例如「Chi-Rho ҳ…����ժ����ͼ」）。
// 含替换符或非中文乱码就退回中性名，不把乱码端给用户。
function cleanTitle(raw, index) {
  const s = String(raw || '').replace(/\uFFFD/g, '').trim();
  if (!s) return '未命名素材 ' + (index + 1);
  const bad = (s.match(/[\u0400-\u04FF\u0370-\u03FF]/g) || []).length;
  if (s.includes('\uFFFD') || bad > 3 || /[\u0080-\u00FF]{3,}/.test(s)) return '未命名素材 ' + (index + 1);
  return s.length > 42 ? s.slice(0, 41) + '…' : s;
}
const OPENVERSE = 'https://api.openverse.org/v1/images/';
const PAGE_SIZE = 8;
const TIMEOUT_MS = 9000;

function fetchWithTimeout(url, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } })
    .finally(() => clearTimeout(timer));
}

function licensLabel(item) {
  const l = String(item.license || '').toLowerCase();
  if (l === 'pdm') return '公有领域';
  if (l === 'cc0') return 'CC0';
  return l ? l.toUpperCase() : '未标注';
}

function shortCreator(name) {
  const s = String(name || '').trim();
  if (!s) return '来源未署名';
  return s.length > 14 ? s.slice(0, 13) + '…' : s;
}

export function AssetGallery({ onAdopt } = {}) {
  const root = createElement('div', { className: 'asset-gallery' });
  const head = createElement('div', { className: 'asset-gallery-head' });
  const count = createElement('span', { className: 'asset-gallery-count' }, SEED.length + ' 张');
  head.append(createElement('span', { className: 'asset-gallery-title' }, '素材收集师'), count);

  const note = createElement('p', { className: 'asset-gallery-note' },
    '联网检索公有领域图片，或从本地种子插入。');
  const grid = createElement('div', { className: 'asset-grid' });
  const state = createElement('div', { className: 'asset-state' });

  // ---- 检索行 ----
  const search = createElement('form', { className: 'asset-search' });
  const input = createElement('input', {
    className: 'asset-search-input', type: 'search', placeholder: '检索纸纹、水墨、图表…',
    'aria-label': '检索图片素材',
  });
  const submit = createElement('button', { className: 'asset-search-btn', type: 'submit' }, '检索');
  search.append(input, submit);

  const chips = createElement('div', { className: 'asset-chips' });
  QUICK.forEach((item) => {
    const chip = createElement('button', { className: 'asset-chip', type: 'button' }, item.label);
    chip.addEventListener('click', () => { input.value = item.label; runSearch(item.q); });
    chips.appendChild(chip);
  });

  const setState = (text, tone) => {
    state.textContent = text || '';
    state.dataset.tone = tone || '';
    state.hidden = !text;
  };

  const adopt = (item) => {
    if (typeof onAdopt === 'function') { onAdopt(item); return; }
    root.dispatchEvent(new CustomEvent('asset:adopt', { detail: item, bubbles: true }));
    showToast('已采纳「' + item.title + '」', 'success');
  };

  let broken = 0;
  const addCard = (item) => {
    const card = createElement('article', { className: 'asset-card' });
    const full = [item.title, item.by, item.credit].filter(Boolean).join(' · ');
    if (full) card.title = full;
    const img = createElement('img', {
      className: 'asset-thumb', src: item.file, alt: item.title, loading: 'lazy',
    });
    // 缩略图 424/404 时整卡移除；全部失效则回到种子，不留下灰块。
    img.addEventListener('error', () => {
      card.remove();
      broken += 1;
      if (!grid.firstChild) {
        renderSeeds();
        setState('网络返回的缩略图不可用，已回到本地种子。', 'error');
      }
    }, { once: true });
    const cell = createElement('div', { className: 'asset-cell' });
    cell.append(
      createElement('span', { className: 'asset-name' }, item.title),
      createElement('span', { className: 'asset-tag' }, item.tag + ' · ' + item.license),
    );
    const btn = createElement('button', { className: 'asset-adopt', type: 'button' }, '采纳');
    btn.addEventListener('click', () => {
      adopt(item);
      btn.textContent = '已采纳';
      btn.disabled = true;
    });
    cell.appendChild(btn);
    card.append(img, cell);
    grid.appendChild(card);
    return card;
  };

  const clearGrid = () => { while (grid.firstChild) grid.removeChild(grid.firstChild); };

  const renderSeeds = () => {
    clearGrid();
    SEED.forEach((item) => addCard(item));
    count.textContent = SEED.length + ' 张 · 本地';
  };

  const renderResults = (items, query) => {
    clearGrid();
    broken = 0;
    items.forEach((item, i) => addCard({
      id: 'net-' + item.id,
      title: cleanTitle(item.title, i),
      tag: '网络',
      license: licensLabel(item),
      by: shortCreator(item.creator),
      file: item.thumbnail,
      href: item.url,
      credit: item.foreign_landing_url,
      query,
    }));
    count.textContent = items.length + ' 张 · 网络';
    setState('', '');
  };

  let seq = 0;
  const runSearch = async (raw) => {
    const typed = String(raw || input.value || '').trim();
    const q = toQuery(typed);
    if (!q) { renderSeeds(); setState('', ''); return; }
    const shown = q !== typed ? typed + '（' + q + '）' : q;
    const mySeq = ++seq;
    clearGrid();
    count.textContent = '检索中';
    setState('正在检索「' + shown + '」…', 'loading');
    submit.disabled = true;
    const url = OPENVERSE + '?q=' + encodeURIComponent(q)
      + '&license=cc0,pdm&page_size=' + PAGE_SIZE + '&mature=false';
    // 只要可商用 + 可改的许可（cc0 / 公有领域），其余一律不取。
    try {
      const res = await fetchWithTimeout(url, TIMEOUT_MS);
      if (!res.ok) throw new Error('HTTP ' + res.status);
      const data = await res.json();
      if (mySeq !== seq) return;
      const items = (data.results || []).filter((it) => it && it.thumbnail);
      if (!items.length) {
        renderSeeds();
        setState('「' + shown + '」没有公有领域结果，已回到本地种子。', 'empty');
      } else {
        renderResults(items, q);
      }
    } catch (err) {
      if (mySeq !== seq) return;
      renderSeeds();
      setState('网络不可用，已回到本地种子。', 'error');
    } finally {
      if (mySeq === seq) submit.disabled = false;
    }
  };

  search.addEventListener('submit', (e) => { e.preventDefault(); runSearch(); });
  input.addEventListener('search', () => { if (!input.value.trim()) { renderSeeds(); setState('', ''); } });

  root.append(head, note, search, chips, state, grid);

  const uploadBtn = createElement('button', { className: 'asset-upload', type: 'button' }, '上传本地素材');
  const picker = createElement('input', { type: 'file', accept: 'image/*' });
  picker.style.cssText = 'position:absolute;left:-9999px;width:1px;height:1px;opacity:0';
  uploadBtn.addEventListener('click', () => picker.click());
  picker.addEventListener('change', () => {
    const file = picker.files && picker.files[0];
    if (!file) return;
    addCard({
      id: 'local-' + Date.now(), title: file.name, tag: '本地', license: '未归档',
      file: URL.createObjectURL(file),
    });
    picker.value = '';
  });
  root.append(uploadBtn, picker);

  renderSeeds();
  return root;
}
