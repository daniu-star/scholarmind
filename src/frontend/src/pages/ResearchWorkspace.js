// R1-T18 · 研究工作区单页：上传 → 确认范围 → 全文诊断 → 问题与依据 → 选择目标 → 采纳修改 → 导出
// 只使用原生 DOM（utils/dom.js 的 createElement）与既有按钮/颜色变量，不引入第三方依赖。
import { createElement } from '../utils/dom.js';
import { state } from '../app/store.js';
import { navigateTo } from '../app/router.js';
import { showToast, showConfirmDialog } from '../components/ConfirmDialog.js';
import { captureNavToken, isStale } from '../utils/navGuard.js';
import { iconArrowLeft, iconRefresh, iconDownload } from '../utils/icons.js';
import { PoetryScene, STAGE_POEMS } from '../components/research/PoetryScene.js';
import {
  getCapabilities,
  listProjects,
  createProject,
  updateProject,
  getProject,
  uploadDocument,
  createTask,
  getTask,
  getFindings,
  listTaskEventBatch,
  cancelTask,
  resumeTask,
  retryTask,
  getArtifact,
  getArtifactText,
  applyProposal,
  getRevisionProposal,
  exportArtifact,
  downloadArtifact,
  createDataNote,
  listProjectTasks,
  listDocumentTables,
  runTask,
  newIdempotencyKey,
  discoverSources,
  listSources,
  createSource,
} from '../services/researchApi.js';
import {
  button,
  capabilityIndex,
  dimensionLabel,
  formatBytes,
  isTerminal,
  notice,
  pill,
  shortId,
} from '../components/research/shared.js';
import {
  CapabilityPanel,
  ErrorState,
  LoadingState,
  UnauthorizedState,
  capabilityLabel,
} from '../components/research/WorkspaceStates.js';
import { ProjectList } from '../components/research/ProjectList.js';
import { DocumentUpload } from '../components/research/DocumentUpload.js';
import { TaskStream } from '../components/research/TaskStream.js';
import { DiagnosisReport } from '../components/research/DiagnosisReport.js';
import { FindingCard } from '../components/research/FindingCard.js';
import { RevisionDiff } from '../components/research/RevisionDiff.js';
import { DataNotePanel } from '../components/research/DataNotePanel.js';

const DIMENSIONS = ['argument', 'method', 'evidence', 'expression', 'format'];
const PRESERVE = ['numbers', 'dates', 'names', 'direct_quotes', 'citations'];
const LEGACY_KEY = 'sm_writing_content';
const STATE_PREFIX = 'sm_research_state_';
const MAX_RECONNECTS = 40;

// ── 页面级状态（非响应式；所有变更通过 sync/render* 主动刷新） ──────────
const s = {
  status: 'loading', // loading | unauthorized | error | ready
  error: null,
  capabilities: [],
  capLoading: true,
  capError: null,
  capIndex: new Map(),
  projects: [],
  projectsLoading: true,
  projectsError: null,
  creating: false,
  project: null,
  projectLoadingId: null,
  documents: [],
  selectedDocumentId: null,
  documentLoadingId: null,
  uploading: false,
  uploadProgress: null,
  uploadError: null,
  objective: '',
  sources: [],
  sourcesLoadedFor: null,
  sourcesLoading: false,
  sourcesError: null,
  discovery: { query: '', running: false, error: null, items: [], note: '', degraded: null },
  dimensions: new Set(DIMENSIONS),
  mode: 'flash',
  review: { taskId: null, task: null, findings: [], loading: false, error: null },
  revision: {
    taskId: null,
    task: null,
    artifact: null,
    validation: null,
    markdown: '',
    loading: false,
    error: null,
    applyState: 'idle',
    applyError: null,
    conflict: false,
    applyResult: null,
    proposal: null,
    proposalLoading: false,
    proposalError: null,
    selectedHunkIds: [],
  },
  activeTaskId: null,
  streamSeq: null,
  streamAbort: null,
  reconnectTimer: null,
  selectedFindingIds: new Set(),
  exporting: false,
  exportError: null,
  exportResult: null,
  note: {
    values: { xColumn: '', yColumns: '', tableIndex: 0 },
    columns: [],
    tableCount: 0,
    tableVersionId: null,
    tableOptions: [],
    tableLoading: false,
    tableError: null,
    loading: false,
    error: null,
    result: null,
  },
  importingLegacy: false,
};

let taskStream = null;
let els = {};
let noteSignature = '';
let styleInjected = false;

