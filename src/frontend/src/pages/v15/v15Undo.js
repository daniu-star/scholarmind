/** 撤销刚才那一次采纳：写回的是一个"回到采纳前"的新版本，旧版本仍在历史里。 */
import { revertProposal } from '../../services/researchApi.js';
import { hardGo } from '../../utils/v15Motion.js';
import { humanizeError } from './v15Errors.js';

const KEY = 'sm_v15_last_apply';

export function lastApply() {
  try {
    const raw = sessionStorage.getItem(KEY);
    const v = raw ? JSON.parse(raw) : null;
    return v && v.proposalId && v.versionId ? v : null;
  } catch {
    return null;
  }
}

function note(root, text, bad) {
  if (!root) return;
  let n = root.querySelector(':scope > .v15-note');
  if (!n) {
    n = document.createElement('div');
    n.className = 'v15-note';
    root.appendChild(n);
  }
  n.textContent = text;
  n.classList.toggle('is-on', true);
  n.classList.toggle('is-bad', !!bad);
}

export function wireUndo(root) {
  if (!root || root.__v15Undo) return;
  root.__v15Undo = true;
  root.addEventListener('click', (ev) => {
    const el = ev.target.closest && ev.target.closest('[data-v15-undo]');
    if (!el) return;
    ev.preventDefault();
    const last = lastApply();
    if (!last) {
      note(root, '没有可撤销的采纳', true);
      return;
    }
    if (el.dataset.busy === '1') return;
    el.dataset.busy = '1';
    note(root, '正在撤销这次采纳…');
    revertProposal(last.proposalId, { expected_version_id: last.versionId })
      .then(() => {
        try { sessionStorage.removeItem(KEY); } catch { /* ignore */ }
        note(root, '已撤销 · 正文回到采纳前');
        setTimeout(() => hardGo('#adopt'), 900);
      })
      .catch((e) => {
        note(root, humanizeError(e).title, true);
        delete el.dataset.busy;
      });
  });
}
