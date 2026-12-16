/**
 * V15 登录 / 注册（#auth）
 *
 * 为什么补这一屏：
 * 校样室十屏里所有需要账号的动作（上传、诊断、导出、付费）都会把人带到 #auth，
 * 而 #auth 原来还是旧纸本外壳的 AuthPage —— 用户从设计稿里点「登录 / 注册」，
 * 会突然掉进一套完全不同的界面。这屏把它搬进校样室。
 *
 * 后端能力照实写：
 * - 邮箱、手机号都能注册；邮箱走真实邮件验证码，手机号走短信通道（未配短信时
 *   后端会直接说没配，不假装发过）。
 * - 密码至少 8 位（src/backend/config.py PASSWORD_MIN_LENGTH）。
 * - 登录后一律回 sm_after_login，默认 #workspace。
 */
import { createElement } from '../../utils/dom.js';
import { state } from '../../app/store.js';
import { authApi } from '../../services/authApi.js';
import { hardGo } from '../../utils/v15Motion.js';
import { mountTopNav } from '../../utils/v15Nav.js';

const PW_MIN = 8;
const NOTE = { ok: false, text: '' };

function readToken() {
  try { return localStorage.getItem('sm_token') || ''; } catch { return ''; }
}

function currentUser() {
  if (!readToken()) return null;
  try {
    const raw = localStorage.getItem('sm_user');
    return raw ? JSON.parse(raw) : null;
  } catch { return null; }
}

function saveSession(res) {
  const user = res?.user || null;
  state.auth = {
    user,
    token: res?.access_token || null,
    isAuthenticated: Boolean(res?.access_token),
    entitlements: res?.entitlements || null,
  };
  try {
    if (res?.access_token) localStorage.setItem('sm_token', res.access_token);
    if (res?.refresh_token) localStorage.setItem('sm_refresh_token', res.refresh_token);
    if (user) localStorage.setItem('sm_user', JSON.stringify(user));
    if (res?.entitlements) localStorage.setItem('sm_entitlements', JSON.stringify(res.entitlements));
  } catch { /* 存不下就只保留内存态 */ }
}

function afterLogin() {
  let back = '';
  try {
    back = sessionStorage.getItem('sm_after_login') || '';
    sessionStorage.removeItem('sm_after_login');
  } catch { /* 忽略 */ }
  hardGo(back || '#workspace');
}

function labelOf(u) {
  if (!u) return '';
  const n = String(u.nickname || u.name || '').trim();
  if (n) return n;
  const t = String(u.phone || u.email || '');
  if (t.includes('@')) return t.replace(/^(.{2}).*(@.*)$/, '$1***$2');
  return t.replace(/^(\+?86)?(\d{3})\d{4}(\d{4})$/, '$1$2****$3') || t;
}

