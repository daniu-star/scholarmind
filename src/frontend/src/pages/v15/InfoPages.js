import { createElement } from '../../utils/dom.js';
import { state } from '../../app/store.js';
import { resetOnboarding } from '../../components/Onboarding.js';
import { APP_VERSION } from '../../utils/constants.js';
import { hardGo } from '../../utils/v15Motion.js';
import { mountTopNav } from '../../utils/v15Nav.js';

const TOKEN = () => localStorage.getItem('sm_token');

function shell(o) {
  const root = createElement('div', { className: 'page active v15-info ' + (o.cls || '') });
  root.dataset.page = o.page;
  root.innerHTML =
    '<div class="v15-inf-bg" style="background-image:url(\'/curated/v15/' + o.plate + '\')"></div>' +
    '<div class="v15-inf-veil"></div>' +
    '<div class="v15-inf-kicker">' + o.kicker + '</div>' +

    '<h1 class="v15-inf-title">' + o.title + '</h1>' +
    '<div class="v15-inf-cols">' + o.body + '</div>' +
    '<div class="v15-inf-meta">' + o.meta + '</div>' +
    '<div class="v15-inf-folio">' + o.folio + '</div>';
  return root;
}

/* ─────────────────────────── 关于 ─────────────────────────── */

const STEPS = [
  ['01', '上传', 'Word 或 PDF，单篇三万字以内'],
  ['02', '诊断', '逐段读，批注落到具体行号'],
  ['03', '采纳', '每条可改、可跳过，改完写回原稿'],
  ['04', '导出', 'Word 修订，批注随文保留'],
];

const LIMITS = [
  ['不套期刊模板', '只导出保留批注的原样版式，排版归你'],
  ['不说「都能商用」', '许可待核的素材单独标出，不混进结果'],
  ['批注必须指到行', '找不到行号的判断，不出现在报告里'],
];

export function V15About() {
  const steps = STEPS.map(([n, t, d]) =>
    '<li class="v15-inf-step"><span class="v15-inf-step-no">' + n + '</span>' +
    '<span class="v15-inf-step-t">' + t + '</span>' +
    '<span class="v15-inf-step-d">' + d + '</span></li>').join('');
  const limits = LIMITS.map(([t, d]) =>
    '<li class="v15-inf-limit"><span class="v15-inf-limit-t">' + t + '</span>' +
    '<span class="v15-inf-limit-d">' + d + '</span></li>').join('');

  const body =
    '<div class="v15-inf-col">' +
      '<p class="v15-inf-lead">一部校对工具。不写稿，只把稿子读到能投的程度。</p>' +
      '<ol class="v15-inf-steps">' + steps + '</ol>' +
      '<div class="v15-inf-h">技术底座</div>' +
      '<p class="v15-inf-p">DeepSeek 底座 + 段落级检索；诊断按块切分，每条批注带 locator 与原文比对。</p>' +
    '</div>' +
    '<div class="v15-inf-col">' +
      '<div class="v15-inf-h">三件不做的事</div>' +
      '<ul class="v15-inf-limits">' + limits + '</ul>' +
      '<a class="v15-inf-link" href="#pricing">看四种买法 →</a>' +
    '</div>';

  const root = shell({
    page: 'about', cls: 'v15-about', plate: 'plate-04-2880.webp',
    kicker: '关于 · 校对室', title: '为投稿前的那一遍',
    body,
    meta: '第 ' + (APP_VERSION || '1.0.0') + ' 版 · 只做校对，不做代写',
    folio: '007 / 關於',
  });
  mountTopNav(root);
  return root;
}

/* ─────────────────────────── 设置 ─────────────────────────── */

function readUser() {
  const u = state.auth?.user;
  if (!u) return { on: false, name: '', phone: '' };
  const phone = String(u.phone || u.email || '');
  return {
    on: true,
    name: String(u.nickname || u.name || '未命名'),
    /* 后端存的手机号是 E.164（+86 开头），旧的掩码只认 11 位纯数字 */
    phone: phone ? (phone.includes('@')
      ? phone.replace(/^(.{2}).*(@.*)$/, '$1***$2')
      : phone.replace(/^(\+?86)?(\d{3})\d{4}(\d{4})$/, '$1$2****$3') || phone) : '',
  };
}

export function V15Settings() {
  const u = readUser();
  const body =
    '<div class="v15-inf-col">' +
      '<div class="v15-inf-h">账户</div>' +
      '<div class="v15-inf-kv">' +
        '<span>状态</span><b data-k="state">' + (u.on ? '已登录' : '未登录') + '</b>' +
        '<span>昵称</span><b data-k="name">' + (u.on ? u.name : '—') + '</b>' +
        '<span>手机</span><b data-k="phone">' + (u.on ? u.phone : '—') + '</b>' +
      '</div>' +
      '<button class="v15-inf-btn" data-act="' + (u.on ? 'logout' : 'login') + '">' +
        (u.on ? '退出登录' : '登录 / 注册') + '</button>' +
      '<div class="v15-inf-h">主题</div>' +
      '<div class="v15-inf-kv"><span>当前</span><b>校样室 · 深色</b></div>' +
    '</div>' +
    '<div class="v15-inf-col">' +
      '<div class="v15-inf-h">数据</div>' +
      '<button class="v15-inf-btn v15-inf-btn--danger" data-act="clear">清除对话历史</button>' +
      '<p class="v15-inf-hint" data-k="clear-hint"></p>' +
      '<div class="v15-inf-h">新手引导</div>' +
      '<button class="v15-inf-btn" data-act="reset">重新查看引导</button>' +
      '<div class="v15-inf-h">服务与版本</div>' +
      '<div class="v15-inf-kv">' +
        '<span>接口</span><b>' + (state.settings?.apiBase || (location.origin + '/api/v1')) + '</b>' +
        '<span>导出</span><b>Word 修订 · .docx，批注随文</b>' +
        '<span>版本</span><b>' + (APP_VERSION || '1.0.0') + ' · Noto Serif SC · OFL 1.1</b>' +
      '</div>' +
      '<a class="v15-inf-link" href="#about">这份东西是怎么做的 →</a>' +
    '</div>';

  const root = shell({
    page: 'settings', cls: 'v15-settings', plate: 'plate-workbench-2880.webp',
    kicker: '校样室 · 设置', title: '把它调成你的',
    body,
    meta: '改动即时生效 · 账户与数据只存在这台设备和你自己的稿子里',
    folio: '008 / 設置',
  });
  mountTopNav(root);

  let armed = false;
  root.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const hint = root.querySelector('[data-k="clear-hint"]');

    if (act === 'login') { hardGo('#auth'); return; }
    if (act === 'logout') {
      state.auth = { user: null, token: null, isAuthenticated: false, entitlements: null };
      localStorage.removeItem('sm_token');
      hardGo('#landing');
      return;
    }
    if (act === 'reset') { resetOnboarding(); if (hint) hint.textContent = '下次进入会重新出现引导。'; return; }
    if (act === 'clear') {
      if (!armed) {
        armed = true;
        btn.textContent = '再点一次确认清除';
        setTimeout(() => { armed = false; btn.textContent = '清除对话历史'; }, 4000);
        return;
      }
      armed = false;
      btn.textContent = '清除对话历史';
      state.messages = {};
      try { localStorage.removeItem('sm_messages'); } catch (err) { /* ignore */ }
      if (hint) hint.textContent = '已清除这台设备上的对话历史。';
    }
  });

  return root;
}
