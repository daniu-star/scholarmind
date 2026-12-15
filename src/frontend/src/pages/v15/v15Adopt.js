/**
 * V15 · 逐条采纳接真后端
 *
 * 设计稿里这一屏只有「下一条批注 →」。真流程是三步，而且每步都慢：
 *   1) 建 revision 任务（scope.finding_ids = 选中的几条）
 *   2) run + 轮询到 succeeded，产出 kind=revision_proposal 的 artifact
 *   3) artifact.validation.proposal_id → 读提案（含逐条补丁）→ 给用户看 diff → apply
 *
 * 这一版补三件事：多条一起采纳、跳过落库、写回前的 diff 预览。
 * 没有 token / 没有任务 / 没有命中批注时，退回原来的跳转，不假装采纳。
 */
import {
  createTask, runTask, getTask, getArtifact, getProject,
  applyProposal, getRevisionProposal, newIdempotencyKey,
  getFindingStates, setFindingState,
} from '../../services/researchApi.js';
import { hardGo } from '../../utils/v15Motion.js';
import { humanizeError } from './v15Errors.js';
import { loadFindings, focusFindingRow, loadBlockTexts } from './v15Findings.js';

function codeOf(err) {
  const nested = err && err.data && err.data.error;
  return (nested && nested.code) || (err && err.code) || '';
}

function token() {
  try { return localStorage.getItem('sm_token') || ''; } catch { return ''; }
}
function taskId() {
  try { return sessionStorage.getItem('sm_v15_task') || ''; } catch { return ''; }
}
function note(root, text) {
  let n = root.querySelector('.v15-note');
  if (!n) {
    n = document.createElement('div');
    n.className = 'v15-note';
    root.appendChild(n);
  }
  n.textContent = text;
  n.classList.toggle('is-on', !!text);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitSucceeded(tid, ms = 150000) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) {
    const t = await getTask(tid);
    if (['succeeded', 'failed', 'cancelled'].includes(t.status)) return t;
    await sleep(2000);
  }
  return { status: 'timeout' };
}

function countHunks(applied) {
  if (!applied) return 0;
  const ids = applied.applied_hunk_ids || applied.hunk_ids || applied.applied || [];
  return Array.isArray(ids) ? ids.length : 0;
}

function projectOf(body) {
  if (!body) return null;
  return body.project || body;
}

/** 文档「当前」版本。诊断任务快照的版本在采纳过一次后就过期了。 */
async function resolveCurrentVersion(task) {
  const body = await getProject(task.project_id);
  const docs = (projectOf(body) || {}).documents || [];
  return (docs[0] && docs[0].current_version_id) || '';
}

/* ── 跳过：落后端，换设备也在；本地只是缓存 ─────────────── */
function skipKey(tid) { return 'sm_v15_skip:' + tid; }
function readSkip(tid) {
  try { return new Set(JSON.parse(localStorage.getItem(skipKey(tid)) || '[]')); } catch { return new Set(); }
}
function writeSkip(tid, set) {
  try { localStorage.setItem(skipKey(tid), JSON.stringify([...set])); } catch { /* 隐私模式 */ }
}
/** 用服务端状态覆盖本地缓存（服务端是唯一真相）。 */
async function pullSkip(root, tid) {
  if (!tid || !token()) return false;
  try {
    const body = await getFindingStates(tid);
    const items = (body && (body.items || body)) || {};
    const set = new Set(Object.keys(items).filter((k) => items[k] === 'skipped'));
    writeSkip(tid, set);
    paintSelection(root);
    return true;
  } catch {
    return false; // 离线 / 未登录：继续用本地缓存，不打断编辑
  }
}
/** 写一条处置状态：先改本地让界面立刻响应，失败再回滚并说明。 */
async function pushSkip(root, tid, id, skipped) {
  const set = readSkip(tid);
  const before = new Set(set);
  if (skipped) set.add(id); else set.delete(id);
  writeSkip(tid, set);
  try {
    await setFindingState(tid, id, skipped ? 'skipped' : 'pending');
    return true;
  } catch {
    writeSkip(tid, before);
    paintSelection(root);
    note(root, '跳过没存上 · 检查网络后再试');
    return false;
  }
}

