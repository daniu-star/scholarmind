/**
 * V15 · 上传稿件
 *
 * 「上传稿件」以前只是个跳到 #workspace 的链接——那是原型。这一步接真接口：
 *   建项目 → 上传文档 → 建 review 任务 → 触发执行 → 带着 taskId 进 #diagnosing
 *
 * 没登录、或后端不在时，退回原来的 #workspace（老工作区里有完整的登录与上传），
 * 不把用户挡在一个点了没反应的主按钮上。
 */
import {
  createProject,
  uploadDocument,
  createTask,
  runTask,
  newIdempotencyKey,
} from '../../services/researchApi.js';
import { hardGo } from '../../utils/v15Motion.js';
import { humanizeError } from './v15Errors.js';

const ACCEPT = '.docx,.doc,.pdf,.md,.txt';
const MAX_BYTES = 20 * 1024 * 1024;

function token() {
  try { return localStorage.getItem('sm_token') || ''; } catch { return ''; }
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

function pick() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = ACCEPT;
    input.style.cssText = 'position:fixed;left:-9999px;top:0;opacity:0';
    document.body.appendChild(input);
    input.addEventListener('change', () => {
      const f = input.files && input.files[0];
      input.remove();
      resolve(f || null);
    }, { once: true });
    input.click();
  });
}

async function startReview(file, root) {
  if (file.size > MAX_BYTES) {
    note(root, '这份文件超过 20 MB，先拆分再上传。');
    return;
  }
  // 先走屏、再请求：用户点完立刻看到「正在上传」，不必等 7 秒
  try {
    sessionStorage.setItem('sm_v15_pending', JSON.stringify({ name: file.name, size: file.size, at: Date.now() }));
    sessionStorage.removeItem('sm_v15_task');
  } catch { /* 隐私模式 */ }
  hardGo('#diagnosing');
  window.dispatchEvent(new CustomEvent('v15-upload-start', { detail: { name: file.name } }));
  note(root, '');
  try {
    const project = await createProject({ title: `V15 · ${file.name}` });
    const projectId = project.project?.id || project.id;
    const uploaded = await uploadDocument(projectId, file);
    const doc = uploaded.document || uploaded;
    const versionId = doc.current_version_id
      || doc.document_version_id
      || (doc.versions || [])[0]?.id;
    if (!versionId) throw new Error('上传成功但没拿到文档版本号');

    const accepted = await createTask({
      schema_version: '1.0',
      project_id: projectId,
      kind: 'review',
      objective: '逐段检查证据、口径与措辞，按行号给出批注',
      input: { document_version_id: versionId },
      constraints: { review_mode: 'single' },
    }, newIdempotencyKey());
    const taskId = accepted.task_id || accepted.task?.id || accepted.id;
    if (!taskId) throw new Error('任务受理成功但没拿到任务编号');

    try { sessionStorage.setItem('sm_v15_task', taskId); sessionStorage.removeItem('sm_v15_pending'); } catch { /* 隐私模式 */ }
    // 任务一受理就把进度页接上事件流，再触发执行
    window.dispatchEvent(new CustomEvent('v15-task', { detail: { taskId } }));
    // 无服务器部署没有常驻 worker：受理后由客户端触发执行
    await runTask(taskId);
  } catch (err) {
    const h = humanizeError(err);
    try { sessionStorage.removeItem('sm_v15_pending'); } catch { /* 隐私模式 */ }
    window.dispatchEvent(new CustomEvent('v15-upload-fail', {
      detail: { title: h.title, advice: h.advice, raw: h.raw },
    }));
    note(root, `${h.title}。${h.advice}`);
    window.setTimeout(() => { hardGo('#workspace'); }, 2400);
  }
}

let installed = false;

/** 给页面里的主按钮装一次（同页只装一次） */
export function wireUpload(root) {
  if (root && root.dataset) root.dataset.v15Wired = '1';
  window.__v15Wired = (window.__v15Wired || 0) + 1;
  if (installed) return;
  installed = true;

  document.addEventListener('click', async (e) => {
    const hit = e.target.closest?.('[data-v15-upload]');
    if (!hit) return;
    // 未登录：交给老工作区（那里有登录与完整上传流程）
    if (!token()) return;
    e.preventDefault();
    const page = hit.closest('.page');
    const file = await pick();
    if (!file) return;
    await startReview(file, page || document.body);
  });
}