// ── 样式（仅本页作用域；rw- 前缀） ──────────────────────────────────
function injectStyles() {
  if (styleInjected || document.getElementById('rw-styles')) {
    styleInjected = true;
    return;
  }
  const style = document.createElement('style');
  style.id = 'rw-styles';
  style.textContent = `
.page-research-workspace { height: calc(100vh - 53px); overflow-y: auto; padding: 18px 20px 56px; background: var(--bg-base); }
.rw-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 16px; }
.rw-header-left { display: flex; align-items: center; gap: 12px; min-width: 0; }
.rw-title-wrap { min-width: 0; }
.rw-title { font-size: var(--text-lg); font-weight: 600; color: var(--text-primary); margin: 0; }
.rw-subtitle-text { margin: 3px 0 0; font-size: var(--text-sm); color: var(--text-secondary); }
.rw-header-right { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; justify-content: flex-end; }
.rw-layout { display: grid; grid-template-columns: 322px minmax(0, 1fr); gap: 16px; align-items: start; }
.rw-main[hidden], .rw-workspace[hidden], .rw-state-layer[hidden], .rw-side[hidden] { display: none !important; }
.rw-side { display: flex; flex-direction: column; gap: 14px; position: sticky; top: 0; }
.rw-main { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
@media (max-width: 1080px) { .rw-layout { grid-template-columns: minmax(0, 1fr); }
  .rw-side { position: static; order: 2; }
  .rw-layout > .rw-main { order: 1; }
  .rw-side-fold { border: 1px solid var(--rw-border, rgba(0,0,0,.12)); border-radius: 12px; padding: 10px 12px; }
  .rw-side-summary { cursor: pointer; font-weight: 600; padding: 2px 0; }
  .rw-side-fold[open] > .rw-side-summary { margin-bottom: 10px; } }
.rw-list-actions { display: flex; justify-content: flex-end; margin: -4px 0 6px; }
.rw-list-actions .btn { font-size: .74rem; padding: 2px 8px; opacity: .75; }
.rw-list-actions .btn:hover { opacity: 1; }
@media (min-width: 1081px) { .rw-side-summary { display: none; } .rw-side-fold { border: 0; padding: 0; } }

.rw-card { background: var(--bg-card); border: 1px solid var(--border); border-radius: var(--radius-md, 10px); overflow: hidden; }
.rw-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; padding: 14px 16px 10px; border-bottom: 1px solid var(--border-subtle, var(--border)); }
.rw-card-title { margin: 0; font-size: var(--text-base); font-weight: 600; color: var(--text-primary); }
.rw-card-sub { margin: 4px 0 0; font-size: var(--text-xs); color: var(--text-secondary); line-height: 1.5; }
.rw-card-actions { display: flex; align-items: center; gap: 6px; flex-shrink: 0; }
.rw-card-body { padding: 14px 16px 16px; display: flex; flex-direction: column; gap: 10px; }
.rw-subtitle { margin: 6px 0 0; font-size: var(--text-sm); font-weight: 600; color: var(--text-primary); }

.rw-pill { display: inline-flex; align-items: center; gap: 4px; padding: 1px 8px; border-radius: 999px; font-size: var(--text-xs); line-height: 1.7; border: 1px solid transparent; white-space: nowrap; }
.rw-tone-green { color: var(--accent-green); background: rgba(63,185,80,0.10); border-color: rgba(63,185,80,0.28); }
.rw-tone-amber { color: var(--accent-brand); background: rgba(245,158,11,0.10); border-color: rgba(245,158,11,0.28); }
.rw-tone-red { color: var(--accent-red); background: rgba(208,90,82,0.10); border-color: rgba(208,90,82,0.30); }
.rw-tone-blue { color: var(--accent-blue); background: rgba(74,138,212,0.10); border-color: rgba(74,138,212,0.28); }
.rw-tone-gray { color: var(--text-secondary); background: rgba(142,152,162,0.10); border-color: var(--border); }
.rw-tone-purple { color: var(--accent-purple); background: rgba(155,133,200,0.10); border-color: rgba(155,133,200,0.28); }

.rw-banner { border: 1px solid var(--border); border-left-width: 3px; border-radius: 8px; padding: 9px 12px; display: flex; flex-direction: column; gap: 4px; }
.rw-banner-title { font-size: var(--text-sm); font-weight: 600; }
.rw-banner-text { font-size: var(--text-xs); color: var(--text-secondary); line-height: 1.6; }
.rw-banner-actions { display: flex; gap: 8px; margin-top: 4px; flex-wrap: wrap; }
.rw-banner.rw-tone-red { border-left-color: var(--accent-red); }
.rw-banner.rw-tone-amber { border-left-color: var(--accent-brand); }
.rw-banner.rw-tone-green { border-left-color: var(--accent-green); }
.rw-banner.rw-tone-blue { border-left-color: var(--accent-blue); }
.rw-banner.rw-tone-gray { border-left-color: var(--text-tertiary); }
.rw-banner.rw-tone-purple { border-left-color: var(--accent-purple); }

.rw-btn { display: inline-flex; align-items: center; gap: 6px; }
.rw-btn-danger { color: var(--accent-red); border-color: rgba(208,90,82,0.45); }
.rw-btn-danger:hover { background: rgba(208,90,82,0.12); }
.rw-icon { display: inline-flex; align-items: center; justify-content: center; }
.rw-input { width: 100%; background: var(--bg-input); border: 1px solid var(--border); color: var(--text-primary); border-radius: 7px; padding: 7px 10px; font-size: var(--text-sm); font-family: inherit; }
.rw-input:focus { outline: none; border-color: var(--accent-brand); }
.rw-input:disabled { opacity: 0.55; cursor: not-allowed; }
.rw-field { display: flex; flex-direction: column; gap: 5px; }
.rw-label { font-size: var(--text-xs); color: var(--text-secondary); font-weight: 600; letter-spacing: 0.02em; }
.rw-hint { font-size: var(--text-xs); color: var(--text-secondary); line-height: 1.55; }
.rw-hint-error { color: var(--cinnabar-text, var(--accent-red)); }
.rw-sub-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: var(--text-sm); font-weight: 600; color: var(--text-primary); margin-top: 4px; }
.rw-src-search { display: flex; gap: 8px; align-items: center; }
.rw-src-search .rw-input { flex: 1 1 auto; min-width: 0; }
.rw-src-results, .rw-src-saved { display: flex; flex-direction: column; gap: 8px; }
.rw-src-saved { border-top: 1px dashed var(--border); padding-top: 10px; }
.rw-src-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.rw-src-item { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; padding: 8px 10px; border: 1px solid var(--border); border-radius: 8px; background: var(--bg-elevated, var(--bg-card)); }
.rw-src-main { display: flex; flex-direction: column; gap: 3px; min-width: 0; }
.rw-src-title { font-size: var(--text-sm); color: var(--text-primary); line-height: 1.45; overflow-wrap: anywhere; }
.rw-src-meta { font-size: var(--text-xs); color: var(--text-secondary); overflow-wrap: anywhere; }
.rw-src-tags { display: flex; gap: 6px; flex-wrap: wrap; margin-top: 2px; }
.rw-src-item .btn, .rw-src-item .rw-btn { flex-shrink: 0; }
.rw-field-error { margin: 4px 0 0; font-size: var(--text-xs); color: var(--accent-red); }
.rw-small { font-size: var(--text-xs); }
.rw-muted { color: var(--text-secondary); }
.rw-mono { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.rw-mono-list li { font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; font-size: var(--text-xs); }
.rw-disabled { opacity: 0.55; pointer-events: none; }
.rw-check { accent-color: var(--accent-brand); width: 15px; height: 15px; margin-top: 2px; }
.rw-spinner { width: 22px; height: 22px; border-radius: 50%; border: 2px solid var(--border); border-top-color: var(--accent-brand); animation: rw-spin 0.8s linear infinite; display: inline-block; }
.rw-spinner-sm { width: 13px; height: 13px; border-width: 2px; }
@keyframes rw-spin { to { transform: rotate(360deg); } }
.rw-inline-busy { display: flex; align-items: center; gap: 8px; font-size: var(--text-xs); color: var(--text-secondary); }

.rw-create-form { display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.rw-create-form .rw-input { flex: 1 1 150px; }
.rw-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 6px; }
.rw-list-item { width: 100%; text-align: left; display: flex; flex-direction: column; gap: 4px; background: var(--bg-elevated); border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; cursor: pointer; color: var(--text-primary); font-family: inherit; }
.rw-list-item:hover { border-color: var(--border-hover); }
.rw-list-item-active { border-color: var(--accent-brand); background: var(--accent-brand-dim); }
.rw-list-item-loading { opacity: 0.7; cursor: progress; }
.rw-list-top { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.rw-list-title { display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-sm); font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rw-list-check { font-size: var(--text-xs); color: var(--accent-brand); border: 1px solid rgba(245,158,11,0.4); border-radius: 999px; padding: 0 6px; }
.rw-list-meta { font-size: var(--text-xs); color: var(--text-secondary); }
.rw-list-warn { font-size: var(--text-xs); color: var(--accent-brand); line-height: 1.5; }
.rw-list-err { font-size: var(--text-xs); color: var(--accent-red); line-height: 1.5; }
.rw-upload-row { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
.rw-file-input { position: absolute; width: 1px; height: 1px; opacity: 0; overflow: hidden; }
.rw-legacy { display: flex; flex-direction: column; gap: 6px; }

.rw-state { display: flex; flex-direction: column; align-items: center; gap: 8px; text-align: center; padding: 48px 20px; color: var(--text-secondary); }
.rw-state-icon { color: var(--accent-brand); margin-bottom: 4px; }
.rw-state-title { margin: 0; font-size: var(--text-md); color: var(--text-primary); font-weight: 600; }
.rw-state-text { margin: 0; font-size: var(--text-sm); max-width: 520px; line-height: 1.6; }
.rw-state-meta { margin: 0; font-size: var(--text-xs); font-family: ui-monospace, Menlo, Consolas, monospace; color: var(--text-tertiary); }
.rw-state-actions { display: flex; gap: 8px; margin-top: 8px; flex-wrap: wrap; justify-content: center; }
.rw-loading { padding-top: 72px; }
.rw-unauthorized { padding-top: 56px; }

.rw-stepper { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; padding: 10px 14px; background: var(--bg-card); border: 1px solid var(--border); border-radius: 10px; }
.rw-step { -webkit-appearance: none; appearance: none; background: transparent; font: inherit; cursor: pointer; }
.rw-step:focus-visible { outline: 2px solid var(--accent-brand); outline-offset: 2px; }
.rw-sec-flash { box-shadow: 0 0 0 2px var(--accent-brand), 0 0 0 6px var(--accent-brand-dim); border-radius: 10px; }
.rw-next { min-width: 96px; }
.rw-step { display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-xs); color: var(--text-secondary); padding: 3px 9px; border-radius: 999px; border: 1px solid transparent; }
.rw-step-index { width: 17px; height: 17px; border-radius: 50%; border: 1px solid var(--border); display: inline-flex; align-items: center; justify-content: center; font-size: 10px; }
.rw-step-done { color: var(--accent-green); border-color: rgba(63,185,80,0.3); }
.rw-step-current { color: var(--accent-brand); border-color: rgba(245,158,11,0.4); background: var(--accent-brand-dim); }
.rw-step-sep { color: var(--text-tertiary); font-size: 11px; }

.rw-scope-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px; }
.rw-scope-dims { display: flex; flex-wrap: wrap; gap: 6px 14px; }
.rw-dim { display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-sm); color: var(--text-primary); }
.rw-scope-note { display: flex; flex-direction: column; gap: 6px; }
.rw-textarea { width: 100%; min-height: 74px; resize: vertical; background: var(--bg-input); border: 1px solid var(--border); color: var(--text-primary); border-radius: 7px; padding: 8px 10px; font-size: var(--text-sm); font-family: inherit; line-height: 1.6; }
.rw-textarea:focus { outline: none; border-color: var(--accent-brand); }
.rw-select { background: var(--bg-input); border: 1px solid var(--border); color: var(--text-primary); border-radius: 7px; padding: 6px 9px; font-size: var(--text-sm); font-family: inherit; }
.rw-row { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.rw-actions { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; padding-top: 4px; }

.rw-kv { display: flex; flex-direction: column; gap: 0; border: 1px solid var(--border); border-radius: 8px; overflow: hidden; }
.rw-kv-row { display: grid; grid-template-columns: 148px minmax(0, 1fr); gap: 10px; padding: 6px 10px; border-bottom: 1px solid var(--border-subtle, var(--border)); font-size: var(--text-xs); }
.rw-kv-row:last-child { border-bottom: none; }
.rw-kv-key { color: var(--text-secondary); }
.rw-kv-val { color: var(--text-primary); word-break: break-word; }

.rw-lamp-wrap { display: inline-flex; align-items: center; gap: 6px; font-size: var(--text-xs); color: var(--text-secondary); }
.rw-lamp { width: 9px; height: 9px; border-radius: 50%; background: var(--text-tertiary); display: inline-block; }
.rw-lamp-green { background: var(--accent-green); box-shadow: 0 0 6px var(--accent-green-glow); }
.rw-lamp-amber { background: var(--accent-brand); box-shadow: 0 0 6px var(--accent-brand-glow); }
.rw-lamp-red { background: var(--accent-red); box-shadow: 0 0 6px var(--accent-red-glow); }
.rw-lamp-gray { background: var(--text-tertiary); }
.rw-stream-status { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.rw-stream-message { margin: 0; font-size: var(--text-xs); color: var(--text-secondary); min-height: 16px; }
.rw-stream-progress { display: flex; align-items: center; gap: 10px; font-size: var(--text-xs); color: var(--text-secondary); }
.rw-stream-progress[hidden] { display: none; }
.rw-progress-track { flex: 1 1 180px; height: 6px; border-radius: 999px; background: var(--bg-input); overflow: hidden; }
.rw-progress-fill { height: 100%; width: 0%; background: var(--poem-cinnabar, var(--accent-brand)); transition: width 320ms ease; }
.rw-stream-error { display: flex; flex-direction: column; gap: 8px; }
.rw-stream-error:empty { display: none; }
.rw-stream-controls { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.rw-resume-input { flex: 1 1 220px; }
.rw-log-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; flex-wrap: wrap; }
.rw-log { list-style: none; margin: 0; padding: 0; max-height: 220px; overflow-y: auto; border: 1px solid var(--border); border-radius: 8px; background: var(--bg-input); }
.rw-log-row { display: grid; grid-template-columns: 60px 132px minmax(0, 1fr) 62px; gap: 8px; padding: 3px 9px; font-size: var(--text-xs); border-bottom: 1px solid var(--border-subtle, var(--border)); }
.rw-log-row:last-child { border-bottom: none; }
.rw-log-seq { color: var(--text-tertiary); font-family: ui-monospace, Menlo, Consolas, monospace; }
.rw-log-type { color: var(--accent-blue); font-family: ui-monospace, Menlo, Consolas, monospace; overflow: hidden; text-overflow: ellipsis; }
.rw-log-summary { color: var(--text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rw-log-time { color: var(--text-tertiary); text-align: right; font-family: ui-monospace, Menlo, Consolas, monospace; }

.rw-verdict { display: flex; flex-direction: column; gap: 8px; }
.rw-verdict-line { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.rw-verdict-text { font-size: var(--text-sm); color: var(--text-primary); line-height: 1.6; }
.rw-plain-list { margin: 0; padding-left: 18px; display: flex; flex-direction: column; gap: 3px; font-size: var(--text-xs); color: var(--text-secondary); line-height: 1.55; }
.rw-warn-list li { color: var(--accent-brand); }
.rw-report-block { display: flex; flex-direction: column; gap: 4px; }

.rw-findings { display: flex; flex-direction: column; gap: 10px; }
.rw-findings-bar { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; padding: 8px 10px; border: 1px dashed var(--border-hover); border-radius: 8px; background: var(--bg-elevated); }
.rw-finding { background: var(--bg-elevated); border: 1px solid var(--border); border-left: 3px solid var(--border-hover); border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 8px; }
.rw-finding-critical { border-left-color: var(--accent-red); }
.rw-finding-major { border-left-color: var(--accent-brand); }
.rw-finding-minor { border-left-color: var(--accent-blue); }
.rw-finding-selected { box-shadow: 0 0 0 1px var(--accent-brand) inset; }
.rw-finding-head { display: flex; align-items: flex-start; gap: 9px; }
.rw-finding-label { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; cursor: pointer; }
.rw-finding-body { display: flex; flex-direction: column; gap: 8px; }
.rw-finding-section { display: flex; flex-direction: column; gap: 3px; }
.rw-finding-title { margin: 0; font-size: var(--text-xs); font-weight: 600; color: var(--text-secondary); letter-spacing: 0.02em; }
.rw-finding-text { margin: 0; font-size: var(--text-sm); color: var(--text-primary); line-height: 1.65; white-space: pre-wrap; }
.rw-quote { margin: 0; padding: 6px 10px; border-left: 2px solid var(--border-hover); background: var(--bg-input); color: var(--text-secondary); font-size: var(--text-xs); line-height: 1.6; white-space: pre-wrap; border-radius: 0 6px 6px 0; max-height: 180px; overflow: auto; }
.rw-locator { display: flex; flex-direction: column; gap: 2px; }
.rw-chips { display: flex; flex-wrap: wrap; gap: 5px; }
.rw-src-links { display: flex; flex-direction: column; gap: 6px; }
.rw-src-link { display: flex; align-items: flex-start; justify-content: space-between; gap: 10px; padding: 8px 10px; border: 1px solid var(--border); border-radius: var(--radius-sm); background: var(--bg-elevated); }
.rw-src-link-main { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.rw-src-link-title { font-size: var(--text-sm); color: var(--text-primary); overflow-wrap: anywhere; }
.rw-src-link-meta { font-size: var(--text-xs); color: var(--text-secondary); overflow-wrap: anywhere; }
.rw-src-link-tags { display: flex; flex-wrap: wrap; gap: 4px; flex-shrink: 0; }
.rw-src-gap { display: flex; flex-direction: column; gap: 4px; padding: 8px 10px; border: 1px dashed var(--border); border-radius: var(--radius-sm); }
.rw-src-gap-title { font-size: var(--text-sm); color: var(--cinnabar-text); }
.rw-src-gap-list { font-size: var(--text-xs); color: var(--text-secondary); overflow-wrap: anywhere; }
.rw-src-coverage { margin-top: 4px; }
.rw-finding-footer { display: flex; align-items: center; justify-content: flex-end; gap: 10px; flex-wrap: wrap; border-top: 1px solid var(--border-subtle, var(--border)); padding-top: 8px; }
.rw-finding-footer .rw-hint { flex: 1 1 200px; text-align: left; }

.rw-revision .rw-card-body { gap: 12px; }
.rw-hunk-pick { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 8px; }
.rw-hunk-pick-item { display: flex; gap: 10px; align-items: flex-start; padding: 8px 10px; border: 1px solid var(--rw-border, #e5e5e5); border-radius: 8px; }
.rw-hunk-pick-info { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
.rw-hunk-check { margin-top: 3px; }
.note-form { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 10px 14px; }
.note-actions { display: flex; gap: 8px; margin-top: 12px; }
.rw-diff-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
.rw-diff { border: 1px solid var(--border); border-radius: 8px; padding: 8px 10px; background: var(--bg-input); display: flex; flex-direction: column; gap: 6px; }
.rw-diff-head { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.rw-diff-index { font-size: var(--text-xs); font-weight: 700; color: var(--accent-brand); }
.rw-diff-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
@media (max-width: 820px) { .rw-diff-grid { grid-template-columns: 1fr; } }
.rw-diff-block { border-radius: 6px; padding: 7px 9px; border: 1px solid var(--border); min-width: 0; }
.rw-diff-original { background: rgba(208,90,82,0.06); border-color: rgba(208,90,82,0.22); }
.rw-diff-suggestion { background: rgba(63,185,80,0.06); border-color: rgba(63,185,80,0.22); }
.rw-diff-label { font-size: var(--text-xs); color: var(--text-secondary); letter-spacing: 0.06em; margin-bottom: 3px; }
.rw-diff-text { margin: 0; font-size: var(--text-xs); line-height: 1.65; color: var(--text-primary); white-space: pre-wrap; word-break: break-word; font-family: inherit; max-height: 200px; overflow: auto; }
.rw-diff-reason { margin: 0; font-size: var(--text-xs); color: var(--text-secondary); line-height: 1.6; }
.rw-apply-bar { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; border-top: 1px solid var(--border-subtle, var(--border)); padding-top: 10px; }
.rw-apply-bar .rw-hint { flex: 1 1 240px; }
.rw-pre { margin: 0; padding: 10px; background: var(--bg-input); border: 1px solid var(--border); border-radius: 8px; font-size: var(--text-xs); line-height: 1.6; color: var(--text-secondary); white-space: pre-wrap; max-height: 360px; overflow: auto; }

.rw-export-result { display: flex; flex-direction: column; gap: 6px; }
.rw-cap-body { gap: 6px; }
.rw-cap-list { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 5px; }
.rw-cap-row { display: flex; flex-direction: column; gap: 2px; }
.rw-cap-line { display: flex; align-items: center; justify-content: space-between; gap: 8px; font-size: var(--text-xs); color: var(--text-primary); }
.rw-cap-name { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.rw-cap-reason { margin: 0; font-size: var(--text-xs); color: var(--text-secondary); line-height: 1.5; }
`;
  document.head.appendChild(style);
  styleInjected = true;
}

// ── 小工具 ────────────────────────────────────────────────────
function storageKey() {
  const userId = state.auth?.user?.id ?? state.auth?.user?.username ?? 'anon';
  return `${STATE_PREFIX}${userId}`;
}