/* 登录态：一个人已经进来了就不要再看到空表单 */
function loggedInBody(user) {
  return (
    '<div class="v15-auth-kicker">已登录</div>' +
    '<h1 class="v15-auth-title">你已经在里面了</h1>' +
    '<p class="v15-auth-lede">当前账号：<b>' + escapeHtml(labelOf(user)) + '</b>。<br>稿子、批注和导出版本都记在这个账号下。</p>' +
    '<div class="v15-auth-actions">' +
      '<a class="v15-auth-cta" href="#workspace">进工作台 →</a>' +
      '<button type="button" class="v15-auth-switch" data-act="logout">退出登录</button>' +
    '</div>' +
    '<div class="v15-auth-meta">换账号请先退出，再重新登录 · 稿子不会公开展示</div>' +
    '<div class="v15-auth-folio">009 / 登錄</div>'
  );
}

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function formBody() {
  return (
    '<div class="v15-auth-kicker">登录 · 校样室</div>' +
    '<h1 class="v15-auth-title">先登录，再改稿</h1>' +
    '<p class="v15-auth-lede">稿子、批注和导出版本都记在账号下。<br>邮箱或手机号都可以，密码至少 8 位。</p>' +
    '<form class="v15-auth-form" novalidate autocomplete="on">' +
      '<div class="v15-auth-tabs" role="tablist">' +
        '<button type="button" role="tab" class="v15-auth-tab is-on" data-tab="login">登录</button>' +
        '<button type="button" role="tab" class="v15-auth-tab" data-tab="register">注册</button>' +
      '</div>' +
      '<label class="v15-auth-field"><span>邮箱或手机号</span>' +
        '<input class="v15-auth-input" name="id" type="text" inputmode="email" autocomplete="username" ' +
        'placeholder="name@example.com 或 13800000000" spellcheck="false"></label>' +
      '<label class="v15-auth-field is-pw"><span>密码</span>' +
        '<input class="v15-auth-input" name="pw" type="password" autocomplete="current-password" placeholder="至少 8 位"></label>' +
      '<label class="v15-auth-field is-nick" hidden><span>称呼（可不填）</span>' +
        '<input class="v15-auth-input" name="nick" type="text" maxlength="24" autocomplete="nickname" placeholder="怎么称呼你"></label>' +
      '<label class="v15-auth-field is-code" hidden><span>验证码</span>' +
        '<input class="v15-auth-input" name="code" type="text" inputmode="numeric" maxlength="6" autocomplete="one-time-code" placeholder="6 位数字">' +
        '<button type="button" class="v15-auth-send" data-act="send">发送验证码</button></label>' +
      '<div class="v15-auth-note" role="status" aria-live="polite"></div>' +
      '<div class="v15-auth-actions">' +
        '<button type="submit" class="v15-auth-cta" data-k="submit"><span data-k="cta">登录</span> →</button>' +
        '<button type="button" class="v15-auth-switch" data-act="bycode">改用验证码登录</button>' +
      '</div>' +
    '</form>' +
    '<div class="v15-auth-meta">账号只用于存稿与导出记录 · 稿子不会公开展示</div>' +
    '<div class="v15-auth-folio">009 / 登錄</div>'
  );
}

function mapError(err, tab, byCode) {
  const code = err?.data?.error?.code || '';
  const status = err?.status || 0;
  if (code === 'AUTHENTICATION_FAILED' || status === 401) {
    return byCode ? '验证码不对或已过期，重新发一个。' : '账号或密码不对，再试一次。';
  }
  if (code === 'ACCOUNT_EXISTS' || status === 409) return '这个账号已经注册过，切到「登录」。';
  if (code === 'RATE_LIMITED' || status === 429) return '试得太频繁，歇一分钟再来。';
  if (code === 'VALIDATION_ERROR' || status === 422) {
    const detail = err?.data?.error?.details?.validation;
    if (Array.isArray(detail) && detail.length) {
      const item = detail[0];
      return String(item?.msg || item?.message || '填的内容不合要求，检查一下。').replace(/^Value error, /, '');
    }
    return err?.message || '填的内容不合要求，检查一下。';
  }
  if (status === 0 || err?.name === 'NetworkError') return '网络没连上，检查一下再试。';
  return err?.message || (tab === 'login' ? '这次没登进去，再试一次。' : '这次没注册上，再试一次。');
}