/* ── 选区：默认选中当前行 ─────────────────────────────── */
function rowsOf(root) {
  return [...root.querySelectorAll('.v15-adopt-row[data-finding-id]')];
}
function selOf(root) {
  if (!root.__v15Sel) root.__v15Sel = new Set();
  return root.__v15Sel;
}
function paintSelection(root) {
  const sel = selOf(root);
  const tid = taskId();
  const skip = tid ? readSkip(tid) : new Set();
  rowsOf(root).forEach((row) => {
    const id = row.dataset.findingId;
    row.classList.toggle('is-selected', sel.has(id));
    row.classList.toggle('is-skipped', skip.has(id));
    row.setAttribute('aria-selected', sel.has(id) ? 'true' : 'false');
  });
  const cta = root.querySelector('.v15-cta');
  let label = cta && cta.querySelector('.v15-cta-label');
  if (cta && !label) {
    const text = cta.textContent || '';
    cta.textContent = '';
    label = document.createElement('span');
    label.className = 'v15-cta-label';
    label.textContent = text;
    cta.appendChild(label);
  }
  if (label) {
    // 真数据到位后点下去是「采纳」，按钮就得写采纳；没有真数据时保持设计稿的推进语义
    const real = !!root.dataset.findingCount;
    const want = sel.size > 1
      ? `采纳这 ${sel.size} 条 →`
      : (real ? '采纳这一条 →' : '下一条批注 →');
    // 只在变化时写：每次写 textContent 都会产生 childList 变更，会被外层 MutationObserver 再触发一轮
    if (label.textContent !== want) label.textContent = want;
  }
  if (cta) cta.classList.toggle('is-idle', sel.size === 0);
}

/* ── diff 预览面板（静态帧里不存在，用到才出现）───────── */
function closeDiff(root) {
  const d = root.querySelector('.v15-diff');
  if (d) d.remove();
  root.__v15DiffOpen = false;
}

/**
 * 在段落里找补丁对应的原句，返回 [start, end) 或 null。
 * 后端给的 original_text 与正文常常只差标点（「。」vs「；」）或前缀，所以按「去标点去空白后」再找，
 * 并用索引映射回到原文位置——宁可按宽匹配，也不要因为一个句号就放弃整段预览。
 */
function findSpan(hay, needle) {
  const exact = hay.indexOf(needle);
  if (exact >= 0) return [exact, exact + needle.length];
  const strip = /[\s，。；、：""''（）()「」《》,.;:!?—－]/;
  const map = [];
  let norm = '';
  for (let i = 0; i < hay.length; i += 1) {
    if (strip.test(hay[i])) continue;
    norm += hay[i];
    map.push(i);
  }
  let nn = '';
  for (let i = 0; i < needle.length; i += 1) {
    if (strip.test(needle[i])) continue;
    nn += needle[i];
  }
  if (!nn) return null;
  const hit = norm.indexOf(nn);
  if (hit < 0) return null;
  const a = map[hit];
  const b = map[hit + nn.length - 1] + 1;
  return [a, b];
}

/**
 * 把每个补丁还原成「整段改完的样子」：
 * 补丁只给 original_text / replacement_text，段落原文要从贴进来的段落里找。
 * 找不到就返回空串，调用方跳过整段预览（宁可不给，也不给错的）。
 */
function wholeParas(hunks, ctx) {
  const texts = (ctx && ctx.blocks) || {};
  const picked = (ctx && ctx.picked) || [];
  const list = Object.values(texts);
  return hunks.map((h, i) => {
    const orig = h.original_text || '';
    if (!orig) return '';
    // 优先在对应的 finding 所在块里找，找不到再全局找（补丁与 finding 未必一一对应）
    const first = picked[i];
    const bid = first && first.locator && first.locator.block_id;
    const candidates = bid && texts[bid] ? [texts[bid], ...list] : list;
    for (const t of candidates) {
      if (typeof t !== 'string') continue;
      const para = t.replace(/\s+/g, ' ').trim();
      const span = findSpan(para, orig);
      if (!span) continue;
      // 长段落只截补丁附近的一窗，别从头截——否则句子尾巴被砍掉，读者反而读不懂
      const limit = 240;
      if (para.length <= limit) return { text: para, span };
      const before = 110;
      const start = Math.max(0, span[0] - before);
      const end = Math.min(para.length, Math.max(span[1] + 90, start + limit));
      const head = start > 0 ? '…' : '';
      const tail = end < para.length ? '…' : '';
      return {
        text: head + para.slice(start, end) + tail,
        span: [span[0] - start + head.length, span[1] - start + head.length],
      };
    }
    return '';
  });
}