function loadSaved() {
  try {
    const raw = localStorage.getItem(storageKey());
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function saveState() {
  try {
    localStorage.setItem(storageKey(), JSON.stringify({
      projectId: s.project?.id || null,
      documentId: s.selectedDocumentId,
      reviewTaskId: s.review.taskId,
      revisionTaskId: s.revision.taskId,
      objective: s.objective,
      dimensions: [...s.dimensions],
      mode: s.mode,
      selectedFindingIds: [...s.selectedFindingIds],
    }));
  } catch {
    /* 存储不可用时不影响主流程 */
  }
}

function selectedDoc() {
  return s.documents.find((doc) => doc.id === s.selectedDocumentId) || null;
}

function currentVersionId() {
  if (s.revision.applyResult?.new_version_id) return s.revision.applyResult.new_version_id;
  return selectedDoc()?.current_version_id || null;
}

function capabilityOf(name) {
  return s.capIndex.get(name) || null;
}

function gate(names) {
  const blocked = [];
  const missing = [];
  names.filter(Boolean).forEach((name) => {
    const cap = s.capIndex.get(name);
    if (!cap) {
      missing.push(name);
      return;
    }
    if (cap.status !== 'ready' && cap.status !== 'degraded') blocked.push(cap);
  });
  return { ok: blocked.length === 0, blocked, missing };
}

function gateText(result) {
  return result.blocked
    .map((cap) => `${capabilityLabel(cap.name)}：${cap.reason || '当前不可用'}`)
    .join('；');
}

function parseExt(filename) {
  const index = String(filename || '').lastIndexOf('.');
  return index === -1 ? '' : String(filename).slice(index).toLowerCase();
}

function parserGateFor(filename) {
  const ext = parseExt(filename);
  const names = ['document.parser.text'];
  if (ext === '.pdf') names.push('document.parser.pdf');
  if (ext === '.docx') names.push('document.parser.docx');
  const result = gate(names);
  if (result.ok) return { ok: true };
  return { ok: false, reason: `无法上传：${gateText(result)}。请先启用对应解析能力或改用 .txt / .md 文件。` };
}

function isUnauthorizedError(err) {
  return err?.status === 401 || err?.status === 403;
}

function legacyCandidate() {
  try {
    const raw = localStorage.getItem(LEGACY_KEY);
    if (!raw) return null;
    const text = typeof raw === 'string' ? raw : '';
    const chars = text.replace(/\s/g, '').length;
    return chars > 0 ? { chars, text } : null;
  } catch {
    return null;
  }
}

function setStream(partial) {
  taskStream?.setStream(partial);
}

function stopStream({ silent = false } = {}) {
  if (s.reconnectTimer) {
    clearTimeout(s.reconnectTimer);
    s.reconnectTimer = null;
  }
  if (s.streamAbort) {
    s.streamAbort.abort();
    s.streamAbort = null;
  }
  if (!silent) setStream({ state: 'aborted', message: '已停止本页刷新；任务仍在后台继续，随时可以重新连接。' });
}

// ── 任务快照与流 ───────────────────────────────────────────────
function applySnapshot(task, taskId) {
  const snapshot = { ...(task || {}), id: task?.id || taskId };
  if (taskId === s.review.taskId) s.review.task = snapshot;
  if (taskId === s.revision.taskId) s.revision.task = snapshot;
  taskStream?.setTask(snapshot);
  sync();
  return snapshot;
}

// 任务终态失败必须说出来。
// 以前只把状态角标从「运行中」改成「失败」，原因藏在 warnings/unresolved_items 里，
// 用户看到的是一个没有解释的红点。同一个 taskId + 同一个状态只提示一次，避免轮询刷屏。
const notifiedTerminal = new Map();

function taskFailureReason(task) {
  const detail = Array.isArray(task?.unresolved_items) && task.unresolved_items.length
    ? task.unresolved_items
    : (Array.isArray(task?.warnings) ? task.warnings : []);
  const summary = task?.snapshot_summary || {};
  const fromSummary = summary.error || summary.failure_reason || summary.reason || '';
  const reason = fromSummary || detail.join('；');
  return reason ? String(reason).slice(0, 240) : '';
}

function notifyTaskTerminal(task, label) {
  if (!task || !task.id) return;
  const failed = task.status === 'failed' || task.status === 'cancelled';
  const key = `${task.id}:${task.status}`;
  if (notifiedTerminal.get(task.id) === key) return;
  notifiedTerminal.set(task.id, key);

  if (!failed) return;
  const reason = taskFailureReason(task);
  const title = task.status === 'cancelled' ? '任务已取消' : '任务失败';
  const message = reason ? `${title}：${reason}` : `${title}：服务端没有给出原因，请展开任务事件查看最后一步。`;
  showToast(message, 'error', 6000);
  // 同时进全局提示条：用户切走页面也不会漏掉。
  window.dispatchEvent(new CustomEvent('app:failure', {
    detail: { error: new Error(message) },
  }));
}

async function refreshSnapshot(taskId) {
  try {
    const snapshot = await getTask(taskId);
    applySnapshot(snapshot, taskId);
    notifyTaskTerminal(snapshot, taskId === s.review.taskId ? '审查' : '修改建议');
    if (isTerminal(snapshot.status)) {
      setStream({ state: 'closed', message: '任务已结束，事件流已关闭。' });
      await afterTerminal(taskId, snapshot);
    }
    return snapshot;
  } catch (err) {
    setStream({ state: 'error', message: `读取任务快照失败：${err?.message || err}` });
    return null;
  }
}

async function afterTerminal(taskId, snapshot) {
  if (taskId === s.review.taskId) {
    await loadFindings();
  } else if (taskId === s.revision.taskId) {
    await loadProposal();
  }
  sync();
  saveState();
}

function pause(ms, signal) {
  return new Promise((resolve) => {
    if (signal.aborted) {
      resolve();
      return;
    }
    const timer = setTimeout(() => {
      s.reconnectTimer = null;
      resolve();
    }, ms);
    s.reconnectTimer = timer;
    signal.addEventListener(
      'abort',
      () => {
        clearTimeout(timer);
        s.reconnectTimer = null;
        resolve();
      },
      { once: true }
    );
  });
}

// 事件读取：短轮询 event-batch 游标接口，不用 SSE 长连接。
// 原因：Vercel 函数会把事件流缓冲到响应结束，长连接在隧道下频繁 502；
// 短轮询一次只取游标之后的事件，比反复拉整份任务快照便宜，也不怕断线。
async function runStream(taskId) {
  stopStream({ silent: true });
  const controller = new AbortController();
  s.streamAbort = controller;
  let failures = 0;
  setStream({
    state: 'connecting',
    lastSequence: s.streamSeq,
    message: '正在读取任务进度；任务仍在执行。',
  });

  while (!controller.signal.aborted) {
    let batch = null;
    try {
      batch = await listTaskEventBatch(taskId, {
        afterSequence: s.streamSeq ?? 0,
        signal: controller.signal,
      });
      failures = 0;
    } catch (err) {
      if (err?.name === 'AbortError' || controller.signal.aborted) break;
      if (isUnauthorizedError(err)) {
        setStream({ state: 'error', message: '登录状态失效，事件读取已停止。' });
        s.status = 'unauthorized';
        sync();
        return;
      }
      failures += 1;
      if (failures > MAX_RECONNECTS) {
        setStream({
          state: 'error',
          message: '进度读取连续失败，已暂停；可点击「重新连接」继续，任务不会被取消。',
        });
        return;
      }
      const delay = Math.min(1000 * 2 ** Math.min(failures, 4), 15000);
      setStream({
        state: 'reconnecting',
        lastSequence: s.streamSeq,
        message: `第 ${failures} 次失败：${err?.message || err}；${delay / 1000}s 后重试。`,
      });
      await pause(delay, controller.signal);
      continue;
    }

    if (batch?.status === 'queued') kickTask(taskId);
    // 无服务器平台单次调用有上限：跑满被掐断后任务仍是 running，
    // 租约过期需要有人再触发一次才能从检查点续跑。
    if (batch?.status === 'running') kickTask(taskId, KICK_RESUME_INTERVAL);
    const items = Array.isArray(batch?.items) ? batch.items : [];
    for (const item of items) {
      taskStream?.pushEvent({ id: item.sequence, event: item.type, data: item });
      if (item.sequence !== null && item.sequence !== undefined) s.streamSeq = item.sequence;
      if (item.type && /^task\.(completed|partial|failed|cancelled|needs_input|recoverable)$/.test(item.type)) {
        void refreshSnapshot(taskId);
      }
    }
    if (items.length) {
      setStream({ state: 'open', lastSequence: s.streamSeq, message: `收到 ${items.length} 条事件（#${s.streamSeq}）。` });
    } else {
      setStream({
        state: 'open',
        lastSequence: s.streamSeq,
        message: `暂无新事件（任务 ${batch?.status || '进行中'}）。`,
      });
    }

    if (!items.length && batch?.terminal) {
      await refreshSnapshot(taskId);
      setStream({ state: 'closed', message: '任务已结束，事件读取已停止。' });
      return;
    }
    await pause(items.length ? 600 : 2000, controller.signal);
  }
  setStream({
    state: 'aborted',
    message: '已停止本页刷新；任务仍在后台继续，随时可以重新连接。',
  });
}

// ── 数据加载 ─────────────────────────────────────────────────
async function loadCapabilities() {
  s.capLoading = true;
  renderCapabilities();
  try {
    const data = await getCapabilities();
    s.capabilities = Array.isArray(data?.capabilities) ? data.capabilities : [];
    s.capIndex = capabilityIndex(s.capabilities);
    s.capError = null;
  } catch (err) {
    s.capError = err;
    s.capabilities = [];
    s.capIndex = new Map();
    if (isUnauthorizedError(err)) {
      s.status = 'unauthorized';
    } else {
      // 能力清单是页面判断「能不能做」的唯一依据，读不到就不假装 ready。
      s.status = 'error';
      s.error = err;
    }
  } finally {
    s.capLoading = false;
    renderCapabilities();
    sync();
  }
}

async function loadProjects() {
  const nav = captureNavToken();
  s.projectsLoading = true;
  s.projectsError = null;
  renderProjects();
  try {
    const data = await listProjects({ limit: 50 });
    // 期间用户切页了：不要再用旧结果写状态。
    if (isStale(nav)) return;
    s.projects = Array.isArray(data?.items) ? data.items : [];
    if (data?.next_cursor) {
      showToast('项目较多，这里只显示最近 50 个；可用刷新按钮重新读取。', 'info', 4000);
    }
  } catch (err) {
    s.projectsError = err;
    s.projects = [];
    if (isUnauthorizedError(err)) {
      s.status = 'unauthorized';
    } else {
      s.status = 'error';
      s.error = err;
    }
  } finally {
    if (isStale(nav)) return;
    s.projectsLoading = false;
    s.creating = false;
    renderProjects();
    sync();
    // 第一次进来（没有保存过现场）时自动打开最近的项目：
    // 否则用户看到的是空工作区，还以为功能坏了。
    const saved = loadSaved();
    let wantsNew = false;
    try {
      wantsNew = sessionStorage.getItem('sm_intent') === 'new-project';
      if (wantsNew) sessionStorage.removeItem('sm_intent');
    } catch (err) { /* 忽略 */ }
    if (!s.project && !saved?.projectId && s.projects.length && !wantsNew) {
      void selectProject(s.projects[0].id);
    } else if (wantsNew && !s.project) {
      // 让「新建项目」按钮拿到焦点：用户点进来就是要建，不该先点开一个旧项目。
      setTimeout(() => {
        // loadProjects 是模块级函数，拿不到页面工厂里的 page；根节点在 els.root。
        const input = els.root && els.root.querySelector('.rw-create-form .rw-input');
        if (input && typeof input.focus === 'function') input.focus();
      }, 200);
    }
  }
}

async function selectProject(projectId) {
  s.projectLoadingId = projectId;
  s.uploadError = null;
  renderProjects();
  try {
    const project = await getProject(projectId);
    s.project = project;
    // 首页「继续上次课题」依赖这个字段；此前只读不写，导致按钮永远显示「开始一个课题」。
    state.lastProjectId = project.id;
    s.documents = Array.isArray(project?.documents) ? project.documents : [];
    if (!s.documents.some((doc) => doc.id === s.selectedDocumentId)) {
      // 默认选中最近上传的文档：否则「数据笺/导出」要用户多一次点击才知道能做什么。
      const ready = s.documents.filter((doc) => doc.current_version_id);
      s.selectedDocumentId = ready.length
        ? ready.sort((a, b) => String(b.created_at || '').localeCompare(String(a.created_at || '')))[0].id
        : (s.documents[0]?.id || null);
    }
    s.projects = s.projects.map((item) => (item.id === project.id
      ? { ...item, document_count: project.document_count ?? item.document_count, updated_at: project.updated_at || item.updated_at }
      : item));
  } catch (err) {
    if (isUnauthorizedError(err)) {
      s.status = 'unauthorized';
    } else {
      showToast(`读取项目失败：${err?.message || err}`, 'error', 4000);
    }
  } finally {
    s.projectLoadingId = null;
    await restoreSceneState(projectId);
    renderProjects();
    renderDocs();
    sync();
    saveState();
  }
}

function resetSceneState() {
  s.review = { taskId: null, task: null, findings: [], loading: false, error: null };
  s.revision = {
    taskId: null, task: null, artifact: null, validation: null, markdown: '',
    loading: false, error: null, applyState: 'idle', applyError: null, conflict: false,
    applyResult: null,
  };
  s.selectedFindingIds = new Set();
  s.activeTaskId = null;
  s.streamSeq = null;
  taskStream?.setTask(null);
}

/**
 * 打开项目时恢复该项目最近一次诊断/修改现场。
 *
 * 以前只把 taskId 塞进全局 localStorage，换一个浏览器或清缓存后重开项目，
 * 界面就退回「尚未读取到诊断项」，并把按钮标题写成「诊断任务尚未结束」——
 * 用户看到的是「我的诊断结果没了」。任务本身一直在库里，缺的是一个
 * 「按项目取任务」的入口，所以这里改为向服务端要现场。
 */
async function restoreSceneState(projectId) {
  resetSceneState();
  if (!projectId) return;
  try {
    const data = await listProjectTasks(projectId, { limit: 20 });
    const tasks = Array.isArray(data?.items) ? data.items : [];
    const review = tasks.find((item) => item.kind === 'review');
    if (review) {
      s.review.taskId = review.id;
      s.review.task = review;
      if (isTerminal(review.status)) {
        await loadFindings();
      } else {
        s.activeTaskId = review.id;
        taskStream?.setTask(review);
        runStream(review.id);
      }
    }
    const revision = tasks.find((item) => item.kind === 'revision');
    if (revision) {
      s.revision.taskId = revision.id;
      s.revision.task = revision;
      if (isTerminal(revision.status)) {
        await loadProposal();
      } else if (!s.activeTaskId) {
        s.activeTaskId = revision.id;
        taskStream?.setTask(revision);
        runStream(revision.id);
      }
    }
  } catch (err) {
    if (isUnauthorizedError(err)) s.status = 'unauthorized';
    else s.review.error = err;
  }
}

async function refreshProject(silent = false) {
  if (!s.project?.id) return;
  try {
    const project = await getProject(s.project.id);
    s.project = project;
    s.documents = Array.isArray(project?.documents) ? project.documents : [];
    if (!s.documents.some((doc) => doc.id === s.selectedDocumentId)) s.selectedDocumentId = null;
    s.projects = s.projects.map((item) => (item.id === project.id
      ? { ...item, document_count: project.document_count ?? item.document_count, updated_at: project.updated_at || item.updated_at }
      : item));
    renderProjects();
    renderDocs();
    sync();
  } catch (err) {
    if (!silent) showToast(`刷新项目失败：${err?.message || err}`, 'error', 4000);
  }
}

async function handleUpload(file) {
  s.uploading = true;
  s.uploadProgress = null;
  s.uploadError = null;
  renderDocs();
  try {
    const result = await uploadDocument(s.project.id, file, {
      onProgress: (progress) => {
        s.uploadProgress = progress;
        renderDocs();
      },
    });
    const doc = result?.document || null;
    const version = result?.version || null;
    if (doc && !version) {
      // 上传成功但版本缺失：仍然刷新项目，避免页面伪造解析状态。
      await refreshProject(true);
      showToast('上传成功，但响应中缺少版本信息；已刷新文档列表。', 'info', 4000);
      return;
    }
    await refreshProject(true);
    if (doc) {
      s.selectedDocumentId = doc.id;
      if (result?.reused) showToast('相同内容已上传过，已复用现有版本。', 'success');
      else showToast('上传并解析完成。', 'success');
    }
    if (version?.parse_status === 'partial') {
      showToast('文档仅部分解析：诊断只覆盖已解析内容。', 'info', 5000);
    } else if (version?.parse_status === 'unsupported' || version?.parse_status === 'failed') {
      showToast('文档解析失败或格式不受支持，不能作为诊断输入。', 'error', 5000);
    }
  } catch (err) {
    if (isUnauthorizedError(err)) {
      s.status = 'unauthorized';
    } else {
      s.uploadError = err;
    }
  } finally {
    s.uploading = false;
    renderDocs();
    sync();
    saveState();
  }
}

async function importLegacy() {
  const candidate = legacyCandidate();
  if (!candidate) return;
  const ok = await showConfirmDialog({
    title: '导入旧版本地写作内容',
    message: `将把浏览器里约 ${candidate.chars} 字的内容作为 .md 文件上传到当前项目，并替换当前诊断文档。原 localStorage 内容不会被删除。`,
    confirmText: '导入上传',
    variant: 'info',
  });
  if (!ok) return;
  s.importingLegacy = true;
  const file = new File([candidate.text], 'legacy-writing.md', { type: 'text/markdown' });
  await handleUpload(file);
  s.importingLegacy = false;
  renderDocs();
}

async function loadFindings() {
  if (!s.review.taskId) return;
  s.review.loading = true;
  s.review.error = null;
  renderFindings();
  try {
    const all = [];
    let cursor = null;
    for (let page = 0; page < 10; page += 1) {
      const data = await getFindings(s.review.taskId, { limit: 100, cursor: cursor || undefined });
      const items = Array.isArray(data?.items) ? data.items : [];
      all.push(...items);
      cursor = data?.next_cursor || null;
      if (!cursor) break;
    }
    s.review.findings = all;
    const validIds = new Set(all.map((item) => item.id));
    s.selectedFindingIds = new Set([...s.selectedFindingIds].filter((id) => validIds.has(id)));
  } catch (err) {
    if (isUnauthorizedError(err)) s.status = 'unauthorized';
    else s.review.error = err;
  } finally {
    s.review.loading = false;
    renderFindings();
    sync();
    saveState();
  }
}

async function loadProposal() {
  const taskId = s.revision.taskId;
  if (!taskId) return;
  const snapshot = s.revision.task;
  const artifactIds = Array.isArray(snapshot?.artifact_ids) ? snapshot.artifact_ids : [];
  if (!artifactIds.length) {
    renderProposal();
    return;
  }
  s.revision.loading = true;
  s.revision.error = null;
  renderProposal();
  try {
    let proposals = [];
    for (const id of artifactIds) {
      try {
        const artifact = await getArtifact(id);
        if (artifact?.kind === 'revision_proposal') proposals.push(artifact);
      } catch {
        /* 单个成果读取失败不影响其它成果 */
      }
    }
    if (!proposals.length) {
      s.revision.artifact = null;
      s.revision.validation = null;
      s.revision.markdown = '';
      s.revision.error = new Error('任务未产出 revision_proposal 成果；可查看事件日志或重试任务。');
      return;
    }
    const artifact = proposals[proposals.length - 1];
    s.revision.artifact = artifact;
    s.revision.validation = artifact.validation || {};
    s.revision.markdown = await getArtifactText(artifact.id);
    await loadProposalDetail();
  } catch (err) {
    if (isUnauthorizedError(err)) s.status = 'unauthorized';
    else s.revision.error = err;
  } finally {
    s.revision.loading = false;
    renderProposal();
    sync();
    saveState();
  }
}

// ── 任务创建 ─────────────────────────────────────────────────
function baseTaskPayload(kind) {
  const versionId = currentVersionId();
  return {
    schema_version: '1.0',
    project_id: s.project?.id,
    kind,
    objective: s.objective.trim(),
    input: { document_version_id: versionId, source_ids: [] },
    scope: {
      section_ids: [],
      dimensions: [...s.dimensions],
      finding_ids: [],
    },
    constraints: {
      protected_block_ids: [],
      preserve: PRESERVE,
      journal_style: 'generic',
      no_new_empirical_claims: true,
    },
    mode: s.mode || null,
    skill_ids: [],
  };
}

// 无服务器部署（Vercel 函数 + Postgres）没有常驻 worker：
// 任务受理后必须由客户端触发一次「执行」，否则永远停在 queued。
// 这里做轻量去重（同一任务 15 秒内不重复触发），服务端租约兜底并发。
const KICK_MIN_INTERVAL = 15000;
function kickTask(taskId) {
  if (!taskId) return;
  const now = Date.now();
  const last = s.kickAt?.[taskId] || 0;
  if (now - last < KICK_MIN_INTERVAL) return;
  s.kickAt = { ...(s.kickAt || {}), [taskId]: now };
  setStream({ state: 'running', message: '已开始执行，正在获取进度…' });
  runTask(taskId)
    .then(() => {
      refreshSnapshot(taskId);
    })
    .catch((err) => {
      if (isUnauthorizedError(err)) return;
      setStream({ state: 'error', message: `触发执行失败：${err?.message || err}；稍后会自动重试。` });
    });
}

async function startReview() {
  const versionId = currentVersionId();
  if (!s.project?.id || !versionId) {
    showToast('请先选择项目与文档。', 'error');
    return;
  }
  if (!s.objective.trim()) {
    showToast('请填写诊断目标，最多 4000 字。', 'error');
    return;
  }
  if (!s.dimensions.size) {
    showToast('至少选择一个诊断维度。', 'error');
    return;
  }
  const gateResult = gate(['task.engine', 'task.review', 'model.llm']);
  if (!gateResult.ok) {
    showToast(`无法启动诊断：${gateText(gateResult)}`, 'error', 5000);
    return;
  }
  s.review = { taskId: null, task: null, findings: [], loading: false, error: null };
  s.revision = {
    taskId: null, task: null, artifact: null, validation: null, markdown: '',
    loading: false, error: null, applyState: 'idle', applyError: null, conflict: false, applyResult: null,
    proposal: null, proposalLoading: false, proposalError: null, selectedHunkIds: [],
  };
  s.selectedFindingIds = new Set();
  s.streamSeq = null;
  taskStream?.reset();
  renderFindings();
  renderProposal();
  sync();

  try {
    const accepted = await createTask(baseTaskPayload('review'), newIdempotencyKey());
    s.review.taskId = accepted.task_id;
    s.activeTaskId = accepted.task_id;
    saveState();
    setStream({ state: 'connecting', message: '诊断任务已受理，正在连接事件流…' });
    taskStream?.setTask({ id: accepted.task_id, status: accepted.status || 'queued', kind: 'review', state_revision: accepted.state_revision, attempt_no: 1 });
    runStream(accepted.task_id);
    kickTask(accepted.task_id);
    await refreshSnapshot(accepted.task_id);
    sync();
  } catch (err) {
    if (isUnauthorizedError(err)) {
      s.status = 'unauthorized';
      sync();
      return;
    }
    s.review.error = err;
    taskStream?.setStream({ state: 'error', message: `诊断任务创建失败：${err?.message || err}` });
    sync();
  }
}

async function startRevision(findingIds, note = '') {
  const versionId = currentVersionId();
  if (!s.project?.id || !versionId) {
    showToast('请先选择项目与文档。', 'error');
    return;
  }
  if (!findingIds.length) {
    showToast('请至少选择一个诊断项。', 'error');
    return;
  }
  const gateResult = gate(['task.engine', 'task.revision', 'model.llm']);
  if (!gateResult.ok) {
    showToast(`无法生成修改建议：${gateText(gateResult)}`, 'error', 5000);
    return;
  }
  const picked = s.review.findings.filter((item) => findingIds.includes(item.id));
  const problems = picked.map((item) => `- ${item.problem}`).join('\n');
  const objective = [
    note || '按诊断项修改文档，保持原有论证结构与实证主张。',
    '需要处理的诊断项：',
    problems,
  ].join('\n').slice(0, 4000);

  const payload = { ...baseTaskPayload('revision'), objective };
  payload.scope = { section_ids: [], dimensions: [...s.dimensions], finding_ids: [...findingIds] };

  s.revision.taskId = null;
  s.revision.task = null;
  s.revision.artifact = null;
  s.revision.validation = null;
  s.revision.markdown = '';
  s.revision.error = null;
  s.revision.applyState = 'idle';
  s.revision.applyError = null;
  s.revision.conflict = false;
  s.revision.applyResult = null;
  s.streamSeq = null;
  taskStream?.reset();
  renderProposal();
  sync();

  try {
    const accepted = await createTask(payload, newIdempotencyKey());
    s.revision.taskId = accepted.task_id;
    s.activeTaskId = accepted.task_id;
    saveState();
    setStream({ state: 'connecting', message: '修改建议任务已受理，正在连接事件流…' });
    taskStream?.setTask({ id: accepted.task_id, status: accepted.status || 'queued', kind: 'revision', state_revision: accepted.state_revision, attempt_no: 1 });
    runStream(accepted.task_id);
    kickTask(accepted.task_id);
    await refreshSnapshot(accepted.task_id);
    sync();
  } catch (err) {
    if (isUnauthorizedError(err)) {
      s.status = 'unauthorized';
      sync();
      return;
    }
    s.revision.error = err;
    taskStream?.setStream({ state: 'error', message: `修改建议任务创建失败：${err?.message || err}` });
    sync();
  }
}

async function loadProposalDetail() {
  const proposalId = s.revision.validation?.proposal_id;
  if (!proposalId) {
    s.revision.proposal = null;
    s.revision.selectedHunkIds = [];
    return;
  }
  s.revision.proposalLoading = true;
  s.revision.proposalError = null;
  try {
    const detail = await getRevisionProposal(proposalId);
    s.revision.proposal = detail;
    s.revision.selectedHunkIds = (detail.hunks || []).map((hunk) => hunk.id);
  } catch (err) {
    s.revision.proposal = null;
    s.revision.proposalError = err;
  } finally {
    s.revision.proposalLoading = false;
    renderProposal();
  }
}

function handleToggleHunk(hunkId, checked) {
  const current = new Set(s.revision.selectedHunkIds || []);
  if (checked) current.add(hunkId);
  else current.delete(hunkId);
  s.revision.selectedHunkIds = Array.from(current);
  renderProposal();
}

function handleSelectAllHunks(selectAll) {
  const hunks = s.revision.proposal?.hunks || [];
  s.revision.selectedHunkIds = selectAll ? hunks.map((hunk) => hunk.id) : [];
  renderProposal();
}

async function handleApplySelected(hunkIds) {
  const proposalId = s.revision.validation?.proposal_id;
  const baseVersion = s.revision.validation?.base_version_id;
  if (!proposalId || !baseVersion) {
    showToast('缺少提案 ID 或基准版本，无法应用。', 'error');
    return;
  }
  if (!Array.isArray(hunkIds) || hunkIds.length === 0) {
    showToast('请至少勾选一条补丁。', 'error');
    return;
  }
  const ok = await showConfirmDialog({
    title: `采纳已选 ${hunkIds.length} 条补丁`,
    message: '只会应用你勾选的补丁，并生成一个新的文档版本；未勾选的补丁不会生效。',
    confirmText: '采纳已选',
    variant: 'info',
  });
  if (!ok) return;
  s.revision.applyState = 'applying';
  s.revision.applyError = null;
  s.revision.conflict = false;
  renderProposal();
  try {
    const result = await applyProposal(proposalId, {
      expected_version_id: baseVersion,
      hunk_ids: hunkIds,
    });
    s.revision.applyState = 'applied';
    s.revision.applyResult = result;
    showToast(`已采纳 ${hunkIds.length} 条补丁，生成新文档版本。`, 'success', 4000);
    await refreshProject(true);
    if (result?.new_version_id) {
      const doc = selectedDoc();
      if (doc) s.selectedDocumentId = doc.id;
    }
  } catch (err) {
    s.revision.applyState = 'failed';
    s.revision.applyError = err;
    s.revision.conflict = err?.status === 409 || err?.data?.error?.code === 'VERSION_CONFLICT';
    if (s.revision.conflict) showToast('版本冲突：文档已变化，请重新诊断。', 'error', 5000);
    else showToast(`应用失败：${err?.message || err}`, 'error', 5000);
  } finally {
    renderProposal();
    sync();
  }
}

async function handleApply() {
  const proposalId = s.revision.validation?.proposal_id;
  const baseVersion = s.revision.validation?.base_version_id;
  if (!proposalId || !baseVersion) {
    showToast('缺少提案 ID 或基准版本，无法应用。', 'error');
    return;
  }
  const ok = await showConfirmDialog({
    title: '采纳整份修改提案',
    message: '会应用整份提案并生成新的文档版本。原文档不会被覆盖；若原文已被改动，本次采纳会被拒绝并说明原因。',
    confirmText: '应用整份提案',
    variant: 'info',
  });
  if (!ok) return;
  s.revision.applyState = 'applying';
  s.revision.applyError = null;
  s.revision.conflict = false;
  renderProposal();
  try {
    const result = await applyProposal(proposalId, { expected_version_id: baseVersion, hunk_ids: [] });
    s.revision.applyState = 'applied';
    s.revision.applyResult = result;
    showToast('提案已应用，已生成新文档版本。', 'success', 4000);
    await refreshProject(true);
    if (result?.new_version_id) {
      const doc = selectedDoc();
      if (doc) s.selectedDocumentId = doc.id;
    }
  } catch (err) {
    s.revision.applyState = 'failed';
    s.revision.applyError = err;
    s.revision.conflict = err?.status === 409 || err?.data?.error?.code === 'VERSION_CONFLICT';
    if (s.revision.conflict) showToast('版本冲突：文档已变化，请重新诊断。', 'error', 5000);
    else showToast(`应用失败：${err?.message || err}`, 'error', 5000);
  } finally {
    renderProposal();
    sync();
  }
}

function isChangeLogUnavailable(err) {
  const code = err?.data?.error?.code || err?.data?.code || '';
  return err?.status === 422 && code === 'EXPORT_SECTION_UNAVAILABLE';
}

async function handleExport() {
  const versionId = currentVersionId();
  if (!s.project?.id || !versionId) {
    showToast('请先选择项目与文档。', 'error');
    return;
  }
  const format = els.exportFormat?.value || 'md';
  const gateResult = gate([format === 'docx' ? 'export.docx' : 'export.md']);
  if (!gateResult.ok) {
    s.exportError = new Error(`无法导出：${gateText(gateResult)}`);
    sync();
    return;
  }
  s.exporting = true;
  s.exportError = null;
  s.exportResult = null;
  sync();
  const withChangeLog = Boolean(els.exportIncludeChangeLog?.checked);
  const buildPayload = (includeChangeLog) => ({
    project_id: s.project.id,
    document_version_id: versionId,
    format,
    journal_style: 'generic',
    include_report: Boolean(els.exportIncludeReport?.checked),
    include_change_log: includeChangeLog,
  });
  try {
    let artifact;
    try {
      artifact = await exportArtifact(buildPayload(withChangeLog));
    } catch (err) {
      // 「附带变更记录」只有在当前版本确实有已采纳提案时才有内容可核对。
      // 后端拒绝静默忽略（422 EXPORT_SECTION_UNAVAILABLE）是正确的；这里
      // 不该把用户卡死在一个必然失败的开关上，而是降级重试并说清楚原因。
      if (!withChangeLog || !isChangeLogUnavailable(err)) throw err;
      artifact = await exportArtifact(buildPayload(false));
      if (els.exportIncludeChangeLog) els.exportIncludeChangeLog.checked = false;
      showToast('该版本没有已采纳的修改提案，已按“不含变更记录”导出。', 'info', 6000);
    }
    s.exportResult = artifact;
    showToast('导出成功，可点击下载。', 'success');
  } catch (err) {
    if (isUnauthorizedError(err)) s.status = 'unauthorized';
    else s.exportError = err;
  } finally {
    s.exporting = false;
    sync();
  }
}

async function downloadResult(artifactId) {
  try {
    await downloadArtifact(artifactId);
    showToast('已开始下载。', 'success');
  } catch (err) {
    showToast(`下载失败：${err?.message || err}`, 'error', 5000);
  }
}

async function handleCancel() {
  const task = s.review.task?.status && s.review.taskId === s.activeTaskId ? s.review.task : s.revision.task;
  if (!task?.id) return;
  const ok = await showConfirmDialog({
    title: '取消任务',
    message: '取消会终止服务端任务，且无法继续该任务的产出。若只是想停止页面刷新，请改用「断开本地流」。',
    confirmText: '取消任务',
  });
  if (!ok) return;
  try {
    const snapshot = await cancelTask(task.id);
    applySnapshot(snapshot, task.id);
    showToast('任务已取消。', 'info');
  } catch (err) {
    showToast(`取消失败：${err?.message || err}`, 'error', 5000);
  }
}

async function handleRetry() {
  const task = s.review.taskId === s.activeTaskId ? s.review.task : s.revision.task;
  if (!task?.id || !task.state_revision) return;
  try {
    const accepted = await retryTask(task.id, task.state_revision);
    s.streamSeq = null;
    taskStream?.reset();
    if (task.kind === 'revision' || task.id === s.revision.taskId) {
      s.revision.taskId = accepted.task_id;
      s.activeTaskId = accepted.task_id;
      s.revision.task = null;
      s.revision.artifact = null;
      s.revision.markdown = '';
    } else {
      s.review.taskId = accepted.task_id;
      s.activeTaskId = accepted.task_id;
      s.review.task = null;
      s.review.findings = [];
    }
    saveState();
    sync();
    runStream(accepted.task_id);
    kickTask(accepted.task_id);
    await refreshSnapshot(accepted.task_id);
    showToast(`已重试，新尝试编号 ${accepted.attempt_no ?? ''}`.trim(), 'info');
  } catch (err) {
    const code = err?.data?.error?.code;
    if (code === 'STATE_REVISION_MISMATCH') {
      showToast('任务状态已变化（STATE_REVISION_MISMATCH），请先刷新任务快照再重试。', 'error', 5000);
      await refreshSnapshot(task.id);
    } else {
      showToast(`重试失败：${err?.message || err}`, 'error', 5000);
    }
  }
}

async function handleResume(answer) {
  const task = s.review.taskId === s.activeTaskId ? s.review.task : s.revision.task;
  if (!task?.id) return;
  try {
    const snapshot = await resumeTask(task.id, {
      expected_state_revision: task.state_revision,
      answers: answer ? { user_note: answer } : {},
      supplemental_source_ids: [],
    });
    applySnapshot(snapshot, task.id);
    setStream({ state: 'connecting', message: '已提交补充输入，继续订阅事件流…' });
    runStream(task.id);
    showToast('已提交补充输入。', 'success');
  } catch (err) {
    showToast(`恢复失败：${err?.message || err}`, 'error', 5000);
  }
}

// ── 渲染 ─────────────────────────────────────────────────────
function currentStep() {
  if (!s.project) return 0;
  if (!s.documents.length) return 1;
  // 有文档但一条来源都没存时，先把「来源」摆到眼前：诊断要引用来源，空着手开始只会得到
  // 「无依据」的结论。这一步不阻塞——点步骤条可以直接跳到确认范围。
  if (!s.review.taskId && !s.sources.length) return 2;
  if (!s.review.taskId) return 3;
  if (!isTerminal(s.review.task?.status)) return 4;
  if (!s.review.findings.length) return 5;
  // 诊断项刚出来、还没勾选时，用户仍停在「问题与依据」；只有真的勾了目标
  // 才进入「选择目标」，否则阶段永远不是当前步，诗笺也整体错位一格。
  if (!s.selectedFindingIds.size && !s.revision.taskId) return 5;
  if (!s.revision.taskId) return 6;
  if (!s.revision.applyResult) return 7;
  return 8;
}

// 步骤条同时承担「这是哪一步、下一步在哪」的导航职责；只滚动并聚焦，不替用户触发任务。
const STEP_TARGETS = [
  { id: 'rw-sec-projects', label: '项目' },
  { id: 'rw-sec-upload', label: '上传' },
  { id: 'rw-sec-sources', label: '来源' },
  { id: 'rw-sec-scope', label: '确认范围' },
  { id: 'rw-sec-task', label: '全文诊断' },
  { id: 'rw-sec-findings', label: '问题与依据' },
  { id: 'rw-sec-findings', label: '选择目标' },
  { id: 'rw-sec-proposal', label: '采纳修改' },
  { id: 'rw-sec-export', label: '导出' },
];

function jumpToStep(index) {
  const target = STEP_TARGETS[Math.max(0, Math.min(index, STEP_TARGETS.length - 1))];
  if (!target) return;
  const el = els.root?.querySelector('#' + target.id);
  if (!el) return;
  el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  el.classList.add('rw-sec-flash');
  setTimeout(() => el.classList.remove('rw-sec-flash'), 900);
  const focusable = el.querySelector('input:not([type="hidden"]), textarea, select, button');
  if (focusable && index >= 1) {
    setTimeout(() => { try { focusable.focus({ preventScroll: true }); } catch (e) {} }, 320);
  }
}

function renderNextStep() {
  if (!els.nextStep) return;
  const active = currentStep();
  const plan = [
    { label: '新建项目', hint: '在左侧输入课题名称', run: () => jumpToStep(0) },
    { label: '上传文档', hint: '支持 txt / md / pdf / docx', run: () => jumpToStep(1) },
    { label: '添加来源', hint: '检索后把用到的存进项目', run: () => jumpToStep(2) },
    { label: '填写诊断目标', hint: '写清要检查什么', run: () => jumpToStep(3) },
    { label: '开始全文诊断', hint: '在「确认诊断范围」里提交', run: () => jumpToStep(4) },
    { label: '勾选要改的问题', hint: '在「问题与依据」里选择', run: () => jumpToStep(5) },
    { label: '选择目标', hint: '勾选后可生成修改建议', run: () => jumpToStep(6) },
    { label: '采纳修改', hint: '逐条接受或拒绝', run: () => jumpToStep(7) },
    { label: '导出成果', hint: 'Markdown 或 Word', run: () => jumpToStep(8) },
  ][Math.max(0, Math.min(active, 8))];
  els.nextStep.textContent = plan.label;
  els.nextStep.title = plan.hint;
  els.nextStep.onclick = plan.run;
}

// ── 来源与证据（FR-06） ───────────────────────────────────────────
// 只呈现服务端给的元数据与材料粒度；不推断作者/年份/DOI，也不把摘要说成全文。
const MATERIAL_LABELS = { full_text: '全文', abstract: '摘要', metadata: '仅元数据' };
const METADATA_LABELS = { resolved: '已解析', unresolved: '未解析', user_supplied: '用户填写' };

async function loadSources(force = false) {
  const project = s.project;
  if (!project?.id) {
    s.sources = [];
    s.sourcesLoadedFor = null;
    return;
  }
  if (!force && s.sourcesLoadedFor === project.id) return;
  s.sourcesLoading = true;
  s.sourcesError = null;
  renderSources();
  try {
    const data = await listSources(project.id);
    s.sources = Array.isArray(data?.items) ? data.items : [];
    s.sourcesLoadedFor = project.id;
  } catch (err) {
    s.sourcesError = err?.message || String(err);
  } finally {
    s.sourcesLoading = false;
    renderSources();
  }
}

async function runDiscover() {
  const project = s.project;
  if (!project?.id) {
    showToast('先选择或新建一个项目，来源要挂在项目上。', 'info', 4000);
    return;
  }
  const query = String(s.discovery.query || '').trim();
  if (!query) {
    showToast('先输入要检索的主题或关键词。', 'info', 3000);
    return;
  }
  s.discovery.running = true;
  s.discovery.error = null;
  renderSources();
  try {
    const data = await discoverSources(project.id, { query, limit: 10 });
    s.discovery.items = Array.isArray(data?.items) ? data.items : [];
    s.discovery.note = data?.note || '';
    s.discovery.degraded = data?.degraded ?? null;
  } catch (err) {
    s.discovery.items = [];
    s.discovery.error = err?.message || String(err);
  } finally {
    s.discovery.running = false;
    renderSources();
    renderStepper();
    renderNextStep();
  }
}

async function adoptDiscoveredSource(item) {
  if (!s.project?.id) return;
  try {
    await createSource(s.project.id, {
      title: item.title,
      authors: item.authors || '',
      year: item.year ?? undefined,
      doi: item.doi || undefined,
      url: item.url || undefined,
      provider: item.source_db || undefined,
      metadata_status: item.metadata_status || 'unresolved',
      material_level: item.material_level || 'metadata',
    });
    await loadSources(true);
    showToast('已存为项目来源。', 'success');
    sync();
  } catch (err) {
    showToast(`保存失败：${err?.message || err}`, 'error', 5000);
  }
}

function renderSources() {
  if (!els.sourceResults || !els.sourceSaved) return;
  const project = s.project;

  // 已保存来源
  els.sourceSaved.replaceChildren();
  const savedHead = createElement('div', { className: 'rw-sub-head' });
  savedHead.appendChild(createElement('span', {}, `项目来源 · ${s.sources.length} 条`));
  if (s.sourcesLoading) savedHead.appendChild(createElement('span', { className: 'rw-hint' }, '读取中…'));
  els.sourceSaved.appendChild(savedHead);
  if (s.sourcesError) {
    els.sourceSaved.appendChild(createElement('p', { className: 'rw-hint rw-hint-error' }, `来源读取失败：${s.sourcesError}`));
  } else if (!s.sources.length) {
    els.sourceSaved.appendChild(createElement('p', { className: 'rw-hint' },
      project ? '还没有保存任何来源。检索命中后点「存为来源」，诊断才有可引用的依据。' : '选择项目后显示已保存来源。'));
  } else {
    const list = createElement('ul', { className: 'rw-src-list' });
    s.sources.slice(0, 40).forEach((item) => {
      const li = createElement('li', { className: 'rw-src-item' });
      li.appendChild(createElement('span', { className: 'rw-src-title' }, item.title || '（无标题）'));
      const meta = [item.authors, item.year].filter(Boolean).join(' · ');
      if (meta) li.appendChild(createElement('span', { className: 'rw-src-meta' }, meta));
      li.appendChild(pill(MATERIAL_LABELS[item.material_level] || item.material_level || '仅元数据', item.material_level === 'full_text' ? 'green' : 'amber'));
      list.appendChild(li);
    });
    els.sourceSaved.appendChild(list);
  }

  // 检索结果
  els.sourceResults.replaceChildren();
  const d = s.discovery;
  if (d.running) {
    els.sourceResults.appendChild(createElement('p', { className: 'rw-hint' }, '正在检索外部学术源…'));
    return;
  }
  if (d.error) {
    els.sourceResults.appendChild(createElement('p', { className: 'rw-hint rw-hint-error' }, `检索失败：${d.error}`));
    return;
  }
  if (!d.items.length) {
    els.sourceResults.appendChild(createElement('p', { className: 'rw-hint' },
      '输入主题后检索。结果只带元数据与摘要等级，是否采纳由你决定；不采纳不会写入项目。'));
    return;
  }
  els.sourceResults.appendChild(createElement('p', { className: 'rw-hint' }, d.note || '以下结果只表明该文献存在。'));
  const list = createElement('ul', { className: 'rw-src-list' });
  d.items.forEach((item) => {
    const li = createElement('li', { className: 'rw-src-item' });
    const left = createElement('div', { className: 'rw-src-main' });
    left.appendChild(createElement('span', { className: 'rw-src-title' }, item.title || '（无标题）'));
    const meta = [item.authors, item.year, item.source_db].filter(Boolean).join(' · ');
    if (meta) left.appendChild(createElement('span', { className: 'rw-src-meta' }, meta));
    const tags = createElement('div', { className: 'rw-src-tags' });
    tags.appendChild(pill(MATERIAL_LABELS[item.material_level] || '仅元数据', item.material_level === 'abstract' ? 'amber' : 'blue'));
    tags.appendChild(pill(METADATA_LABELS[item.metadata_status] || item.metadata_status || '未解析', item.metadata_status === 'resolved' ? 'green' : 'amber'));
    left.appendChild(tags);
    li.appendChild(left);
    const btn = button('存为来源', {
      tone: 'ghost',
      className: 'rw-btn-ghost',
      title: '把这条元数据保存到项目来源；不会下载全文',
      onClick: () => adoptDiscoveredSource(item),
    });
    li.appendChild(btn);
    list.appendChild(li);
  });
  els.sourceResults.appendChild(list);
}

// P2-19：9 个锚点对「跳转」够用，但对「我现在在做哪一段」太碎。
// 上面保留 9 个可点锚点，下面补一条 4 段阶段指示（项目准备 / 诊断 / 修改 / 交付）。
const STEP_PHASES = [
  { label: '项目准备', from: 0 },
  { label: '诊断', from: 2 },
  { label: '修改', from: 5 },
  { label: '交付', from: 7 },
];

function phaseOf(step) {
  let idx = 0;
  STEP_PHASES.forEach((phase, i) => { if (step >= phase.from) idx = i; });
  return idx;
}

function renderStepper() {
  const steps = ['项目', '上传', '来源', '确认范围', '全文诊断', '问题与依据', '选择目标', '采纳修改', '导出'];
  const active = currentStep();
  els.stepper.replaceChildren();
  steps.forEach((label, index) => {
    const cls = index < active ? 'rw-step rw-step-done' : index === active ? 'rw-step rw-step-current' : 'rw-step';
    const step = createElement('button', {
      className: cls,
      type: 'button',
      title: `跳到「${label}」`,
      'aria-label': `跳到第 ${index + 1} 步：${label}`,
      'data-step-index': String(index),
    });
    step.appendChild(createElement('span', { className: 'rw-step-index' }, index < active ? '✓' : String(index + 1)));
    step.appendChild(createElement('span', {}, label));
    step.addEventListener('click', () => jumpToStep(index));
    els.stepper.appendChild(step);
    if (index < steps.length - 1) {
      els.stepper.appendChild(createElement('span', { className: 'rw-step-sep' }, '→'));
    }
  });
  const phase = phaseOf(active);
  const phaseRow = createElement('div', { className: 'rw-phases', 'aria-label': '研究阶段' });
  STEP_PHASES.forEach((item, index) => {
    const cls = index < phase ? 'rw-phase is-done' : index === phase ? 'rw-phase is-active' : 'rw-phase';
    phaseRow.appendChild(createElement('span', { className: cls }, item.label));
  });
  els.stepper.appendChild(phaseRow);
  renderPoem(active);
}

let poemKey = '';

// 诗笺随阶段切换；key 未变时不重建，避免任务事件触发的高频 sync 打断阅读。
// 步骤条比诗笺多一步（来源），这里显式映射，避免加步骤后每句诗都错位一格。
const POEM_BY_STEP = [0, 1, 2, 2, 3, 4, 5, 6, 7];

function renderPoem(step) {
  if (!els.poem) return;
  const poemIndex = POEM_BY_STEP[step] ?? 0;
  const poem = STAGE_POEMS[poemIndex] || STAGE_POEMS[0];
  if (poemKey === poem.key && els.poem.childElementCount) return;
  poemKey = poem.key;
  els.poem.replaceChildren(PoetryScene({ stageIndex: poemIndex, stageKey: poem.key }));
}

function renderHeader() {
  els.headerPills.replaceChildren();
  const caps = s.capabilities;
  if (s.capLoading) {
    els.headerPills.appendChild(pill('正在读取功能状态…', 'gray'));
  } else if (s.capError) {
    els.headerPills.appendChild(pill('功能状态未知', 'red'));
  } else if (!caps.length) {
    els.headerPills.appendChild(pill('功能状态未上报', 'gray'));
  } else {
    const bad = caps.filter((cap) => cap.status !== 'ready' && cap.status !== 'degraded');
    els.headerPills.appendChild(bad.length
      ? pill(`${bad.length} 项功能受限`, 'amber')
      : pill('功能就绪', 'green'));
    const degraded = caps.filter((cap) => cap.status === 'degraded').length;
    if (degraded) els.headerPills.appendChild(pill(`${degraded} 项能力简化`, 'amber'));
  }
  if (s.project) {
    els.headerPills.appendChild(pill(`项目：${shortId(s.project.title, 20)}`, 'blue'));
  }
}

function renderProjects() {
  if (!els.projects) return;
  els.projects.replaceChildren(ProjectList({
    projects: s.projects,
    activeId: s.project?.id || null,
    loadingId: s.projectLoadingId,
    creating: s.creating,
    error: s.projectsError,
    onRefresh: () => loadProjects(),
    onCreate: async (title) => {
      s.creating = true;
      renderProjects();
      try {
        const project = await createProject({ title });
        s.creating = false;
        s.project = project;
        s.documents = Array.isArray(project?.documents) ? project.documents : [];
        s.selectedDocumentId = null;
        await loadProjects();
        await selectProject(project.id);
        showToast('项目已创建。', 'success');
      } catch (err) {
        s.creating = false;
        renderProjects();
        throw err;
      }
    },
    onSelect: (id) => selectProject(id),
    onArchive: (project) => archiveProject(project),
  }));
}

async function archiveProject(project) {
  if (!project) return;
  const ok = await showConfirmDialog({
    title: '归档这个项目？',
    message: `项目「${project.title || '未命名项目'}」会从列表里隐藏；文档、诊断记录与导出成果都保留，不会删除。`,
    confirmText: '归档',
  });
  if (!ok) return;
  try {
    await updateProject(project.id, { status: 'archived' });
    if (s.project?.id === project.id) {
      s.project = null;
      s.documents = [];
      s.selectedDocumentId = null;
      resetSceneState();
    }
    await loadProjects();
    renderProjects();
    sync();
    showToast('项目已归档。', 'success');
  } catch (err) {
    showToast(err?.message || '归档失败，请稍后重试。', 'error');
  }
}

function renderCapabilities() {
  if (!els.capabilities) return;
  els.capabilities.replaceChildren(CapabilityPanel({
    capabilities: s.capabilities,
    loading: s.capLoading,
    error: s.capError,
  }));
}

function renderDocs() {
  if (!els.docs) return;
  els.docs.replaceChildren(DocumentUpload({
    project: s.project,
    documents: s.documents,
    selectedDocumentId: s.selectedDocumentId,
    loadingDocumentId: s.documentLoadingId,
    uploading: s.uploading,
    uploadProgress: s.uploadProgress,
    uploadError: s.uploadError,
    parserGateFor,
    legacyCandidate: legacyCandidate(),
    onImportLegacy: importLegacy,
    onUpload: handleUpload,
    onSelectDocument: (id) => {
      s.selectedDocumentId = id;
      s.review = { taskId: null, task: null, findings: [], loading: false, error: null };
      s.revision = {
        taskId: null, task: null, artifact: null, validation: null, markdown: '',
        loading: false, error: null, applyState: 'idle', applyError: null, conflict: false, applyResult: null,
      };
      s.selectedFindingIds = new Set();
      s.streamSeq = null;
      stopStream({ silent: true });
      taskStream?.reset();
      setStream({ state: 'idle' });
      renderDocs();
      renderFindings();
      renderProposal();
      sync();
      saveState();
    },
  }));
}

function renderDiagnosis() {
  if (!els.diagnosis) return;
  els.diagnosis.replaceChildren(DiagnosisReport({
    task: s.review.task,
    findings: s.review.findings,
    loading: s.review.loading,
    error: s.review.error,
    onRetryLoad: () => loadFindings(),
    onRetryTask: () => handleRetry(),
  }));
}

function renderScope() {
  const versionId = currentVersionId();
  const doc = selectedDoc();
  const reviewGate = gate(['task.engine', 'task.review', 'model.llm']);
  const ready = Boolean(s.project && versionId && doc);
  const canStart = ready && reviewGate.ok && s.objective.trim().length > 0 && s.dimensions.size > 0;

  els.startReviewBtn.disabled = !canStart;
  els.startReviewBtn.title = !ready
    ? '需要先选择项目与文档'
    : !reviewGate.ok
      ? gateText(reviewGate)
      : !s.objective.trim()
        ? '请填写诊断目标'
        : !s.dimensions.size ? '至少选择一个维度' : '创建 review 任务并订阅事件流';

  els.scopeGate.replaceChildren();
  if (!ready) {
    els.scopeGate.appendChild(notice({
      tone: 'gray',
      title: '尚不能开始诊断',
      text: s.project ? '请先在「文档」卡片上传或选择一个已解析文档。' : '请先在左侧选择或新建一个研究项目。',
    }));
  } else if (!reviewGate.ok) {
    const lacksPlan = reviewGate.blocked.some(
      (cap) => cap.name === 'task.review' && cap.status === 'unauthorized'
    );
    els.scopeGate.appendChild(notice({
      tone: lacksPlan ? 'amber' : 'red',
      title: lacksPlan ? '全文诊断需要会员权益' : '全文诊断能力当前不可用',
      text: lacksPlan
        ? '上传与数据笺不受影响，可以先把文档准备好；开通会员后即可开始全文诊断。'
        : `${gateText(reviewGate)}。可在左侧「功能状态」查看具体原因。`,
      actions: lacksPlan
        ? [button('查看套餐', { tone: 'primary', onClick: () => navigateTo('pricing') })]
        : [],
    }));
  } else if (doc && (doc.parse_status === 'unsupported' || doc.parse_status === 'failed')) {
    els.scopeGate.appendChild(notice({
      tone: 'red',
      title: '当前文档不能作为诊断输入',
      text: '该文档解析失败或格式不受支持。请更换文件或重新上传。',
    }));
  } else if (doc && doc.parse_status === 'partial') {
    els.scopeGate.appendChild(notice({
      tone: 'amber',
      title: '当前文档仅部分解析',
      text: '诊断只覆盖已解析内容；未解析部分不会进入结论。',
    }));
  } else if (reviewGate.blocked.length === 0 && reviewGate.missing.length) {
    els.scopeGate.appendChild(notice({
      tone: 'gray',
      title: '部分能力未上报',
      text: `后端未上报：${reviewGate.missing.map(capabilityLabel).join('、')}。启动后仍以服务端校验为准。`,
    }));
  }
  els.scopeMeta.replaceChildren();
  if (doc) {
    els.scopeMeta.appendChild(pill(`文档：${shortId(doc.filename, 24)}`, 'blue'));
    els.scopeMeta.appendChild(pill(`版本：${shortId(versionId, 14)}`, 'gray'));
  }
  els.scopeMeta.appendChild(pill(`维度：${[...s.dimensions].map(dimensionLabel).join(' / ') || '未选择'}`, s.dimensions.size ? 'green' : 'red'));
  els.scopeMeta.appendChild(pill(`模式：${s.mode === 'pro' ? '深读' : '速览'}`, 'gray'));
}

// 顶栏单独构建：勾选一项时只换顶栏与那张卡片，不重建 132 张卡片
// （整表重建会丢焦点、丢滚动位置，也会和 Playwright 的点击竞争）。
function findingsBar() {
  const findings = s.review.findings;
  const selected = s.selectedFindingIds;
  const revisionGate = gate(['task.engine', 'task.revision', 'model.llm']);
  const terminal = isTerminal(s.review.task?.status);
  const bar = createElement('div', { className: 'rw-findings-bar' });
  bar.appendChild(createElement(
    'span',
    { className: 'rw-small' },
    findings.length
      ? `已选 ${selected.size} / ${findings.length} 项；逐项勾选后可一次生成整份修改建议。`
      : '尚未读取到诊断项。'
  ));
  const barActions = createElement('div', { className: 'rw-row' });
  if (selected.size) {
    barActions.appendChild(button('清除选择', {
      onClick: () => {
        clearFindingSelection();
      },
    }));
  }
  const adoptBtn = button(`为所选 ${selected.size} 项生成修改建议`, {
    tone: 'primary',
    disabled: !selected.size || !terminal || !revisionGate.ok,
    onClick: () => startRevision([...selected]),
    title: !terminal
      ? '诊断任务尚未结束'
      : !revisionGate.ok ? gateText(revisionGate) : '按已勾选的问题创建修改任务',
  });
  barActions.appendChild(adoptBtn);
  bar.appendChild(barActions);
  return bar;
}

function renderFindingsBar() {
  const current = els.findings?.querySelector('.rw-findings-bar');
  if (!current) return;
  current.replaceWith(findingsBar());
}

function clearFindingSelection() {
  s.selectedFindingIds.clear();
  els.findings?.querySelectorAll('.rw-finding').forEach((card) => {
    card.classList.remove('is-selected');
    const box = card.querySelector('input[type=checkbox]');
    if (box) box.checked = false;
  });
  renderFindingsBar();
  sync();
  saveState();
}

function renderFindings() {
  if (!els.findings) return;
  const findings = s.review.findings;
  const selected = s.selectedFindingIds;
  const revisionGate = gate(['task.engine', 'task.revision', 'model.llm']);
  const terminal = isTerminal(s.review.task?.status);

  els.findings.replaceChildren();

  els.findings.appendChild(findingsBar());

  if (!terminal && s.review.taskId) {
    els.findings.appendChild(notice({
      tone: 'blue',
      title: '诊断进行中',
      text: '诊断项会在任务结束后一次性返回。当前列表为空不等于没有问题。',
    }));
    return;
  }
  if (terminal && !findings.length && !s.review.loading && !s.review.error) {
    els.findings.appendChild(notice({
      tone: 'gray',
      title: '没有诊断项',
      text: '后端未返回 finding。该结果只覆盖已分析内容，不代表论文无需修改。',
    }));
    return;
  }

  const list = createElement('div', { className: 'rw-findings' });
  findings.forEach((finding, index) => {
    list.appendChild(FindingCard({
      finding,
      index,
      selected: selected.has(finding.id),
      onToggle: (id, checked) => {
        if (checked) selected.add(id);
        else selected.delete(id);
        const card = list.children[index];
        if (card) {
          card.classList.toggle('is-selected', checked);
          const box = card.querySelector('input[type=checkbox]');
          if (box && box.checked !== checked) box.checked = checked;
        }
        renderFindingsBar();
        sync();
        saveState();
      },
      onAdopt: (item) => startRevision([item.id], `只修改该诊断项：${item.problem}`),
      adoptDisabled: !terminal || !revisionGate.ok,
      adoptDisabledReason: !terminal
        ? '诊断任务未结束，暂不能生成修改建议。'
        : !revisionGate.ok ? `修改建议能力不可用：${gateText(revisionGate)}` : '',
    }));
  });
  els.findings.appendChild(list);
}

function renderProposal() {
  if (!els.proposal) return;
  const r = s.revision;
  els.proposal.replaceChildren();
  if (!r.taskId && !r.error) {
    els.proposal.appendChild(notice({
      tone: 'gray',
      title: '还没有修改建议',
      text: '在上方勾选诊断项后点击「为所选 N 项生成修改建议」。每份提案覆盖它自己的那些诊断项；需要只采纳一条时请用该卡片上的单条按钮。',
    }));
    return;
  }
  if (r.error && !r.artifact) {
    els.proposal.appendChild(notice({
      tone: 'red',
      title: '修改建议读取失败',
      text: r.error.message || String(r.error),
      actions: [button('重试读取', { onClick: () => loadProposal() })],
    }));
    return;
  }
  if (!r.artifact) {
    els.proposal.appendChild(notice({
      tone: 'blue',
      title: '修改建议任务进行中',
      text: '任务结束后会展示逐条 diff；提案不会自动改写文档。',
    }));
    return;
  }
  els.proposal.appendChild(RevisionDiff({
    artifact: r.artifact,
    validation: r.validation,
    markdown: r.markdown,
    applyState: r.applyState,
    applyError: r.applyError,
    conflict: r.conflict,
    applyResult: r.applyResult,
    proposalHunks: r.proposal?.hunks || null,
    selectedHunkIds: r.selectedHunkIds || [],
    onToggleHunk: handleToggleHunk,
    onSelectAllHunks: handleSelectAllHunks,
    onApplySelected: handleApplySelected,
    onApply: handleApply,
    onRediagnose: () => { startReview(); },
    onDownload: (artifact) => downloadResult(artifact.id),
  }));
}

function syncExport() {
  if (!els.exportBox) return;
  els.exportBox.replaceChildren();
  const versionId = currentVersionId();
  const doc = selectedDoc();
  const format = els.exportFormat?.value || 'md';
  const exportGate = gate([format === 'docx' ? 'export.docx' : 'export.md']);
  const can = Boolean(s.project && versionId) && exportGate.ok;

  els.exportBtn.disabled = !can || s.exporting;
  els.exportBtn.textContent = s.exporting ? '导出中…' : '生成导出成果';
  els.exportBtn.title = !versionId
    ? '需要先选择文档'
    : !exportGate.ok ? gateText(exportGate) : 'Markdown 或 Word，通用学术格式';

  if (!versionId) {
    els.exportBox.appendChild(notice({
      tone: 'gray',
      title: '尚无可导出的文档版本',
      text: '请先选择文档；应用修改提案后可使用新版本导出。',
    }));
  } else if (!exportGate.ok) {
    els.exportBox.appendChild(notice({
      tone: 'red',
      title: `${format === 'docx' ? 'Word' : 'Markdown'} 导出当前不可用`,
      text: `${gateText(exportGate)}。按钮已禁用，不会静默降级成其它格式。`,
    }));
  } else {
    els.exportBox.appendChild(notice({
      tone: 'gray',
      title: '导出来源',
      text: `项目 ${shortId(s.project.id, 12)} · 文档 ${shortId(doc?.filename || '', 20)} · 版本 ${shortId(versionId, 14)}。仅支持 md / docx 与通用学术格式（generic），其它期刊格式后端返回 422。`,
    }));
  }

  if (s.exportError) {
    els.exportBox.appendChild(notice({
      tone: 'red',
      title: '导出失败',
      text: s.exportError.message || String(s.exportError),
    }));
  }
  if (s.exportResult) {
    const result = createElement('div', { className: 'rw-export-result' });
    result.appendChild(createElement('h3', { className: 'rw-subtitle' }, '导出成果'));
    // 后端把格式/解析状态/附章放在 validation 里，工件本身只有 id/mime/filename。
    const validation = s.exportResult.validation || {};
    const formatLabel = String(validation.format || s.exportResult.format || s.exportResult.mime || '未知格式').toUpperCase();
    const parseLabel = validation.parse_status === 'complete'
      ? '原文解析完整'
      : (validation.parse_status ? `原文解析 ${validation.parse_status}` : '原文解析状态未知');
    const sections = Array.isArray(validation.appended_sections) && validation.appended_sections.length
      ? `附章 ${validation.appended_sections.join(' / ')}`
      : '无附章';
    const findings = Number.isFinite(Number(validation.report_finding_count))
      ? `报告 ${validation.report_finding_count} 条诊断`
      : '';
    result.appendChild(createElement(
      'p',
      { className: 'rw-small' },
      [
        s.exportResult.filename || 'artifact',
        formatBytes(s.exportResult.size_bytes),
        formatLabel,
        parseLabel,
        sections,
        findings,
      ].filter(Boolean).join(' · ')
    ));
    const row = createElement('div', { className: 'rw-row' });
    const dl = button('下载文件', {
      tone: 'primary',
      onClick: () => downloadResult(s.exportResult.id),
    });
    dl.insertBefore(createElement('span', { className: 'rw-icon', innerHTML: iconDownload(14) }), dl.firstChild);
    row.appendChild(dl);
    row.appendChild(createElement('span', { className: 'rw-hint' }, '下载会带上你的登录凭证，链接请勿外传。'));
    result.appendChild(row);
    els.exportBox.appendChild(result);
  }
}

function sync() {
  if (!els.root) return;
  renderHeader();
  renderStepper();
  renderNextStep();
  renderScope();
  renderDiagnosis();
  renderSources();
  void loadSources(false);
  syncExport();
  syncNote();
  // 选中文档后识别其中的数值表：否则数据笺面板会一直停在“此卷无表”。
  void ensureNoteTable();
  // 顶层状态：未登录 / 加载 / 错误 覆盖整个工作区
  const showMain = s.status === 'ready';
  els.workspace.hidden = !showMain;
  els.stateLayer.replaceChildren();
  els.stateLayer.hidden = showMain;
  if (s.status === 'loading') {
    els.stateLayer.appendChild(LoadingState());
  } else if (s.status === 'unauthorized') {
    els.stateLayer.appendChild(UnauthorizedState({ onLogin: () => navigateTo('auth') }));
  } else if (s.status === 'error') {
    els.stateLayer.appendChild(ErrorState({
      error: s.error,
      onRetry: () => bootstrap(),
    }));
  }
  if (showMain && !s.project) {
    els.emptyHint.hidden = false;
    els.mainCards.hidden = true;
  } else if (showMain) {
    els.emptyHint.hidden = true;
    els.mainCards.hidden = false;
  }
}

// 切换表格时同步列名与默认列映射（保留用户已选的具体列则不动）。
function applyNoteTable(table) {
  if (!table) return;
  s.note.tableIndex = table.index;
  s.note.values.tableIndex = table.index;
  s.note.columns = table.columns;
  const columns = table.columns || [];
  if (columns.length) {
    const x = columns[0];
    // 优先把数值列填进 y 轴：分类表的第一列往往是文本标签，直接送后端会 422。
    const numericY = columns.slice(1).filter((_, offset) => table.numericColumns?.[offset + 1]);
    const y = (numericY.length ? numericY : columns.slice(1)).slice(0, 2).join(',');
    s.note.values.xColumn = x;
    s.note.values.yColumns = y;
  }
}

async function ensureNoteTable(force = false) {
  const versionId = currentVersionId();
  const doc = selectedDoc();
  if (!doc || !versionId) {
    s.note.columns = [];
    s.note.tableCount = 0;
    s.note.tableVersionId = null;
    return;
  }
  if (!force && s.note.tableVersionId === versionId) return;
  s.note.tableVersionId = versionId;
  s.note.tableLoading = true;
  s.note.tableError = null;
  try {
    // 表格识别只以后端为准：客户端解析 Markdown 管道表会漏掉 Word 表格（tab 分隔），
    // 导致面板显示「此卷无表」而服务端其实能取数。
    const listed = await listDocumentTables(versionId);
    const options = (listed?.items || []).map((item) => ({
      index: item.table_index,
      columns: item.columns || [],
      numericColumns: item.numeric_columns || [],
      noteable: Boolean(item.noteable),
      numeric: Boolean(item.noteable),
      rows: item.row_count || 0,
      malformed: Boolean(item.malformed),
    }));
    s.note.tableOptions = options;
    s.note.tableCount = options.length;
    const preferred =
      options.find((item) => item.noteable) || options[0] || null;
    if (preferred) {
      applyNoteTable(preferred);
    } else {
      s.note.columns = [];
      s.note.values.tableIndex = 0;
      s.note.values.xColumn = '';
      s.note.values.yColumns = '';
    }
  } catch (err) {
    s.note.tableOptions = [];
    s.note.tableCount = 0;
    s.note.tableError = err?.message || '读取文档表格失败';
  } finally {
    s.note.tableLoading = false;
    noteSignature = '';
    syncNote();
  }
}

function renderNoteImpl() {
  if (!els.note) return;
  const gateResult = gate(['data_notes']);
  let disabledReason = '';
  if (!gateResult.ok) {
    disabledReason = gateText(gateResult) || '数据笺能力当前不可用。';
  } else if (!s.project) {
    disabledReason = '先打开一个项目。';
  } else if (!currentVersionId()) {
    disabledReason = '先上传并选定一个文档版本。';
  } else if (s.note.tableLoading) {
    disabledReason = '正在读取文档中的表格…';
  } else if (s.note.tableError) {
    disabledReason = s.note.tableError;
  }
  // 任务事件会频繁触发 sync()；签名未变时不重建面板，避免输入焦点被抢走。
  const signature = [
    s.project?.id || '',
    currentVersionId() || '',
    disabledReason,
    s.note.columns.join(','),
    s.note.tableCount,
    s.note.loading ? '1' : '0',
    s.note.error || '',
    s.note.result?.data_digest || '',
    s.note.values.tableIndex,
    s.note.values.xColumn,
    s.note.values.yColumns,
  ].join('|');
  // 只要宿主节点被换过（步骤重渲染）或不在文档里，就必须重建，否则会留下
  // 「先打开一个项目」这类过期提示。
  if (!document.contains(els.note)) noteSignature = '';
  if (signature === noteSignature && els.note.childElementCount) return;
  noteSignature = signature;
  els.note.replaceChildren(
    DataNotePanel({
      columns: s.note.columns,
      tables: s.note.tableOptions,
      tableCount: s.note.tableCount,
      disabledReason,
      values: s.note.values,
      result: s.note.result,
      error: s.note.error || '',
      loading: s.note.loading,
      onChange: (patch) => {
        if (patch.tableIndex !== undefined) {
          const table = (s.note.tableOptions || []).find(
            (item) => item.index === Number(patch.tableIndex)
          );
          if (table) applyNoteTable(table);
          s.note.result = null;
          syncNote();
          return;
        }
        s.note.values = { ...s.note.values, ...patch };
      },
      onGenerate: () => handleNote(),
    })
  );
}

function syncNote() {
  try {
    renderNoteImpl();
  } catch (err) {
    // 数据笺渲染失败不得拖垮整个工作区（其余步骤照常可用）
    console.error('data note panel render failed', err);
  }
}

async function handleNote() {
  const versionId = currentVersionId();
  if (!s.project || !versionId) return;
  const values = s.note.values;
  const yColumns = String(values.yColumns || '')
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, 8);
  s.note.loading = true;
  s.note.error = null;
  syncNote();
  try {
    // 服务端只回数据与校验；图形在浏览器内以 SVG 绘制，不再取回图片。
    const note = await createDataNote({
      project_id: s.project.id,
      document_version_id: versionId,
      x_column: values.xColumn ? values.xColumn : null,
      y_columns: yColumns.length ? yColumns : null,
      table_index: Number(values.tableIndex || 0),
    });
    s.note.result = note;
  } catch (err) {
    s.note.error = err?.message || '数据笺生成失败';
    s.note.result = null;
  } finally {
    s.note.loading = false;
    syncNote();
  }
}


// ── 启动与恢复 ───────────────────────────────────────────────
async function restore(saved) {
  if (!saved) return;
  if (Array.isArray(saved.dimensions) && saved.dimensions.length) {
    s.dimensions = new Set(saved.dimensions.filter((item) => DIMENSIONS.includes(item)));
  }
  if (saved.mode === 'pro' || saved.mode === 'flash') s.mode = saved.mode;
  if (typeof saved.objective === 'string') {
    s.objective = saved.objective;
    if (els.objective) els.objective.value = saved.objective;
  }
  if (saved.projectId) {
    await selectProject(saved.projectId);
    if (saved.documentId && s.documents.some((doc) => doc.id === saved.documentId)) {
      s.selectedDocumentId = saved.documentId;
      renderDocs();
    }
  }
  // 诊断/修改现场由 selectProject() -> restoreSceneState() 从服务端恢复；
  // 本地只保留「上次勾了哪些诊断项」这种纯视图偏好，并过滤已失效的 id。
  if (Array.isArray(saved.selectedFindingIds) && s.review.findings.length) {
    const available = new Set(s.review.findings.map((item) => item.id));
    s.selectedFindingIds = new Set(
      saved.selectedFindingIds.filter((id) => available.has(id))
    );
  }
  renderFindings();
  renderProposal();
  renderDocs();
  sync();
}

async function bootstrap() {
  if (!state.auth?.isAuthenticated && !localStorage.getItem('sm_token')) {
    s.status = 'unauthorized';
    sync();
    return;
  }
  s.status = 'loading';
  s.error = null;
  sync();
  await loadCapabilities();
  if (s.status !== 'loading' && s.status !== 'ready') return;
  await loadProjects();
  if (s.status === 'unauthorized' || s.status === 'error') return;
  s.status = 'ready';
  sync();
  await restore(loadSaved());
}

export function ResearchWorkspace() {
  injectStyles();
  styleInjected = true;

  Object.assign(s, {
    status: 'loading',
    error: null,
    capabilities: [],
    capLoading: true,
    capError: null,
    capIndex: new Map(),
    projects: [],
    projectsLoading: true,
    projectsError: null,
    creating: false,
    project: null,
    documents: [],
    selectedDocumentId: null,
    uploading: false,
    uploadError: null,
    review: { taskId: null, task: null, findings: [], loading: false, error: null },
    revision: {
      taskId: null, task: null, artifact: null, validation: null, markdown: '',
      loading: false, error: null, applyState: 'idle', applyError: null, conflict: false, applyResult: null,
    },
    activeTaskId: null,
    streamSeq: null,
    selectedFindingIds: new Set(),
    exporting: false,
    exportError: null,
    exportResult: null,
  });

  const page = createElement('div', { className: 'page active page-research-workspace' });

  // 顶部
  const header = createElement('div', { className: 'rw-header' });
  const headerLeft = createElement('div', { className: 'rw-header-left' });
  const backBtn = createElement('button', {
    className: 'btn btn-ghost btn-sm rw-btn',
    'aria-label': '返回上一页',
  });
  backBtn.innerHTML = iconArrowLeft(16) + '<span>返回</span>';
  backBtn.addEventListener('click', () => {
    if (state.readiness) navigateTo('readiness');
    else if (state.discipline) navigateTo(state.discipline);
    else navigateTo('homepage');
  });
  headerLeft.appendChild(backBtn);
  const titleWrap = createElement('div', { className: 'rw-title-wrap' });
  titleWrap.appendChild(createElement('h1', { className: 'rw-title' }, '研究工作区'));
  titleWrap.appendChild(createElement(
    'p',
    { className: 'rw-subtitle-text' },
    '上传 → 确认范围 → 全文诊断 → 问题与依据 → 选择目标 → 采纳修改 → 导出。任务在服务端执行，页面异常不会取消任务。'
  ));
  headerLeft.appendChild(titleWrap);
  header.appendChild(headerLeft);

  const headerRight = createElement('div', { className: 'rw-header-right' });
  const pills = createElement('div', { className: 'rw-row' });
  headerRight.appendChild(pills);
  const nextStep = button('下一步', { tone: 'primary', title: '跳到当前该做的下一步' });
  nextStep.className += ' rw-next';
  headerRight.appendChild(nextStep);
  const refreshAll = button('刷新', { onClick: () => bootstrap() });
  refreshAll.insertBefore(createElement('span', { className: 'rw-icon', innerHTML: iconRefresh(14) }), refreshAll.firstChild);
  headerRight.appendChild(refreshAll);
  header.appendChild(headerRight);
  page.appendChild(header);

  // 状态层
  const stateLayer = createElement('div', { className: 'rw-state-layer' });
  page.appendChild(stateLayer);

  // 工作区
  const workspace = createElement('div', { className: 'rw-workspace' });
  const layout = createElement('div', { className: 'rw-layout' });

  const side = createElement('aside', { className: 'rw-side' });
  const projectsWrap = createElement('div', { id: 'rw-sec-projects' });
  const capabilitiesWrap = createElement('div');
  // 窄屏时侧栏折叠成一行可展开的摘要，避免 322px 侧栏挤掉正文
  const sideFold = createElement('details', { className: 'rw-side-fold' });
  const sideSummary = createElement('summary', { className: 'rw-side-summary' }, '项目与功能状态');
  sideFold.appendChild(sideSummary);
  sideFold.appendChild(projectsWrap);
  sideFold.appendChild(capabilitiesWrap);
  const wideQuery = typeof window !== 'undefined' && window.matchMedia
    ? window.matchMedia('(min-width: 1081px)')
    : null;
  sideFold.open = wideQuery ? wideQuery.matches : true;
  if (wideQuery && wideQuery.addEventListener) {
    wideQuery.addEventListener('change', (event) => { sideFold.open = event.matches; });
  }
  side.appendChild(sideFold);

  const main = createElement('div', { className: 'rw-main' });
  const stepper = createElement('div', { className: 'rw-stepper', 'aria-label': '流程进度' });
  main.appendChild(stepper);

  // 诗配画：每个阶段一句古诗 + 内联 SVG 水墨小景（不请求图片资源）
  const poemWrap = createElement('div', { className: 'rw-poem' });
  main.appendChild(poemWrap);

  const emptyHint = createElement('div', { className: 'rw-card rw-empty-hint' });
  emptyHint.appendChild(createElement('div', { className: 'rw-card-body' }));
  emptyHint.firstChild.appendChild(notice({
    tone: 'blue',
    title: '先选择一个研究项目',
    text: '左侧没有项目时先新建。项目用于隔离文档、诊断任务与导出成果；页面不会在看空列表时伪造示例数据。',
    actions: [
      // 找素材不该被「先建项目」挡住：素材收集师是独立入口。
      button('去素材收集师找图', {
        tone: 'primary',
        onClick: () => navigateTo('asset-collector'),
        title: '打开素材收集师，检索可商用的图片与影像',
      }),
      button('查看准备度', {
        onClick: () => navigateTo('readiness'),
        title: '查看四项准备度检查',
      }),
    ],
  }));
  main.appendChild(emptyHint);

  const mainCards = createElement('div', { className: 'rw-main' });

  // 文档卡
  const docsWrap = createElement('div', { id: 'rw-sec-upload' });
  mainCards.appendChild(docsWrap);

  // 来源卡：先检索、再采纳；采纳只写元数据，不抓全文（FR-06）
  const sourcesCard = createElement('section', { className: 'rw-card', id: 'rw-sec-sources' });
  const sourcesHead = createElement('div', { className: 'rw-card-head' });
  const sourcesHeadLeft = createElement('div');
  sourcesHeadLeft.appendChild(createElement('h2', { className: 'rw-card-title' }, '来源与证据'));
  sourcesHeadLeft.appendChild(createElement('p', { className: 'rw-card-sub' },
    '诊断里的每条结论都要能回到来源。这里只记录元数据；有摘要不等于读过全文。'));
  sourcesHead.appendChild(sourcesHeadLeft);
  sourcesCard.appendChild(sourcesHead);

  const sourcesBody = createElement('div', { className: 'rw-card-body' });
  const discoverRow = createElement('div', { className: 'rw-src-search' });
  const discoverInput = createElement('input', {
    className: 'rw-input',
    type: 'search',
    placeholder: '例如：平台化与青年社交',
    'aria-label': '检索学术来源',
  });
  discoverInput.value = s.discovery.query || '';
  discoverInput.addEventListener('input', (event) => { s.discovery.query = event.target.value; });
  discoverInput.addEventListener('keydown', (event) => {
    if (event.key === 'Enter') { event.preventDefault(); void runDiscover(); }
  });
  const discoverBtn = button('检索', { tone: 'ghost', className: 'rw-btn', onClick: () => { void runDiscover(); } });
  discoverBtn.disabled = false;
  discoverRow.appendChild(discoverInput);
  discoverRow.appendChild(discoverBtn);
  sourcesBody.appendChild(discoverRow);

  const sourceResults = createElement('div', { className: 'rw-src-results', id: 'rw-src-results' });
  const sourceSaved = createElement('div', { className: 'rw-src-saved', id: 'rw-src-saved' });
  sourcesBody.appendChild(sourceResults);
  sourcesBody.appendChild(sourceSaved);
  sourcesCard.appendChild(sourcesBody);
  els.sourceResults = sourceResults;
  els.sourceSaved = sourceSaved;
  mainCards.appendChild(sourcesCard);

  // 范围卡
  const scopeCard = createElement('section', { className: 'rw-card', id: 'rw-sec-scope' });
  const scopeHead = createElement('div', { className: 'rw-card-head' });
  const scopeHeadLeft = createElement('div');
  scopeHeadLeft.appendChild(createElement('h2', { className: 'rw-card-title' }, '确认诊断范围'));
  scopeHeadLeft.appendChild(createElement('p', { className: 'rw-card-sub' }, '诊断只在你确认的维度与目标内进行；不选择内部角色，任务由服务端编排。'));
  scopeHead.appendChild(scopeHeadLeft);
  scopeCard.appendChild(scopeHead);
  const scopeBody = createElement('div', { className: 'rw-card-body' });

  const objectiveLabel = createElement('label', { className: 'rw-field' });
  objectiveLabel.appendChild(createElement('span', { className: 'rw-label' }, '诊断目标 · 1–4000 字'));
  const objective = createElement('textarea', {
    className: 'rw-textarea',
    maxlength: '4000',
    placeholder: '例如：检查第二章的论证链条与证据引用是否支撑结论，重点看方法与数据口径。',
    'aria-label': '诊断目标',
  });
  objective.value = s.objective;
  objective.addEventListener('input', () => {
    s.objective = objective.value;
    saveState();
    renderScope();
  });
  objectiveLabel.appendChild(objective);
  objectiveLabel.appendChild(createElement('span', { className: 'rw-hint' }, '目标会作为任务的 objective 字段提交；过短的目标会降低诊断质量。'));
  scopeBody.appendChild(objectiveLabel);

  scopeBody.appendChild(createElement('span', { className: 'rw-label' }, '诊断维度 · 至少选一项'));
  const dims = createElement('div', { className: 'rw-scope-dims' });
  DIMENSIONS.forEach((key) => {
    const label = createElement('label', { className: 'rw-dim' });
    const input = createElement('input', { type: 'checkbox', className: 'rw-check' });
    input.checked = s.dimensions.has(key);
    input.addEventListener('change', () => {
      if (input.checked) s.dimensions.add(key);
      else s.dimensions.delete(key);
      saveState();
      renderScope();
    });
    label.appendChild(input);
    label.appendChild(createElement('span', {}, dimensionLabel(key)));
    dims.appendChild(label);
  });
  scopeBody.appendChild(dims);

  const modeField = createElement('label', { className: 'rw-field' });
  modeField.appendChild(createElement('span', { className: 'rw-label' }, '执行模式'));
  const modeSelect = createElement('select', { className: 'rw-select', 'aria-label': '执行模式' });
  const modeFlash = createElement('option', { value: 'flash' }, '速览 · 更快，覆盖较浅');
  const modePro = createElement('option', { value: 'pro' }, '深读 · 更充分，耗时更长');
  modeSelect.appendChild(modeFlash);
  modeSelect.appendChild(modePro);
  modeSelect.value = s.mode;
  modeSelect.addEventListener('change', () => {
    s.mode = modeSelect.value;
    saveState();
    renderScope();
  });
  modeField.appendChild(modeSelect);
  modeField.appendChild(createElement('span', { className: 'rw-hint' }, '模式只影响服务端编排深度；费用与耗时由服务端决定。'));
  scopeBody.appendChild(modeField);

  const scopeMeta = createElement('div', { className: 'rw-row' });
  scopeBody.appendChild(scopeMeta);

  const scopeGate = createElement('div', { className: 'rw-scope-note' });
  scopeBody.appendChild(scopeGate);

  const scopeActions = createElement('div', { className: 'rw-actions' });
  const startReviewBtn = button('开始全文诊断', { tone: 'primary', onClick: () => startReview() });
  scopeActions.appendChild(startReviewBtn);
  scopeActions.appendChild(createElement(
    'span',
    { className: 'rw-hint' },
    '创建诊断任务后会自动刷新进度；点击「断开本地流」不会取消任务。'
  ));
  scopeBody.appendChild(scopeActions);
  scopeCard.appendChild(scopeBody);
  mainCards.appendChild(scopeCard);

  // 任务流卡（工厂实例）
  const stream = TaskStream({
    onReconnect: () => {
      const taskId = s.review.taskId && !isTerminal(s.review.task?.status) ? s.review.taskId : s.activeTaskId;
      if (!taskId) return;
      runStream(taskId);
    },
    onCancel: () => handleCancel(),
    onRetry: () => handleRetry(),
    onResume: (_task, note) => handleResume(note),
    onDisconnect: () => stopStream(),
  });
  stream.el.id = 'rw-sec-task';
  taskStream = stream;
  mainCards.appendChild(stream.el);

  // 诊断结论卡
  const diagnosisWrap = createElement('div');
  mainCards.appendChild(diagnosisWrap);

  // 问题与依据
  const findingsCard = createElement('section', { className: 'rw-card', id: 'rw-sec-findings' });
  const findingsHead = createElement('div', { className: 'rw-card-head' });
  const findingsHeadLeft = createElement('div');
  findingsHeadLeft.appendChild(createElement('h2', { className: 'rw-card-title' }, '问题与依据'));
  findingsHeadLeft.appendChild(createElement('p', { className: 'rw-card-sub' }, '每个诊断项包含严重度、定位、理由、建议与依据引用；勾选后可作为修改目标。'));
  findingsHead.appendChild(findingsHeadLeft);
  findingsCard.appendChild(findingsHead);
  const findingsBody = createElement('div', { className: 'rw-card-body' });
  findingsCard.appendChild(findingsBody);
  mainCards.appendChild(findingsCard);

  // 修改建议
  const proposalWrap = createElement('div', { id: 'rw-sec-proposal' });
  mainCards.appendChild(proposalWrap);

  // 导出
  const exportCard = createElement('section', { className: 'rw-card', id: 'rw-sec-export' });
  const exportHead = createElement('div', { className: 'rw-card-head' });
  const exportHeadLeft = createElement('div');
  exportHeadLeft.appendChild(createElement('h2', { className: 'rw-card-title' }, '导出'));
  exportHeadLeft.appendChild(createElement('p', { className: 'rw-card-sub' }, '生成后可直接下载；不支持的格式会说明原因。'));
  exportHead.appendChild(exportHeadLeft);
  exportCard.appendChild(exportHead);
  const exportBody = createElement('div', { className: 'rw-card-body' });
  const exportControls = createElement('div', { className: 'rw-scope-grid' });

  const fmtField = createElement('label', { className: 'rw-field' });
  fmtField.appendChild(createElement('span', { className: 'rw-label' }, '格式'));
  const exportFormat = createElement('select', { className: 'rw-select', 'aria-label': '导出格式' });
  exportFormat.appendChild(createElement('option', { value: 'md' }, 'Markdown · .md'));
  exportFormat.appendChild(createElement('option', { value: 'docx' }, 'Word · .docx'));
  exportFormat.addEventListener('change', () => syncExport());
  fmtField.appendChild(exportFormat);
  exportControls.appendChild(fmtField);

  const styleField = createElement('label', { className: 'rw-field' });
  styleField.appendChild(createElement('span', { className: 'rw-label' }, '期刊格式'));
  const styleSelect = createElement('select', { className: 'rw-select', disabled: 'disabled', 'aria-label': '期刊格式' });
  styleSelect.appendChild(createElement('option', { value: 'generic' }, '通用学术格式'));
  styleField.appendChild(styleSelect);
  styleField.appendChild(createElement('span', { className: 'rw-hint' }, '当前只支持 generic；其它格式后端会返回 422 UNSUPPORTED_JOURNAL_STYLE。'));
  exportControls.appendChild(styleField);

  exportBody.appendChild(exportControls);

  const includeReportLabel = createElement('label', { className: 'rw-dim' });
  const exportIncludeReport = createElement('input', { type: 'checkbox', className: 'rw-check' });
  exportIncludeReport.checked = true;
  includeReportLabel.appendChild(exportIncludeReport);
  includeReportLabel.appendChild(createElement('span', {}, '附带诊断报告'));
  exportBody.appendChild(includeReportLabel);

  const includeChangeLogLabel = createElement('label', { className: 'rw-dim' });
  const exportIncludeChangeLog = createElement('input', { type: 'checkbox', className: 'rw-check' });
  exportIncludeChangeLog.title = '仅当当前版本已采纳修改提案时才可附变更记录；否则后端会拒绝，导出会自动改为不含变更记录。';
  includeChangeLogLabel.appendChild(exportIncludeChangeLog);
  includeChangeLogLabel.appendChild(createElement('span', {}, '附带变更记录'));
  exportBody.appendChild(includeChangeLogLabel);

  const exportActions = createElement('div', { className: 'rw-actions' });
  const exportBtn = button('生成导出成果', { tone: 'primary', onClick: () => handleExport() });
  exportActions.appendChild(exportBtn);
  exportActions.appendChild(createElement('span', { className: 'rw-hint' }, '导出不会修改文档；重复导出会带新的 Idempotency-Key。'));
  exportBody.appendChild(exportActions);

  const exportBox = createElement('div');
  exportBody.appendChild(exportBox);
  exportCard.appendChild(exportBody);
  mainCards.appendChild(exportCard);


  // 图表（T22）：只对当前版本的数值表出图；能力关闭时只解释原因，不出占位图
  const noteWrap = createElement('div');
  mainCards.appendChild(noteWrap);
  main.appendChild(mainCards);
  layout.appendChild(side);
  layout.appendChild(main);
  workspace.appendChild(layout);
  page.appendChild(workspace);

  els = {
    root: page,
    headerPills: pills,
    nextStep,
    stateLayer,
    workspace,
    stepper,
    poem: poemWrap,
    emptyHint,
    mainCards,
    projects: projectsWrap,
    capabilities: capabilitiesWrap,
    docs: docsWrap,
    diagnosis: diagnosisWrap,
    scopeGate,
    scopeMeta,
    startReviewBtn,
    findings: findingsBody,
    proposal: proposalWrap,
    note: noteWrap,
    exportBox,
    exportBtn,
    exportFormat,
    exportIncludeReport,
    exportIncludeChangeLog,
    objective,
    sourceResults: page.querySelector('#rw-src-results'),
    sourceSaved: page.querySelector('#rw-src-saved'),
  };

  renderProjects();
  renderCapabilities();
  renderDocs();
  renderFindings();
  renderProposal();
  renderStepper();
  renderScope();
  syncExport();
  syncNote();
  sync();

  // 首次渲染后再拉数据（构建期不发生任何网络请求）
  Promise.resolve().then(() => bootstrap());

  page._cleanup = () => {
    stopStream({ silent: true });

    if (s.reconnectTimer) clearTimeout(s.reconnectTimer);
    s.reconnectTimer = null;
    taskStream = null;
    els = {};
  };

  return page;
}
