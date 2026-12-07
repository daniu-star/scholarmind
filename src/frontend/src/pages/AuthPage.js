import { createElement } from '../utils/dom.js';
import { state } from '../app/store.js';
import { navigateTo } from '../app/router.js';
import { authApi } from '../services/authApi.js';
import { iconMail, iconKey } from '../utils/icons.js';

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function fieldIcon(svg) {
  const el = createElement('span', {
    style: 'position:absolute;left:14px;top:50%;transform:translateY(-50%);opacity:.5;pointer-events:none;display:inline-flex;align-items:center;color:var(--text-tertiary)',
  });
  el.innerHTML = svg;
  return el;
}

export function AuthPage() {
  const page = createElement('div', { className: 'page active page-auth' });
  const card = createElement('div', { className: 'auth-card' });

  const brand = createElement('div', { className: 'auth-brand' });
  brand.innerHTML =
    '<div style="width:48px;height:48px;border-radius:14px;background:linear-gradient(135deg,var(--accent-brand),#1B5E20);display:flex;align-items:center;justify-content:center;color:#fff;font-weight:700;font-size:1.2rem;margin:0 auto 12px">SM</div>' +
    '<h2 class="auth-title" id="authTitle">登录 ScholarMind</h2>' +
    '<p style="font-size:var(--text-sm);color:var(--text-tertiary);text-align:center;margin-bottom:20px">邮箱 + 密码即可开始，验证码登录为备用方式</p>';
  card.appendChild(brand);

  let isLogin = true;
  let mode = 'password'; // password | code

  const form = createElement('form', { className: 'auth-form' });

  // 邮箱
  const emailWrap = createElement('div', { style: 'position:relative' });
  const emailInput = createElement('input', {
    type: 'text', placeholder: '您的邮箱地址', className: 'auth-input',
    required: true, inputMode: 'email', autoComplete: 'email',
    style: 'padding-left:44px',
  });
  emailWrap.appendChild(fieldIcon(iconMail(18)));
  emailWrap.appendChild(emailInput);
  form.appendChild(emailWrap);

  // 密码区（默认展示）
  const pwdArea = createElement('div', { style: 'display:flex;flex-direction:column;gap:10px' });
  const pwdWrap = createElement('div', { style: 'position:relative' });
  const passwordInput = createElement('input', {
    type: 'password', placeholder: '密码 · 至少 6 位', className: 'auth-input',
    minLength: 6, autoComplete: 'current-password', style: 'padding-left:44px',
  });
  pwdWrap.appendChild(fieldIcon(iconKey(18)));
  pwdWrap.appendChild(passwordInput);
  pwdArea.appendChild(pwdWrap);

  const nicknameInput = createElement('input', {
    type: 'text', placeholder: '昵称 · 可选', className: 'auth-input', maxLength: 64,
    style: 'display:none',
  });
  pwdArea.appendChild(nicknameInput);
  form.appendChild(pwdArea);

  // 验证码区（备用）
  const codeBlock = createElement('div', { style: 'display:none;flex-direction:column;gap:8px' });
  const codeRow = createElement('div', { style: 'display:flex;gap:10px' });
  const codeWrap = createElement('div', { style: 'position:relative;flex:1' });
  const codeInput = createElement('input', {
    type: 'text', placeholder: '6 位验证码', className: 'auth-input',
    maxLength: 6, inputMode: 'numeric', autoComplete: 'one-time-code',
    style: 'padding-left:40px',
  });
  const codeIconEl = fieldIcon('#');
  codeWrap.appendChild(codeIconEl);
  codeWrap.appendChild(codeInput);
  const sendCodeBtn = createElement('button', {
    type: 'button',
    className: 'auth-send-code-btn',
    style: 'padding:0 16px;border:1.5px solid var(--accent-brand);border-radius:12px;background:transparent;color:var(--accent-brand);font-weight:600;font-size:var(--text-sm);cursor:pointer;white-space:nowrap;transition:all .2s;min-width:100px',
  }, '发送验证码');
  codeRow.appendChild(codeWrap);
  codeRow.appendChild(sendCodeBtn);
  codeBlock.appendChild(codeRow);
  const emailHint = createElement('div', {
    style: 'font-size:var(--text-sm);color:var(--text-tertiary);text-align:center',
  }, '验证码会发送到邮箱；若收不到，请改用密码登录。');
  codeBlock.appendChild(emailHint);
  form.appendChild(codeBlock);

  // 错误区（常驻，直到下一次提交或输入变化）
  const errorEl = createElement('p', {
    className: 'auth-error', role: 'alert', 'aria-live': 'polite', hidden: true,
  });
  form.appendChild(errorEl);

  function clearError() {
    errorEl.hidden = true;
    errorEl.textContent = '';
  }
  function showError(message) {
    errorEl.textContent = message;
    errorEl.hidden = false;
  }
  [emailInput, passwordInput, nicknameInput, codeInput].forEach((input) => {
    input.addEventListener('input', clearError);
  });

  // 提交
  const submitBtn = createElement('button', { type: 'submit', className: 'btn btn-primary auth-submit' }, '登录');
  form.appendChild(submitBtn);

  // 模式切换（密码 / 验证码）
  const modeToggle = createElement('button', {
    type: 'button',
    className: 'auth-mode-toggle',
    style: 'background:none;border:none;color:var(--text-tertiary);font-size:var(--text-sm);cursor:pointer;padding:6px;width:100%',
  }, '改用邮箱验证码登录');
  form.appendChild(modeToggle);

  // 发信通道是否可用：不可用时直接隐藏验证码入口，避免用户点进死路。
  let codeUnavailable = false;
  const emailUnavailableHint = createElement('p', {
    className: 'auth-email-unavailable',
    style: 'display:none;font-size:var(--text-sm);color:var(--text-tertiary);text-align:center;margin:2px 0 0',
  }, '邮箱验证码暂不可用（服务端未配置发信通道），请使用密码登录。');
  form.appendChild(emailUnavailableHint);

  // 登录/注册切换
  const switchText = createElement('p', { className: 'auth-switch' }, '注册新账号');
  const switchLink = createElement('a', { href: '#', className: 'auth-switch-link' }, '注册');
  switchText.appendChild(switchLink);
  form.appendChild(switchText);

  form.appendChild(createElement('div', {
    style: 'font-size:var(--text-sm);color:var(--text-tertiary);text-align:center;opacity:.7;margin-top:4px',
  }, '支持 QQ邮箱 · 163 · 126 · Gmail · Outlook 等'));

  card.appendChild(form);
  page.appendChild(card);

  function applyMode() {
    const usePassword = mode === 'password';
    pwdArea.style.display = usePassword ? 'flex' : 'none';
    codeBlock.style.display = usePassword || codeUnavailable ? 'none' : 'flex';
    passwordInput.required = usePassword;
    codeInput.required = !usePassword && !codeUnavailable;
    modeToggle.style.display = codeUnavailable ? 'none' : '';
    nicknameInput.style.display = (!isLogin && usePassword) ? 'block' : 'none';
    passwordInput.placeholder = isLogin ? '密码 · 至少 6 位' : '设置密码 · 至少 6 位';
    passwordInput.setAttribute('autocomplete', isLogin ? 'current-password' : 'new-password');
    modeToggle.textContent = usePassword ? '改用邮箱验证码登录' : '改用密码登录';
    clearError();
  }

  function applyTitle() {
    const title = document.getElementById('authTitle');
    if (title) title.textContent = isLogin ? '登录 ScholarMind' : '注册 ScholarMind';
    submitBtn.textContent = isLogin ? '登录' : '注册';
    switchText.innerHTML = isLogin ? '注册新账号' : '用已有账号登录';
    const link = createElement('a', { href: '#', className: 'auth-switch-link' }, isLogin ? '注册' : '登录');
    link.addEventListener('click', (e) => { e.preventDefault(); switchMode(); });
    switchText.appendChild(link);
    applyMode();
  }

  function switchMode() {
    isLogin = !isLogin;
    clearError();
    codeInput.value = '';
    applyTitle();
  }

  fetch('/api/v1/auth/email-capability')
    .then((resp) => (resp.ok ? resp.json() : null))
    .then((cap) => {
      if (!cap || cap.available !== false) return;
      codeUnavailable = true;
      emailUnavailableHint.style.display = 'block';
      if (mode === 'code') mode = 'password';
      applyMode();
    })
    .catch(() => { /* 能力查询失败不阻塞登录 */ });

  modeToggle.addEventListener('click', () => {
    mode = mode === 'password' ? 'code' : 'password';
    clearError();
    applyMode();
  });

  // 验证码：显式失败提示 + 自动建议密码登录
  let codeCountdown = 0;
  let countdownTimer = null;
  function clearCountdown() {
    if (countdownTimer) { clearTimeout(countdownTimer); countdownTimer = null; }
    codeCountdown = 0;
    sendCodeBtn.textContent = '发送验证码';
    sendCodeBtn.disabled = false;
    sendCodeBtn.style.borderColor = '';
    sendCodeBtn.style.color = '';
  }

  sendCodeBtn.addEventListener('click', async () => {
    if (codeCountdown > 0) return;
    const target = emailInput.value.trim();
    if (!EMAIL_RE.test(target)) {
      showError('请输入有效的邮箱地址后再发送验证码。');
      emailInput.focus();
      return;
    }
    clearError();
    sendCodeBtn.disabled = true;
    sendCodeBtn.textContent = '发送中…';
    try {
      await authApi.sendCode(target, isLogin ? 'login' : 'register');
      sendCodeBtn.style.borderColor = 'var(--text-tertiary)';
      sendCodeBtn.style.color = 'var(--text-tertiary)';
      emailHint.textContent = '验证码已发送，请查收；可能在垃圾邮件箱。';
      emailHint.style.color = 'var(--color-success)';
      codeInput.focus();
      codeCountdown = 60;
      sendCodeBtn.textContent = codeCountdown + 's';
      const tick = () => {
        if (codeCountdown <= 1) {
          clearCountdown();
        } else {
          codeCountdown--;
          sendCodeBtn.textContent = codeCountdown + 's';
          countdownTimer = setTimeout(tick, 1000);
        }
      };
      countdownTimer = setTimeout(tick, 1000);
    } catch (err) {
      clearCountdown();
      const detail = Number(err?.status) >= 500 || err?.status == null
        ? '邮件服务暂时不可用'
        : (err?.message || '发送失败');
      emailHint.textContent = '验证码发送失败，请改用邮箱 + 密码登录 / 注册。';
      emailHint.style.color = 'var(--accent-red)';
      mode = 'password';
      applyMode();
      showError(`验证码发送失败：${detail}。已为您切换到密码登录。`);
      passwordInput.focus();
    }
  });

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const target = emailInput.value.trim();
    const code = codeInput.value.trim();
    const password = passwordInput.value;

    if (!EMAIL_RE.test(target)) {
      showError('请输入有效的邮箱地址。');
      emailInput.focus();
      return;
    }

    let action;
    if (mode === 'code') {
      if (!/^\d{6}$/.test(code)) {
        showError('请输入 6 位数字验证码，或改用密码登录。');
        codeInput.focus();
        return;
      }
      action = () => authApi.loginWithCode(target, code);
    } else {
      if (password.length < 6) {
        showError('密码至少 6 位。');
        passwordInput.focus();
        return;
      }
      action = isLogin
        ? () => authApi.login(target, password)
        : () => authApi.register(target, password, nicknameInput.value.trim());
    }

    clearError();
    submitBtn.disabled = true;
    submitBtn.textContent = '处理中…';
    try {
      const res = await action();
      state.auth = { user: res.user, token: res.access_token, isAuthenticated: true, entitlements: res.entitlements };
      localStorage.setItem('sm_token', res.access_token);
      localStorage.setItem('sm_refresh_token', res.refresh_token);
      localStorage.setItem('sm_user', JSON.stringify(res.user));
      localStorage.setItem('sm_entitlements', JSON.stringify(res.entitlements));
      const back = sessionStorage.getItem('sm_after_login');
      sessionStorage.removeItem('sm_after_login');
      navigateTo(back ? back.replace(/^#/, '') : 'homepage');
    } catch (err) {
      const status = err?.status;
      const raw = String(err?.message || '操作失败');
      if (status === 409 || /已注册/.test(raw)) {
        showError('该邮箱已注册，请切换到「登录」并使用密码进入。');
      } else if (status === 401 || /密码|凭证|credential|invalid/i.test(raw)) {
        showError(isLogin ? '邮箱或密码不正确。忘记密码可改用验证码登录。' : raw);
      } else if (status === 429) {
        showError('尝试过于频繁，请稍后再试。');
      } else {
        showError(`${isLogin ? '登录' : '注册'}失败：${raw}`);
      }
    } finally {
      submitBtn.disabled = false;
      submitBtn.textContent = isLogin ? '登录' : '注册';
    }
  });

  switchLink.addEventListener('click', (e) => { e.preventDefault(); switchMode(); });

  applyTitle();

  return page;
}
