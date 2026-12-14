/**
 * V15 · 工作台列表接真项目
 *
 * 设计稿那四行是写死的。真界面里「未处理」应该是这篇稿子里还没翻过的批注数，
 * 稿名与时间来自项目本身。规则：
 *   - 没有 token 或请求失败 → 保留设计稿四行（静态帧不动）
 *   - 有数据 → 只改文字，不动坐标、字号、颜色
 *   - 点某一行 → 带着那个项目最近一次 review 任务号进 #review-overview
 */
import { listProjects, listProjectTasks, getFindings } from '../../services/researchApi.js';
import { hardGo } from '../../utils/v15Motion.js';

function token() {
  try { return localStorage.getItem('sm_token') || ''; } catch { return ''; }
}

function seenSet(taskId) {
  try {
    const raw = localStorage.getItem(`sm_v15_seen:${taskId}`) || '[]';
    return new Set(JSON.parse(raw));
  } catch { return new Set(); }
}

/** 相对时间：今天 / 昨天 / N 天前 / 上周 */
export function relTime(iso) {
  const t = Date.parse(iso);
  if (!Number.isFinite(t)) return '刚才';
  const days = Math.floor((Date.now() - t) / 86400000);
  if (days <= 0) return '今天';
  if (days === 1) return '昨天';
  if (days < 7) return `${days} 天前`;
  if (days < 14) return '上周';
  return `${Math.floor(days / 7)} 周前`;
}

async function projectMeta(project) {
  const meta = { title: project.title || '未命名稿件', when: relTime(project.updated_at), n: null, taskId: '' };
  try {
    const { items } = await listProjectTasks(project.id, { limit: 8 });
    const review = (items || [])
      .filter((t) => t.kind === 'review' && t.status === 'succeeded')
      .sort((a, b) => Date.parse(b.updated_at || 0) - Date.parse(a.updated_at || 0))[0];
    if (!review) return meta;
    meta.taskId = review.id;
    const { items: fs, total } = await getFindings(review.id, { limit: 50 });
    const seen = seenSet(review.id);
    const left = (fs || []).filter((f) => !seen.has(f.id)).length;
    meta.n = typeof total === 'number' && (fs || []).length >= total ? left : left;
    return meta;
  } catch {
    return meta;
  }
}

/** 没登录 / 没有项目时，不摆设计稿那四条假稿子 */
function paintEmpty(root, { login }) {
  if (!root || !root.isConnected) return;
  if (root.querySelector('.v15-wb-empty')) return;

  root.querySelectorAll('.v15-wb-row').forEach((r) => { r.style.display = 'none'; });

  const line = document.createElement('p');
  line.className = 'v15-wb-empty';
  line.textContent = login ? '登录后才有稿件' : '还没有稿件';

  const note = document.createElement('p');
  note.className = 'v15-wb-empty-note';
  note.textContent = login
    ? '登录后才能上传、采纳、导出'
    : '上传一篇，三分钟出第一屏批注';

  const cta = document.createElement('a');
  cta.className = 'v15-wb-cta';
  cta.href = login ? '#auth' : '#landing';
  cta.textContent = login ? '登录 / 注册' : '上传第一篇稿件';

  if (login) {
    // 登录后回到校样室，而不是被丢回旧首页
    cta.addEventListener('click', () => {
      try {
        sessionStorage.setItem('sm_after_login', '#workspace');
      } catch { /* 隐私模式 */ }
    });
  } else {
    cta.dataset.v15Upload = '1';
    cta.href = '#landing';
  }

  root.appendChild(line);
  root.appendChild(note);
  root.appendChild(cta);

  const meta = root.querySelector('.v15-wb-meta');
  if (meta) {
    meta.textContent = login ? '未登录 · 导出保留 30 天' : '0 篇稿件 · 导出保留 30 天';
  }
}

export async function bindWorkbench(root) {
  if (!root) return;
  if (!token()) {
    paintEmpty(root, { login: true });
    return;
  }
  let items;
  try {
    const res = await listProjects({ limit: 4 });
    items = (res && res.items) || [];
  } catch {
    // 有登录但请求失败：说清是网络问题，不摆假数据
    paintEmpty(root, { login: false });
    const note = root.querySelector('.v15-wb-empty-note');
    if (note) note.textContent = '稿子没读出来 · 刷新这页再试';
    return;
  }
  if (!items.length) {
    paintEmpty(root, { login: false });
    return;
  }

  const metas = await Promise.all(items.map(projectMeta));
  const rows = root.querySelectorAll('.v15-wb-row');
  // 项目不够四行时，剩下的行是设计稿的占位文字 —— 必须收掉，不能留假稿子
  rows.forEach((row, i) => { if (i >= metas.length) row.style.display = 'none'; });
  metas.slice(0, rows.length).forEach((m, i) => {
    const row = rows[i];
    const num = row.querySelector('.v15-wb-num');
    const name = row.querySelector('.v15-wb-name');
    const when = row.querySelector('.v15-wb-when');
    if (name) name.textContent = m.title;
    if (when) when.textContent = m.when;
    if (num) num.textContent = m.n == null ? '—' : String(m.n);
    if (m.taskId) {
      row.dataset.taskId = m.taskId;
      row.setAttribute('href', '#review-overview');
    }
    row.removeAttribute('data-state');
    if (i === metas.length - 1 && m.n === 0) row.dataset.state = 'exported';
  });

  const meta = root.querySelector('.v15-wb-meta');
  if (meta) {
    const open = metas.filter((m) => (m.n || 0) > 0).length;
    const total = items.length;
    meta.textContent = `${total} 篇稿件 · ${open} 篇在改 · 导出保留 30 天`;
  }

  root.addEventListener('click', (ev) => {    const row = ev.target.closest && ev.target.closest('.v15-wb-row');
    if (!row) return;
    const tid = row.dataset.taskId;
    if (!tid) return;
    try { sessionStorage.setItem('sm_v15_task', tid); } catch { /* 隐私模式 */ }
    ev.preventDefault();
    hardGo('#review-overview');
  });
}