function openDiff(root, hunks, ctx) {
  closeDiff(root);
  const box = document.createElement('section');
  box.className = 'v15-diff';
  box.setAttribute('role', 'dialog');
  box.setAttribute('aria-label', '写回前的改动预览');

  const head = document.createElement('header');
  head.className = 'v15-diff-head';
  head.innerHTML = '<span class="v15-diff-kicker">改动预览 · 写回前确认</span>'
    + `<span class="v15-diff-count">${hunks.length} 处</span>`;
  box.appendChild(head);

  // 整段预览：把补丁拼回它所在的段落，前后各留一句——
  // 只看「删了什么/加了什么」无法判断改完之后读不读得通。
  const paras = wholeParas(hunks, ctx);

  const list = document.createElement('ol');
  list.className = 'v15-diff-list';
  hunks.forEach((h, i) => {
    const li = document.createElement('li');
    li.className = 'v15-diff-item';
    const no = document.createElement('span');
    no.className = 'v15-diff-no';
    no.textContent = String(i + 1).padStart(2, '0');
    const body = document.createElement('div');
    body.className = 'v15-diff-body';
    const del = document.createElement('p');
    del.className = 'v15-diff-del';
    del.textContent = h.original_text;
    const ins = document.createElement('p');
    ins.className = 'v15-diff-ins';
    ins.textContent = h.replacement_text;
    body.append(del, ins);
    if (h.reason) {
      const why = document.createElement('p');
      why.className = 'v15-diff-why';
      why.textContent = h.reason;
      body.appendChild(why);
    }
    // 这一段改完长什么样：命中的原文换成新句，其余原样
    const para = paras[i];
    if (para && para.text) {
      const p = document.createElement('p');
      p.className = 'v15-diff-para';
      const [a, b] = para.span;
      p.append(document.createTextNode(para.text.slice(0, a)));
      const mark = document.createElement('span');
      mark.className = 'v15-diff-para-mark';
      mark.textContent = h.replacement_text;
      p.append(mark, document.createTextNode(para.text.slice(b)));
      body.appendChild(p);
    }
    li.append(no, body);
    list.appendChild(li);
  });
  box.appendChild(list);

  const foot = document.createElement('footer');
  foot.className = 'v15-diff-foot';
  const ok = document.createElement('button');
  ok.type = 'button';
  ok.className = 'v15-diff-ok';
  ok.textContent = '写回正文';
  const no = document.createElement('button');
  no.type = 'button';
  no.className = 'v15-diff-no-btn';
  no.textContent = '先不写回';
  foot.append(ok, no);
  box.appendChild(foot);
  root.appendChild(box);
  root.__v15DiffOpen = true;
  ok.focus();
  return { box, ok, no };
}

