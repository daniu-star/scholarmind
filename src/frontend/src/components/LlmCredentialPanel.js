import { createElement } from '../utils/dom.js';
import { watch } from '../app/store.js';
import { api } from '../services/api.js';
import { showToast } from '../components/ConfirmDialog.js';

/**
 * 服务凭证面板（仅管理员可见）。
 *
 * 存在的理由：线上改环境变量必须重新部署，而换 Key / 换底座是运维动作。
 * 改完立即生效，不需要发布；清空即回退到部署时的环境变量。
 * 接口永远不回传明文 Key，这里只显示后四位。
 */

const PROVIDERS = [
  { value: 'deepseek', label: 'DeepSeek 官方' },
  { value: 'zhinao', label: '360 智脑（临时）' },
  { value: 'custom', label: 'OpenAI 兼容网关' },
];

function field(label, control, hint) {
  const wrap = createElement('div', { className: 'cred-field' },
    createElement('label', { className: 'cred-label' }, label),
    control,
  );
  if (hint) wrap.appendChild(createElement('p', { className: 'cred-hint' }, hint));
  return wrap;
}

export function LlmCredentialPanel() {
  const section = createElement('div', { className: 'settings-section cred-section' });
  section.style.display = 'none'; // 确认管理员身份后再显示

  const title = createElement('div', { className: 'cred-head' },
    createElement('label', { className: 'settings-label' }, '服务凭证'),
    createElement('span', { className: 'cred-badge' }, '管理员'),
  );

  const summary = createElement('div', { className: 'cred-summary' });
  const status = createElement('p', { className: 'cred-status' }, '');
  const body = createElement('div', { className: 'cred-body' });
  body.style.display = 'none';

  // ── 表单 ────────────────────────────────────────────────
  const providerSelect = createElement('select', { className: 'form-input' });
  PROVIDERS.forEach((p) => {
    providerSelect.appendChild(
      createElement('option', { value: p.value }, p.label),
    );
  });

  const baseUrlInput = createElement('input', {
    type: 'text', className: 'form-input', placeholder: 'https://api.deepseek.com',
  });
  const flashInput = createElement('input', {
    type: 'text', className: 'form-input', placeholder: 'deepseek-v4-flash',
  });
  const proInput = createElement('input', {
    type: 'text', className: 'form-input', placeholder: 'deepseek-v4-pro',
  });
  const keyInput = createElement('input', {
    type: 'password', className: 'form-input', placeholder: '留空则不修改',
    autocomplete: 'new-password',
  });
  const thinkingRow = createElement('label', { className: 'cred-check' });
  const thinkingBox = createElement('input', { type: 'checkbox' });
  thinkingRow.appendChild(thinkingBox);
  thinkingRow.appendChild(createElement('span', {}, '关闭推理链（网关类底座必需）'));

  body.appendChild(field('底座', providerSelect));
  body.appendChild(field('Base URL', baseUrlInput, '必须以 http:// 或 https:// 开头'));
  body.appendChild(field('快速模型', flashInput, '免费用户走这个模型'));
  body.appendChild(field('深度模型', proInput, '留空则与快速模型相同'));
  body.appendChild(field('API Key', keyInput, '保存后立即生效，不会回显明文'));
  body.appendChild(thinkingRow);

  const saveBtn = createElement('button', { className: 'btn btn-primary', type: 'button' }, '保存并生效');
  const testBtn = createElement('button', { className: 'btn btn-outline', type: 'button' }, '测试连通');
  const resetBtn = createElement('button', { className: 'btn btn-outline', type: 'button' }, '恢复环境变量');

  const actions = createElement('div', { className: 'cred-actions' }, saveBtn, testBtn, resetBtn);
  body.appendChild(actions);
  body.appendChild(status);

  const toggle = createElement('button', { className: 'cred-toggle', type: 'button' }, '展开修改');
  section.appendChild(title);
  section.appendChild(summary);
  section.appendChild(toggle);
  section.appendChild(body);

  const unsubscribers = [];
  let current = null;

  function setStatus(text, tone) {
    status.textContent = text || '';
    status.dataset.tone = tone || 'info';
    status.style.display = text ? 'block' : 'none';
  }

  function renderSummary(cfg) {
    current = cfg;
    summary.innerHTML = '';
    const rows = [
      ['来源', cfg.source === 'database' ? '控制台配置' : '环境变量'],
      ['底座', cfg.provider_label || cfg.provider],
      ['Base URL', cfg.base_url || '—'],
      ['模型', `${cfg.model_flash || '—'}${cfg.model_pro && cfg.model_pro !== cfg.model_flash ? ' / ' + cfg.model_pro : ''}`],
      ['Key', cfg.has_api_key ? `已配置 ${cfg.api_key_hint}` : '未配置'],
      ['推理链', cfg.disable_thinking ? '关闭' : '开启'],
    ];
    rows.forEach(([k, v]) => {
      summary.appendChild(
        createElement('div', { className: 'cred-row' },
          createElement('span', { className: 'cred-key' }, k),
          createElement('span', { className: 'cred-val' }, v),
        ),
      );
    });

    providerSelect.value = cfg.provider || 'custom';
    baseUrlInput.value = cfg.base_url || '';
    flashInput.value = cfg.model_flash || '';
    proInput.value = cfg.model_pro || '';
    keyInput.value = '';
    thinkingBox.checked = !!cfg.disable_thinking;
    resetBtn.disabled = cfg.source !== 'database';
  }

  function readForm() {
    return {
      provider: providerSelect.value,
      base_url: baseUrlInput.value.trim(),
      model_flash: flashInput.value.trim(),
      model_pro: proInput.value.trim(),
      // 空串表示不改动，交给后端保持原 Key
      api_key: keyInput.value.trim() || null,
      disable_thinking: thinkingBox.checked,
    };
  }

  function friendly(err) {
    return (err && (err.message || err.detail)) || '请求失败';
  }

  async function load() {
    try {
      const res = await api.get('/api/v1/admin/llm-config');
      section.style.display = '';
      renderSummary(res.data || res);
    } catch (err) {
      // 非管理员：静默隐藏，不打扰普通用户
      section.style.display = 'none';
    }
  }

  saveBtn.addEventListener('click', async () => {
    const payload = readForm();
    if (!payload.base_url.startsWith('http')) {
      setStatus('Base URL 必须以 http:// 或 https:// 开头', 'error');
      return;
    }
    if (!payload.model_flash) {
      setStatus('快速模型名不能为空', 'error');
      return;
    }
    saveBtn.disabled = true;
    setStatus('保存中…', 'loading');
    try {
      const res = await api.put('/api/v1/admin/llm-config', payload);
      renderSummary(res.data || res);
      setStatus('已生效，下一次提问即走新凭证', 'success');
      showToast('服务凭证已更新', 'success');
    } catch (err) {
      setStatus(friendly(err), 'error');
    } finally {
      saveBtn.disabled = false;
    }
  });

  testBtn.addEventListener('click', async () => {
    const payload = readForm();
    testBtn.disabled = true;
    setStatus('测试中…', 'loading');
    try {
      const res = await api.post('/api/v1/admin/llm-config/probe', {
        base_url: payload.base_url || undefined,
        model: payload.model_flash || undefined,
        api_key: payload.api_key || undefined,
        disable_thinking: payload.disable_thinking,
      });
      const data = res.data || res;
      setStatus(data.detail || '未知结果', data.ok ? 'success' : 'error');
    } catch (err) {
      setStatus(friendly(err), 'error');
    } finally {
      testBtn.disabled = false;
    }
  });

  resetBtn.addEventListener('click', async () => {
    resetBtn.disabled = true;
    setStatus('恢复中…', 'loading');
    try {
      const res = await api.delete('/api/v1/admin/llm-config');
      renderSummary(res.data || res);
      setStatus('已恢复为部署时的环境变量配置', 'success');
    } catch (err) {
      setStatus(friendly(err), 'error');
    } finally {
      resetBtn.disabled = false;
    }
  });

  toggle.addEventListener('click', () => {
    const open = body.style.display !== 'none';
    body.style.display = open ? 'none' : '';
    toggle.textContent = open ? '展开修改' : '收起';
  });

  // 登录态变化（登录 / 登出 / 换账号）都要重新判定权限：
  // 登出后旧的管理员面板不能继续留在页面上。
  unsubscribers.push(watch('user', () => { load(); }));

  load();

  section._cleanup = () => {
    unsubscribers.forEach((fn) => { try { fn(); } catch (e) {} });
  };
  return section;
}
