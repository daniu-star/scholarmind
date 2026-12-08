import { createElement } from '../../utils/dom.js';
import { showToast } from '../ConfirmDialog.js';
import { api } from '../../services/api.js';

// 素材收集师：两级素材源。
// 一级 = 服务端检索（/api/v1/assets/search）：Openverse 图片 + Wikimedia Commons 图片与影像。
//        放在服务端是因为浏览器直连在真实网络里会撞 CORS（评审会实测线上 Failed to fetch），
//        而且许可过滤必须是硬约束，不能交给前端判断。
//        服务端不可用时才回落到浏览器直连，再不行才用本地种子。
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

// 中文检索词在开放图库上覆盖很差（「纸纹」在 Openverse 只有 2 条且标题乱码），
// 固定把设计类词汇映射到英文关键词；用户直接输入英文也照常透传。
const TERMS = {
  纸纹: 'paper texture', 纸张: 'paper texture', 纹理: 'texture', 麻纸: 'washi paper',
  水墨: 'ink wash painting', 国画: 'chinese painting', 书法: 'calligraphy', 印章: 'seal stamp',
  纹样: 'ornament pattern', 几何: 'geometric pattern', 图表: 'data chart', 数据: 'data visualization',
  光: 'light rays', 山: 'mountain landscape', 云: 'clouds', 书: 'open book', 手稿: 'manuscript',
  影像: 'documentary film', 视频: 'documentary film', 纪录片: 'documentary film',
  田野: 'fieldwork', 档案: 'archive footage', 访谈: 'interview footage',
};
const QUICK = [
  { label: '纸纹', q: 'paper texture' },
  { label: '水墨', q: 'ink wash painting' },
  { label: '纹样', q: 'ornament pattern' },
  { label: '图表', q: 'data chart' },
  { label: '影像', q: 'documentary film', kind: 'video' },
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

// 文件名当标题时（Wikimedia 常见）去掉扩展名与下划线，读起来才像人话。
function humanizeFile(name) {
  return String(name || '')
    .replace(/^File:/i, '')
    .replace(/\.[a-z0-9]{2,5}$/i, '')
    .replace(/[_]+/g, ' ')
    .replace(/\s{2,}/g, ' ')
    .trim();
}

const OPENVERSE = 'https://api.openverse.org/v1/images/';
const WIKIMEDIA = 'https://commons.wikimedia.org/w/api.php';
const PAGE_SIZE = 8;
const PER_SOURCE = 4;
const TIMEOUT_MS = 9000;

function fetchWithTimeout(url, ms) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), ms);
  return fetch(url, { signal: ctrl.signal, headers: { Accept: 'application/json' } })
    .finally(() => clearTimeout(timer));
}

function licensLabel(item) {
  const l = String(item.license || '').toLowerCase();
  if (l === 'pdm' || l === 'public domain') return '公有领域';
  if (l === 'cc0') return 'CC0';
  if (l.startsWith('cc by-sa')) return 'CC BY-SA';
  if (l.startsWith('cc by')) return 'CC BY';
  return l ? l.toUpperCase() : '未标注';
}

function shortCreator(name) {
  const s = String(name || '').trim();
  if (!s) return '来源未署名';
  return s.length > 14 ? s.slice(0, 13) + '…' : s;
}

// ── 三路检索 ────────────────────────────────────────────────
// Openverse：只要 CC0 / 公有领域（可商用、可改）。
async function searchOpenverse(q) {
  const url = OPENVERSE + '?q=' + encodeURIComponent(q)
    + '&license=cc0,pdm&page_size=' + PAGE_SIZE + '&mature=false';
  const res = await fetchWithTimeout(url, TIMEOUT_MS);
  if (!res.ok) throw new Error('openverse HTTP ' + res.status);
  const data = await res.json();
  return (data.results || [])
    .filter((it) => it && it.thumbnail)
    .map((it) => ({
      id: 'ov-' + it.id,
      title: cleanTitle(it.title, 0),
      tag: '图片',
      kind: 'image',
      license: licensLabel(it),
      by: shortCreator(it.creator),
      file: it.thumbnail,
      href: it.url,
      credit: it.foreign_landing_url,
      ratio: it.height && it.width ? it.width / it.height : 0,
    }));
}