/* ── 主流程：选中若干条 → 建任务 → 读提案 → diff → 写回 ── */
async function adoptSelected(root) {
  const tid = taskId();
  if (!tid) { note(root, '这一屏要先有一份稿子：回工作台上传后再来采纳。'); return null; }

  const sel = selOf(root);
  if (!sel.size) { note(root, '先在左边选一条批注'); return null; }

  const task = await getTask(tid);
  if (!task || !task.project_id) { note(root, '这份任务缺少项目信息，重新上传一次再采纳。'); return null; }
  const snapshot = task.snapshot_summary
    && task.snapshot_summary.input_version_ids
    && task.snapshot_summary.input_version_ids.document_version_id;
  // 批注属于「诊断时的那个版本」：revision 任务必须用它，否则后端判 PROJECT_DOCUMENT_MISMATCH。
  // 文档已经往前走（上一次采纳成功）时，由 apply 的 409 触发重诊断，而不是在这里猜版本。
  const version = snapshot || (await resolveCurrentVersion(task).catch(() => ''));
  if (!version) { note(root, '找不到这份稿子的当前版本，重新上传一次再采纳。'); return null; }

  const data = await loadFindings(tid).catch(() => null);
  // 段落原文用来做「整段预览」；查不到就退化成只看补丁
  if (!root.__v15Blocks) {
    root.__v15Blocks = await loadBlockTexts(tid).catch(() => ({})) || {};
  }
  const byId = new Map(((data && data.items) || []).map((f) => [f.id, f]));
  const picked = [...sel].map((id) => byId.get(id)).filter(Boolean);
  if (!picked.length) { note(root, '所选批注已不在这一版诊断里，刷新后再选'); return null; }

  note(root, picked.length > 1 ? `正在生成 ${picked.length} 条修改…` : '正在生成修改…');
  const created = await createTask({
    schema_version: '1.0',
    project_id: task.project_id,
    kind: 'revision',
    objective: '按选定的诊断项修改正文',
    input: { document_version_id: version },
    scope: { finding_ids: picked.map((f) => f.id) },
    constraints: { review_mode: 'single', journal_style: 'generic' },
  }, newIdempotencyKey());
  await runTask(created.task_id);
  const done = await waitSucceeded(created.task_id);
  if (done.status !== 'succeeded') {
    note(root, done.status === 'timeout' ? '修改超过两分半还没回来，稍后重试' : '这次修改没跑成，已保留原稿');
    return null;
  }

  const artifactId = (done.artifact_ids || [])[0];
  const artifact = artifactId ? await getArtifact(artifactId) : null;
  const proposalId = artifact && artifact.validation && artifact.validation.proposal_id;
  if (!proposalId) { note(root, '修改跑完了但没拿到提案编号，先不写回正文'); return null; }

  const proposal = await getRevisionProposal(proposalId).catch(() => null);
  const hunks = (proposal && proposal.hunks) || [];
  if (!hunks.length) { note(root, '提案里没有可写回的补丁，原稿保持不动'); return null; }

  note(root, '改动已生成 · 看一眼再写回');
  const { ok, no } = openDiff(root, hunks, { blocks: root.__v15Blocks || {}, picked });
  const choice = await new Promise((resolve) => {
    ok.addEventListener('click', () => resolve('apply'), { once: true });
    no.addEventListener('click', () => resolve('cancel'), { once: true });
  });
  closeDiff(root);
  if (choice !== 'apply') {
    note(root, '没有写回 · 提案已保留，随时可再采纳');
    return null;
  }

  note(root, '正在写回正文…');
  const applied = await applyProposal(proposalId, {
    expected_version_id: proposal.base_version_id || version,
    hunk_ids: hunks.map((h) => h.id),
  });
  try {
    sessionStorage.setItem(
      'sm_v15_last_apply',
      JSON.stringify({ proposalId, versionId: applied.new_version_id || proposal.base_version_id || '', taskId: taskId() })
    );
  } catch { /* 无痕模式：没有存储也能继续 */ }
  const n = countHunks(applied) || hunks.length;
  note(root, `已采纳 · 写回 ${n} 处修改 · 第 ${(picked[0].locator?.block_ordinal ?? 0) + 1} 段`);
  // 采纳成功的这几条不再需要跳过记录（服务端同步撤销）
  const tid2 = taskId();
  if (tid2) {
    const skip = readSkip(tid2);
    const cleared = picked.filter((f) => skip.delete(f.id));
    if (cleared.length) {
      writeSkip(tid2, skip);
      cleared.forEach((f) => {
        setFindingState(tid2, f.id, 'pending').catch(() => {});
      });
    }
  }
  selOf(root).clear();
  return { applied: true, count: n };
}