export function V15Auth() {
  const user = currentUser();
  const root = createElement('div', { className: 'page active v15-auth' });
  root.innerHTML =
    '<div class="v15-auth-veil"></div>' +
    (user ? loggedInBody(user) : formBody());

  mountTopNav(root);

  if (user) {
    root.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-act="logout"]');
      if (!btn) return;
      state.auth = { user: null, token: null, isAuthenticated: false, entitlements: null };
      try {
        localStorage.removeItem('sm_token');
        localStorage.removeItem('sm_refresh_token');
        localStorage.removeItem('sm_user');
        localStorage.removeItem('sm_entitlements');
      } catch { /* 忽略 */ }
      hardGo('#landing');
    });
    return root;
  }

  const st = { tab: 'login', byCode: false, busy: false, timer: 0 };

  const form = root.querySelector('.v15-auth-form');
  const note = root.querySelector('.v15-auth-note');
  const idInput = root.querySelector('[name="id"]');
  const pwInput = root.querySelector('[name="pw"]');
  const nickInput = root.querySelector('[name="nick"]');
  const codeInput = root.querySelector('[name="code"]');
  const submitBtn = root.querySelector('[data-k="submit"]');
  const ctaText = root.querySelector('[data-k="cta"]');
  const sendBtn = root.querySelector('[data-act="send"]');
  const switchBtn = root.querySelector('[data-act="bycode"]');
  const pwField = root.querySelector('.is-pw');
  const codeField = root.querySelector('.is-code');
  const nickField = root.querySelector('.is-nick');

  const say = (text, ok) => {
    NOTE.text = text || '';
    if (note) {
      note.textContent = text || '';
      note.classList.toggle('is-ok', Boolean(ok));
    }
  };

  const sync = () => {
    const isReg = st.tab === 'register';
    root.querySelectorAll('.v15-auth-tab').forEach((b) => {
      const on = b.dataset.tab === st.tab;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    if (pwField) pwField.hidden = st.byCode;
    if (codeField) codeField.hidden = !st.byCode;
    if (nickField) nickField.hidden = !isReg;
    if (ctaText) ctaText.textContent = isReg ? '注册并登录' : '登录';
    if (switchBtn) switchBtn.textContent = st.byCode
      ? '改用密码登录'
      : (isReg ? '改用验证码注册' : '改用验证码登录');
    if (sendBtn) {
      sendBtn.textContent = st.timer > 0 ? st.timer + 's 后重发' : '发送验证码';
      sendBtn.disabled = st.timer > 0 || st.busy;
    }
    if (submitBtn) submitBtn.disabled = st.busy;
    if (pwInput) pwInput.setAttribute('autocomplete', isReg ? 'new-password' : 'current-password');
  };

  const startTimer = () => {
    clearInterval(st.timerId);
    st.timer = 60;
    st.timerId = setInterval(() => {
      st.timer -= 1;
      if (st.timer <= 0) {
        clearInterval(st.timerId);
        st.timer = 0;
      }
      sync();
    }, 1000);
    sync();
  };

  root.addEventListener('click', (e) => {
    const tabBtn = e.target.closest('[data-tab]');
    if (tabBtn) {
      st.tab = tabBtn.dataset.tab === 'register' ? 'register' : 'login';
      say('', false);
      sync();
      return;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'bycode') {
      st.byCode = !st.byCode;
      say('', false);
      sync();
      if (st.byCode) codeInput?.focus();
      return;
    }
    if (act === 'send') {
      if (st.busy || st.timer > 0) return;
      const target = String(idInput?.value || '').trim();
      if (!target) {
        say('先填邮箱或手机号，再发验证码。', false);
        idInput?.focus();
        return;
      }
      st.busy = true;
      sync();
      say('正在发验证码…', true);
      authApi.sendCode(target, st.tab === 'register' ? 'register' : 'login')
        .then((res) => {
          const r = res?.data || res || {};
          const via = target.includes('@') ? '邮箱' : '手机号';
          if (r.email_sent === false && target.includes('@')) {
            say('邮件通道没连通，验证码没发出去 · 先改用密码登录/注册', false);
          } else if (r.sms_sent === false && !target.includes('@')) {
            say('短信通道还没配 · 手机号请改用密码登录/注册', false);
          } else {
            say('验证码已发到' + via + ' · 10 分钟内有效', true);
            startTimer();
          }
        })
        .catch((err) => say(mapError(err, st.tab, true), false))
        .finally(() => {
          st.busy = false;
          sync();
        });
    }
  });

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    if (st.busy) return;
    const target = String(idInput?.value || '').trim();
    const pw = String(pwInput?.value || '');
    const nick = String(nickInput?.value || '').trim();
    const code = String(codeInput?.value || '').trim();
    const isReg = st.tab === 'register';

    if (!target) { say('先填邮箱或手机号。', false); idInput?.focus(); return; }
    if (st.byCode) {
      if (!/^\d{6}$/.test(code)) { say('验证码是 6 位数字。', false); codeInput?.focus(); return; }
    } else if (!pw) {
      say('密码还没填。', false); pwInput?.focus(); return;
    } else if (isReg && pw.length < PW_MIN) {
      say('密码至少 8 位。', false); pwInput?.focus(); return;
    }

    st.busy = true;
    sync();
    say(isReg ? '正在注册…' : '正在登录…', true);

    let call;
    if (st.byCode) {
      call = isReg ? authApi.registerWithCode(target, code, nick) : authApi.loginWithCode(target, code);
    } else {
      call = isReg ? authApi.register(target, pw, nick) : authApi.login(target, pw);
    }

    call.then((res) => {
      saveSession(res || {});
      say('好了，正在进去…', true);
      setTimeout(afterLogin, 220);
    }).catch((err) => {
      say(mapError(err, st.tab, st.byCode), false);
    }).finally(() => {
      st.busy = false;
      sync();
    });
  });

  sync();
  return root;
}