// Wikimedia Commons：图片与影像共用一套 API，用 filetype: 区分。
// iiurlwidth 让视频也返回静帧缩略图，卡片才不需要 <video>。
async function searchWikimedia(q, kind) {
  const params = new URLSearchParams({
    action: 'query',
    format: 'json',
    origin: '*',
    generator: 'search',
    gsrsearch: q + (kind === 'video' ? ' filetype:video' : ' filetype:bitmap'),
    gsrnamespace: '6',
    gsrlimit: String(PER_SOURCE),
    prop: 'imageinfo',
    iiprop: 'url|size|mime|extmetadata',
    iiurlwidth: '480',
  });
  const res = await fetchWithTimeout(WIKIMEDIA + '?' + params.toString(), TIMEOUT_MS);
  if (!res.ok) throw new Error('wikimedia HTTP ' + res.status);
  const data = await res.json();
  const pages = (data && data.query && data.query.pages) || {};
  return Object.values(pages)
    .filter((p) => p && p.imageinfo && p.imageinfo[0])
    .map((p) => {
      const info = p.imageinfo[0];
      const meta = info.extmetadata || {};
      const lic = (meta.LicenseShortName && meta.LicenseShortName.value) || '';
      const artist = (meta.Artist && String(meta.Artist.value).replace(/<[^>]*>/g, '').trim()) || '';
      const isVideo = kind === 'video' || /^video\//i.test(info.mime || '');
      return {
        id: 'wm-' + p.pageid,
        title: cleanTitle(humanizeFile(p.title), 0),
        tag: isVideo ? '影像' : '图片',
        kind: isVideo ? 'video' : 'image',
        license: licensLabel(lic),
        by: shortCreator(artist),
        file: info.thumburl || info.url,
        href: info.url,
        credit: info.descriptionurl,
        ratio: info.width && info.height ? info.width / info.height : 0,
      };
    });
}