export function wireAdoptActions(root) {
  if (!root || root.__v15Adopt) return;
  root.__v15Adopt = true;

  const cta = root.querySelector('.v15-cta');
  const started = () => {
    if (!root.dataset.findingId) return;
    const sel = selOf(root);
    if (!sel.size) sel.add(root.dataset.findingId);
    paintSelection(root);
  };
  started();
  // 服务端是处置状态的唯一真相：进屏先拉一次，换设备打开也能看到之前的跳过
  pullSkip(root, taskId());

  // 真实批注是异步绑进来的：它们出现后自动选中第一条，并保持勾选状态
  // 注意：paintSelection 也会改 DOM，回调里用 microtask 合并，避免观察者自触发死循环
  let queued = false;
  const obs = new MutationObserver(() => {
    if (queued) return;
    queued = true;
    queueMicrotask(() => {
      queued = false;
      const rows = rowsOf(root);
      if (!rows.length) return;
      const sel = selOf(root);
      if (!sel.size) {
        const first = root.dataset.findingId && rows.some((r) => r.dataset.findingId === root.dataset.findingId)
          ? root.dataset.findingId
          : rows[0].dataset.findingId;
        if (first) sel.add(first);
      }
      paintSelection(root);
    });
  });
  obs.observe(root, { childList: true, subtree: true });

  // 行点击：切换选中；行内「跳过」：落库并移出选区
  root.addEventListener('click', (ev) => {
    const skipBtn = ev.target.closest('.v15-skip');
    const row = ev.target.closest('.v15-adopt-row[data-finding-id]');
    if (!row) return;
    const id = row.dataset.findingId;
    const tid = taskId();
    const sel = selOf(root);
    if (skipBtn) {
      ev.preventDefault();
      ev.stopPropagation();
      if (!tid) return;
      const skipping = !readSkip(tid).has(id);
      sel.delete(id);
      paintSelection(root);
      note(root, skipping ? '这条先跳过' : '已取消跳过');
      pushSkip(root, tid, id, skipping).then((ok) => {
        if (ok) note(root, skipping ? '这条先跳过 · 已同步，换设备也在' : '已取消跳过');
      });
      return;
    }
    if (tid && readSkip(tid).has(id)) return;
    if (!token()) return;
    ev.preventDefault();
    if (sel.has(id)) sel.delete(id); else sel.add(id);
    paintSelection(root);
    note(root, sel.size ? `已选 ${sel.size} 条` : '还没选批注');
  });

  if (!cta) return;
  cta.dataset.v15Adopt = '1';

  // 键盘连续浏览：↑/↓ 换到上一条/下一条批注，空格勾选，⏎ 等同点 CTA。
  // 手机与触屏不依赖它；桌面用户不必每改一条就回总览重进。
  const rowIndex = () => rowsOf(root).findIndex((r) => r.classList.contains('is-cursor'));
  const moveCursor = (delta) => {
    const rows = rowsOf(root);
    if (!rows.length) return;
    let i = rowIndex();
    i = i < 0 ? (delta > 0 ? 0 : rows.length - 1) : i + delta;
    i = Math.max(0, Math.min(rows.length - 1, i));
    rows.forEach((r, k) => r.classList.toggle('is-cursor', k === i));
    rows[i].scrollIntoView({ block: 'nearest' });
    const id = rows[i].dataset.findingId;
    if (id) root.dataset.findingId = id;
    // 纸页与页脚一起切到这一条，否则键盘选到第 5 条、正文还停在第 1 条
    const moved = focusFindingRow(root, id);
    if (root.__v15Index) root.__v15Index.cursor(i);
    note(root, `${i + 1} / ${rows.length} · ${
      rows[i].classList.contains('is-skipped') ? '已跳过' : '空格勾选 · ⏎ 采纳'
    }${moved ? '' : ' · 正文没能切过去'}`);
  };
  const onKey = (ev) => {
    if (!root.isConnected || !root.classList.contains('active')) return;
    if (root.__v15DiffOpen) return; // 面板开着时由面板自己处理
    const tag = (ev.target && ev.target.tagName) || '';
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;
    if (ev.key === 'ArrowDown' || ev.key === 'j') { ev.preventDefault(); moveCursor(1); return; }
    if (ev.key === 'ArrowUp' || ev.key === 'k') { ev.preventDefault(); moveCursor(-1); return; }
    if (ev.key === ' ') {
      const row = rowsOf(root)[Math.max(0, rowIndex())];
      if (!row) return;
      ev.preventDefault();
      row.click();
      return;
    }
    if (ev.key === 'Enter') {
      ev.preventDefault();
      cta.click();
    }
  };
  // 挂在 document 上：页面根节点不可聚焦，挂在 root 上收不到按键
  document.addEventListener('keydown', onKey);
  const stopKeys = () => {
    if (root.isConnected) return;
    document.removeEventListener('keydown', onKey);
    clearInterval(keysTimer);
  };
  const keysTimer = setInterval(stopKeys, 500);

  cta.addEventListener('click', async (ev) => {
    if (!token()) return; // 没登录：走原来的跳转
    ev.preventDefault();
    if (root.__v15Busy) return;
    root.__v15Busy = true;
    try {
      const res = await adoptSelected(root);
      if (res && res.applied) {
        await sleep(1400);
        hardGo('#evidence');
      }
    } catch (e) {
      const code = codeOf(e);
      if (/VERSION_CONFLICT|PROJECT_DOCUMENT_MISMATCH/.test(code)) {
        // 稿子已经改过：旧诊断作废，重读当前版本再回来采纳
        note(root, '稿子改过了 · 正在重新读这份稿子');
        const task = await getTask(taskId()).catch(() => null);
        const version = task ? await resolveCurrentVersion(task).catch(() => '') : '';
        if (!task || !version) { note(root, '重读没起来 · 回工作台再试一次'); return; }
        const created = await createTask({
          schema_version: '1.0',
          project_id: task.project_id,
          kind: 'review',
          objective: '重读这份稿子，给出可采纳的批注',
          input: { document_version_id: version },
          constraints: { review_mode: 'single', journal_style: 'generic' },
        }, newIdempotencyKey());
        await runTask(created.task_id);
        try { sessionStorage.setItem('sm_v15_task', created.task_id); } catch { /* 隐私模式 */ }
        hardGo('#diagnosing');
        return;
      }
      const h = humanizeError(e);
      note(root, `${h.title} · ${h.advice}`);
      if (/PAYMENT_REQUIRED|ENTITLEMENT_REQUIRED/.test(code)) {
        await sleep(2200);
        hardGo('#paywall');
      }
    } finally {
      root.__v15Busy = false;
    }
  });
}
