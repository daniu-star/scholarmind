/**
 * V15 · 导出版本（05）接真接口
 *
 * 这一屏以前只有设计稿上的「导出 Word →」按钮。真接口是两步：
 *   POST /research/exports  →  { id, kind:'export', download_url, ... }
 *   GET  /research/artifacts/{id}/download  →  docx 二进制（要 Authorization 头）
 *
 * 规矩：
 * - 没登录不拦，走原来的 #workspace（那里有完整登录）
 * - 没有任务时提示「先上传一篇稿子」，不假装导出成功
 * - 变更记录（include_change_log）在没有已采纳提案时后端会 422，
 *   这里先只请求诊断报告，失败按 BACKEND 的原话翻成人话
 */
import {
  getTask,
  getProject,
  exportArtifact,
  newIdempotencyKey,
} from '../../services/researchApi.js';
import { humanizeError } from './v15Errors.js';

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

/** 任务 → 项目 → 当前文档版本 + 这次诊断读的那个版本。 */
async function resolveVersion(tid) {
  const task = await getTask(tid);
  const projectId = task && task.project_id;
  if (!projectId) return null;
  const reviewed = (task.snapshot_summary || {}).input_version_ids || {};
  const taskVersionId = reviewed.document_version_id || '';
  // 后端这一支返回平铺对象（documents 在顶层）；也兼容 {project:{...}} 的老包法
  const body = (await getProject(projectId)) || {};
  const proj = body.project && body.project.documents ? body.project : body;
  const docs = (proj && proj.documents) || [];
  const doc = docs[0];
  const versionId = (doc && doc.current_version_id) || taskVersionId || '';
  if (!versionId) return null;
  return { projectId, versionId, taskVersionId };
}

function filenameOf(headers, fallback) {
  const cd = headers.get('content-disposition') || '';
  const star = /filename\*=UTF-8''([^;]+)/i.exec(cd);
  if (star) return decodeURIComponent(star[1]);
  const plain = /filename="?([^";]+)"?/i.exec(cd);
  return (plain && plain[1]) || fallback;
}

async function download(artifactId) {
  const res = await fetch(`/api/v1/research/artifacts/${encodeURIComponent(artifactId)}/download`, {
    headers: { Authorization: `Bearer ${token()}` },
  });
  if (!res.ok) {
    let body = {};
    try { body = await res.json(); } catch { /* 二进制错误体 */ }
    const err = new Error((body.error && body.error.message) || '导出下载失败');
    err.code = (body.error && body.error.code) || `HTTP_${res.status}`;
    throw err;
  }
  const blob = await res.blob();
  const name = filenameOf(res.headers, 'manuscript.docx');
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
  return { name, bytes: blob.size };
}

function kb(n) {
  return n >= 1024 ? `${(n / 1024).toFixed(0)} KB` : `${n} B`;
}

async function doExport(root, format = 'docx') {
  const tid = taskId();
  if (!tid) {
    note(root, '这一屏要先有一份稿子：回工作台上传后再来导出。');
    return;
  }
  let chain;
  try {
    chain = await resolveVersion(tid);
  } catch (e) {
    note(root, humanizeError(e).title);
    return;
  }
  if (!chain) {
    note(root, '这份任务找不到对应的稿子版本，重新上传一次再导出。');
    return;
  }

  note(root, '正在排版…');
  // 纸页上承诺三件事：Word 修订留痕、批注随文、原样版式。
  // 后端两个附加段（诊断摘要 include_report / 修改记录 include_change_log）各自
  // 依赖「这一版跑过诊断」「这一版采纳过提案」，缺一个就 422 EXPORT_SECTION_UNAVAILABLE。
  // 所以按「两段都要 → 只留修改记录 → 只要原稿」三级降级，而不是一遇 422 就摊手。
  const attempts = [
    { report: true, log: true, kind: 'both' },
    { report: true, log: false, kind: 'report' },
    { report: false, log: true, kind: 'log' },
    { report: false, log: false, kind: 'plain' },
  ];
  let artifact = null;
  let got = null;
  let lastErr = null;
  for (const a of attempts) {
    try {
      artifact = await exportArtifact({
        project_id: chain.projectId,
        document_version_id: chain.versionId,
        format,
        journal_style: 'generic',
        include_report: a.report,
        include_change_log: a.log,
      });
      got = a.kind;
      break;
    } catch (e) {
      lastErr = e;
      const code = (e && e.data && e.data.error && e.data.error.code) || (e && e.code) || '';
      if (code !== 'EXPORT_SECTION_UNAVAILABLE') {
        note(root, humanizeError(e).title);
        return;
      }
      note(root, a.kind === 'both' ? '这一版没有修改记录，换成只带诊断摘要'
        : a.kind === 'report' ? '这一版还没有诊断可引用，换成只带修改记录'
          : '这一版什么都没有可引，只导原稿');
    }
  }
  if (!artifact) {
    note(root, humanizeError(lastErr).title);
    return;
  }

  try {
    const saved = await download(artifact.id);
    const tail = got === 'both'
      ? '含诊断摘要与修改记录'
      : got === 'report'
        ? '含诊断摘要'
        : got === 'log'
          ? '含修改记录，这一版还没有诊断摘要'
          : '只含原稿，跑完诊断或采纳后重导可带留痕';
    note(root, `已导出 ${saved.name}（${kb(saved.bytes)}）· ${tail} · 30 天内可重复导出`);
  } catch (e) {
    note(root, humanizeError(e).title);
  }
}

export function wireExport(root) {
  if (!root || root.__v15Export) return;
  root.__v15Export = true;
  root.addEventListener('click', (ev) => {
    const el = ev.target.closest && ev.target.closest('[data-v15-export]');
    if (!el) return;
    if (!token()) return; // 没登录：走原来的 #workspace
    ev.preventDefault();
    if (el.dataset.busy === '1') return;
    el.dataset.busy = '1';
    doExport(root, el.dataset.v15Export === 'pdf' ? 'pdf' : 'docx').finally(() => { delete el.dataset.busy; });
  });
}