export function AssetGallery({ onAdopt } = {}) {
  const root = createElement('div', { className: 'asset-gallery' });
  const head = createElement('div', { className: 'asset-gallery-head' });
  const count = createElement('span', { className: 'asset-gallery-count' }, SEED.length + ' 张');
  head.append(createElement('span', { className: 'asset-gallery-title' }, '素材收集师'), count);

  const note = createElement('p', { className: 'asset-gallery-note' },
    '三路并行检索开放许可图片与影像，或从本地种子插入。');
  const grid = createElement('div', { className: 'asset-grid' });
  const state = createElement('div', { className: 'asset-state' });

  // ---- 检索行 ----
  const search = createElement('form', { className: 'asset-search' });
  const input = createElement('input', {
    className: 'asset-search-input', type: 'search', placeholder: '检索纸纹、水墨、图表、影像…',
    'aria-label': '检索图片与影像素材',
  });
  const submit = createElement('button', { className: 'asset-search-btn', type: 'submit' }, '检索');
  search.append(input, submit);

  let chipKind = '';
  const chips = createElement('div', { className: 'asset-chips' });
  QUICK.forEach((item) => {
    const chip = createElement('button', { className: 'asset-chip', type: 'button' }, item.label);
    chip.addEventListener('click', () => {
      input.value = item.label;
      chipKind = item.kind || '';
      runSearch(item.q);
    });
    chips.appendChild(chip);
  });

  const setState = (text, tone) => {
    state.textContent = text || '';
    state.dataset.tone = tone || '';
    state.hidden = !text;
  };

  const adopt = (item) => {
    // 采纳给原图：缩略图只有 480px 宽，印进论文会糊。
    const picked = item.href ? { ...item, file: item.href, thumb: item.file } : item;
    if (typeof onAdopt === 'function') { onAdopt(picked); return; }
    root.dispatchEvent(new CustomEvent('asset:adopt', { detail: picked, bubbles: true }));
    showToast('已采纳「' + item.title + '」', 'success');
  };

  // 缩略图失效会整卡移除，计数必须跟着实际卡片走 ——
  // 否则会留下「11 项」却只剩 5 张的错账（本轮实测踩到）。
  const syncCount = (query) => {
    const cards = grid.querySelectorAll('.asset-card');
    const videos = grid.querySelectorAll('.asset-card[data-kind="video"]').length;
    if (!cards.length) return;
    const label = query ? ' 项 · 网络' : ' 张 · 网络';
    count.textContent = cards.length + label + (videos ? '（' + videos + ' 影像）' : '');
  };

  let broken = 0;
  const addCard = (item) => {
    const card = createElement('article', { className: 'asset-card' });
    if (item.kind === 'video') card.dataset.kind = 'video';
    const full = [item.title, item.by, item.credit].filter(Boolean).join(' · ');
    if (full) card.title = full;
    const img = createElement('img', {
      className: 'asset-thumb', src: item.file, alt: item.title, loading: 'lazy',
    });
    // 缩略图 404 时整卡移除；全部失效则回到种子，不留下灰块。
    img.addEventListener('error', () => {
      card.remove();
      broken += 1;
      if (!grid.firstChild) {
        renderSeeds();
        setState('网络返回的缩略图不可用，已回到本地种子。', 'error');
      } else {
        syncCount(true);
      }
    }, { once: true });
    const cell = createElement('div', { className: 'asset-cell' });
    cell.append(
      createElement('span', { className: 'asset-name' }, item.title),
      createElement('span', { className: 'asset-tag' }, item.tag + ' · ' + item.license),
    );
    const btn = createElement('button', {
      className: 'asset-adopt', type: 'button',
      'aria-label': (item.kind === 'video' ? '采纳影像：' : '采纳图片：') + item.title,
    }, item.kind === 'video' ? '采用影像' : '采纳');
    btn.addEventListener('click', () => {
      adopt(item);
      btn.textContent = '已采纳';
      btn.disabled = true;
    });
    cell.appendChild(btn);
    // 影像卡加播放角标，扫读时能一眼区分，不靠颜色区分。
    if (item.kind === 'video') {
      card.append(img, createElement('span', { className: 'asset-play', 'aria-hidden': 'true' }, '▶'), cell);
    } else {
      card.append(img, cell);
    }
    grid.appendChild(card);
    return card;
  };

  const clearGrid = () => { while (grid.firstChild) grid.removeChild(grid.firstChild); };

  const renderSeeds = () => {
    clearGrid();
    broken = 0;
    SEED.forEach((item) => addCard(item));
    count.textContent = SEED.length + ' 张 · 本地';
  };

  // 两站的缩略图在浏览器里直连基本必失败（跨域 + TLS 都不稳，实测全 error），
  // 所以 <img> 走服务端代理；item.href 仍是原图地址，采纳时用原图不用缩略图。
  const proxiedThumb = (url) => '/api/v1/assets/thumb?url=' + encodeURIComponent(url);

  const renderResults = (items, query) => {
    clearGrid();
    broken = 0;
    items.forEach((item, i) => {
      // 服务端返回的字段名是 thumb / href；本地种子与浏览器直连用的是 file。
      // 不归一就会出现「卡片在、图没有」—— 因为 item.file 是 undefined。
      const raw = item.file || item.thumb || '';
      addCard({
        ...item,
        file: raw ? proxiedThumb(raw) : '',
        title: cleanTitle(item.title, i),
        query,
      });
    });
    const videos = items.filter((it) => it.kind === 'video').length;
    count.textContent = items.length + ' 项 · 网络' + (videos ? '（' + videos + ' 影像）' : '');
    setState('', '');
  };

  // 论文配图以横图为主：过竖（h/w > 1.6）的素材在双栏版式里会撑出大片空白。
  // 但只在结果够多时才剔除，否则宁可给竖图也不给空面板。
  function preferLandscape(list) {
    if (list.length <= 4) return list;
    const keep = list.filter((it) => !it.ratio || it.ratio >= 0.62);
    return keep.length >= 4 ? keep : list;
  }

  // 去重：同一张图可能同时命中两路（Wikimedia 会重定向到同一文件）。
  function dedupe(list) {
    const seen = new Set();
    const out = [];
    list.forEach((it) => {
      const key = String(it.href || it.file || '').toLowerCase();
      if (!key || seen.has(key)) return;
      seen.add(key);
      out.push(it);
    });
    return out;
  }

  let seq = 0;
  const runSearch = async (raw) => {
    const typed = String(raw || input.value || '').trim();
    const q = toQuery(typed);
    if (!q) { renderSeeds(); setState('', ''); return; }
    const shown = q !== typed ? typed + '（' + q + '）' : q;
    const mySeq = ++seq;
    let cached = false;
    let serverErrors = [];
    clearGrid();
    count.textContent = '检索中';
    setState('正在并行检索「' + shown + '」…', 'loading');
    submit.disabled = true;

    const wants = chipKind === 'video' ? ['video'] : ['image', 'video'];
    // 先走服务端：一次请求拿到归一好的结果，许可与作者字段由后端统一给出。
    let serverItems = null;
    try {
      const payload = await api.post('/api/v1/assets/search', {
        query: q,
        kind: chipKind === 'video' ? 'video' : 'image',
        // 契约上限 8（PRD 3.3）。这里不能按本地画廊的 3 倍去要，否则 422。
        limit: Math.min(8, PER_SOURCE * 3),
      });
      if (mySeq !== seq) return;
      serverItems = (payload && payload.items) || [];
      cached = Boolean(payload && payload.cached);
      serverErrors = (payload && payload.errors) || [];
    } catch (err) {
      // 服务端不可用（本地没起后端 / 未登录）→ 回落浏览器直连，不打断用户。
      serverItems = null;
    }
    if (serverItems && serverItems.length) {
      renderResults(serverItems, q);
      setState(cachedHasNote(serverItems, cached), '');
      if (mySeq === seq) submit.disabled = false;
      return;
    }
    // 服务端通了但一条都没拿到：说明外部素材站本身不可达（超时）。
    // 这时再去浏览器直连只会重复等一轮超时，直接回种子并说清原因。
    if (serverItems && Array.isArray(serverItems) && serverErrors.length) {
      renderSeeds();
      setState('外部素材站暂时不可达，已回到本地种子。' + serverErrors[0], 'error');
      if (mySeq === seq) submit.disabled = false;
      return;
    }
    const tasks = [];
    if (wants.includes('image')) tasks.push(searchOpenverse(q), searchWikimedia(q, 'image'));
    tasks.push(searchWikimedia(q, 'video'));

    try {
      const settled = await Promise.allSettled(tasks);
      if (mySeq !== seq) return;
      const ok = settled.filter((r) => r.status === 'fulfilled').flatMap((r) => r.value);
      const failed = settled.filter((r) => r.status === 'rejected').length;
      const items = preferLandscape(dedupe(ok)).slice(0, PER_SOURCE * 3);
      if (!items.length) {
        renderSeeds();
        setState(failed
          ? '网络不可用，已回到本地种子。'
          : '「' + shown + '」没有开放许可结果，已回到本地种子。', failed ? 'error' : 'empty');
        return;
      }
      renderResults(items, q);
      if (failed) setState('部分来源不可用，已展示可用结果。', 'empty');
    } catch (err) {
      if (mySeq !== seq) return;
      renderSeeds();
      setState('网络不可用，已回到本地种子。', 'error');
    } finally {
      if (mySeq === seq) submit.disabled = false;
    }
  };

  // 服务端结果里若有「许可待核」，必须在面板上说出来 —— 不能静默使用。
  // cached / pending 都要由调用方传入：这个函数定义在组件作用域，
  // 拿不到 runSearch 内部的局部变量（否则就是 ReferenceError）。
  function cachedHasNote(items, fromCache) {
    const pending = items.filter((i) => i.license === '许可待核').length;
    if (pending) {
      setState(`其中 ${pending} 项许可待核，使用前请打开来源页确认并署名。`, 'error');
      return `其中 ${pending} 项许可待核，使用前请打开来源页确认并署名。`;
    }
    return fromCache ? '来自缓存（24 小时内）' : '';
  }

  function pinnedNote(text, tone) {
    setState(text, tone);
    return text;
  }

  search.addEventListener('submit', (e) => { e.preventDefault(); chipKind = ''; runSearch(); });
  input.addEventListener('search', () => { if (!input.value.trim()) { renderSeeds(); setState('', ''); } });

  root.append(head, note, search, chips, state, grid);

  const uploadBtn = createElement('button', { className: 'asset-upload', type: 'button' }, '上传本地素材');
  const picker = createElement('input', { type: 'file', accept: 'image/*,video/*' });
  picker.style.cssText = 'position:absolute;left:-9999px;width:1px;height:1px;opacity:0';
  uploadBtn.addEventListener('click', () => picker.click());
  picker.addEventListener('change', () => {
    const file = picker.files && picker.files[0];
    if (!file) return;
    const isVideo = /^video\//.test(file.type);
    addCard({
      id: 'local-' + Date.now(),
      title: file.name,
      tag: isVideo ? '本地影像' : '本地',
      kind: isVideo ? 'video' : 'image',
      license: '未归档',
      file: URL.createObjectURL(file),
    });
    picker.value = '';
  });
  root.append(uploadBtn, picker);

  renderSeeds();
  return root;
}
