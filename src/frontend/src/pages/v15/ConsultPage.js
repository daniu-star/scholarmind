/**
 * V15 咨询（#consult-external / #consult-assets）
 *
 * 为什么补这一屏：
 * 旧外壳里还有两个只认旧地址的入口 —— #external-reviewer（外审专家）与
 * #asset-collector（素材收集师）。它们不挂在任何导航上，但书签 / 外链还能打开，
 * 一打开就是另一套界面。这屏把这两个对话搬进校样室，旧地址归一到这两个新路由。
 *
 * 能力口径（均来自后端，不夸大）：
 * - 对话需登录；外审专家另外要求进阶包或月度会员（src/backend/services/entitlement_service.py
 *   的 require_external_reviewer），没有权益时后端返回 402，文案原样透出并给出价格页入口。
 * - 回答由模型生成，可能出错：屏上固定写明「引用与数字请回查原文」。
 * - 素材收集师只做对话建议，不做凭空给链接 —— 模型自己在回复里也会说这一点。
 */
import { createElement } from '../../utils/dom.js';
import { agentApi } from '../../services/agentApi.js';
import { hardGo } from '../../utils/v15Motion.js';
import { mountTopNav } from '../../utils/v15Nav.js';

const AGENTS = {
  external_reviewer: {
    key: 'external_reviewer',
    tab: '外审专家',
    kicker: '外审专家 · 进阶包 / 月度',
    title: '让外审看一眼',
    lede: '按投稿标准挑论证、文献、方法与表述的毛病。<br>它给的是参考意见，不是审稿结论；引用与数字请回查原文。',
    name: '外审专家',
    folio: '010 / 請教',
    placeholder: '贴上摘要或一段方法，问它有什么硬伤…',
    chips: [
      '量化论文的方法部分，外审最常挑哪三个毛病？',
      '我的结论写的是「相关」，怎么表述才不会被质疑因果？',
      '帮我把这段摘要改成像投期刊的语气（我贴给你）',
    ],
  },
  asset_collector: {
    key: 'asset_collector',
    tab: '素材收集师',
    kicker: '素材收集师 · 已付费账号',
    title: '素材怎么找',
    lede: '问配图方向、许可标注与出处写法。<br>它不会凭空给链接，检索与许可核对仍以素材库为准。',
    name: '素材收集师',
    folio: '011 / 素材',
    placeholder: '比如：找三张「弱关系与求职」的配图方向，要可商用…',
    chips: [
      '「弱关系与求职」这个题目，配图适合走什么方向？',
      'CC BY-NC 的图能放进论文里吗？署名怎么写？',
      '人物老照片一般从哪里找，许可怎么核？',
    ],
  },
};

function readToken() {
  try { return localStorage.getItem('sm_token') || ''; } catch { return ''; }
}

function newSessionId(agentId) {
  const t = Date.now().toString(36);
  const r = Math.random().toString(36).slice(2, 8);
  return ('v15c' + agentId.slice(0, 3) + '-' + t + '-' + r).slice(0, 48);
}

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function bodyHtml(agent) {
  return (
    '<div class="v15-consult-veil"></div>' +
    '<div class="v15-consult-kicker" data-k="kicker">' + escapeHtml(agent.kicker) + '</div>' +
    '<h1 class="v15-consult-title" data-k="title">' + escapeHtml(agent.title) + '</h1>' +
    '<p class="v15-consult-lede" data-k="lede">' + agent.lede + '</p>' +
    '<div class="v15-consult-tabs" role="tablist" aria-label="选择对话对象">' +
      Object.values(AGENTS).map((a) =>
        '<button type="button" role="tab" class="v15-consult-tab' + (a.key === agent.key ? ' is-on' : '') + '" ' +
        'data-agent="' + a.key + '" aria-selected="' + (a.key === agent.key) + '">' + a.tab + '</button>'
      ).join('') +
    '</div>' +
    '<div class="v15-consult-ask">可以这样问</div>' +
    '<ul class="v15-consult-chips" data-k="chips"></ul>' +
    '<section class="v15-consult-panel" aria-label="对话">' +
      '<ul class="v15-consult-log" data-k="log" aria-live="polite"></ul>' +
      '<div class="v15-consult-note" data-k="note" role="status" aria-live="polite"></div>' +
      '<form class="v15-consult-composer" data-k="composer" novalidate>' +
        '<textarea class="v15-consult-input" data-k="input" rows="1" maxlength="2000" ' +
        'placeholder="' + escapeHtml(agent.placeholder) + '" aria-label="输入你的问题"></textarea>' +
        '<button type="submit" class="v15-consult-send" data-k="send">发送</button>' +
      '</form>' +
      '<div class="v15-consult-gate" data-k="gate" hidden>' +
        '<p>先登录，再问' + escapeHtml(agent.name) + '。</p>' +
        '<button type="button" class="v15-consult-go" data-k="go">去登录 →</button>' +
      '</div>' +
    '</section>' +
    '<div class="v15-consult-meta">回答由模型生成，可能出错 · 引用与数字请回查原文</div>' +
    '<div class="v15-consult-folio">' + escapeHtml(agent.folio) + '</div>'
  );
}

export function V15Consult(props = {}) {
  let current = AGENTS[props.agentId] ? props.agentId : 'external_reviewer';
  const root = createElement('div', { className: 'page active v15-consult' });
  root.dataset.agent = current;
  root.innerHTML = bodyHtml(AGENTS[current]);

  mountTopNav(root);

  const $ = (k) => root.querySelector('[data-k="' + k + '"]');
  const el = {
    kicker: $('kicker'), title: $('title'), lede: $('lede'), chips: $('chips'),
    log: $('log'), note: $('note'), composer: $('composer'), input: $('input'),
    send: $('send'), gate: $('gate'), go: $('go'),
  };

  // 每个 agent 的会话与消息各自独立；切页签只换视图，不丢另一个的上下文
  const store = {};
  Object.keys(AGENTS).forEach((k) => {
    store[k] = { sid: newSessionId(k), msgs: [], busy: false };
  });

  let wired = true;
  const isAlive = () => {
    if (!root.isConnected) { wired = false; return false; }
    return wired;
  };

  function note(text, kind) {
    if (!el.note) return;
    el.note.textContent = text || '';
    el.note.className = 'v15-consult-note' + (text ? ' is-on' : '') + (kind === 'bad' ? ' is-bad' : '');
  }

  function renderChips() {
    const a = AGENTS[current];
    el.chips.innerHTML = a.chips.map((c) => '<li><button type="button" class="v15-consult-chip">' + escapeHtml(c) + '</button></li>').join('');
  }

  function msgNode(m) {
    const li = document.createElement('li');
    li.className = 'v15-consult-msg is-' + m.role + (m.streaming ? ' is-streaming' : '') + (m.err ? ' is-err' : '');
    const who = document.createElement('span');
    who.className = 'v15-consult-who';
    who.textContent = m.role === 'user' ? '你' : AGENTS[current].name;
    const body = document.createElement('div');
    body.className = 'v15-consult-body';
    body.textContent = m.text;
    li.appendChild(who);
    li.appendChild(body);
    m.node = body;
    return li;
  }

  function renderLog() {
    el.log.innerHTML = '';
    const st = store[current];
    if (!st.msgs.length) {
      const hint = document.createElement('li');
      hint.className = 'v15-consult-hint';
      hint.textContent = '问第一句吧 —— 左边那三条可以直接点。';
      el.log.appendChild(hint);
    } else {
      st.msgs.forEach((m) => el.log.appendChild(msgNode(m)));
    }
    scrollEnd();
  }

  function scrollEnd() {
    if (el.log) el.log.scrollTop = el.log.scrollHeight;
  }

  function applyAgent() {
    const a = AGENTS[current];
    root.dataset.agent = current;
    el.kicker.textContent = a.kicker;
    el.title.textContent = a.title;
    el.lede.innerHTML = a.lede;
    el.input.placeholder = a.placeholder;
    root.querySelectorAll('.v15-consult-tab').forEach((b) => {
      const on = b.dataset.agent === current;
      b.classList.toggle('is-on', on);
      b.setAttribute('aria-selected', String(on));
    });
    renderChips();
    renderLog();
    note('');
    syncGate();
    syncComposer();
  }

  function syncGate() {
    const logged = Boolean(readToken());
    if (el.gate) el.gate.hidden = logged;
    if (el.composer) el.composer.hidden = !logged;
    if (el.log) el.log.hidden = !logged;
    if (!logged) {
      // 登录后回到这一屏
      el.go.onclick = () => {
        try { sessionStorage.setItem('sm_after_login', '#' + (current === 'asset_collector' ? 'consult-assets' : 'consult-external')); } catch { /* 忽略 */ }
        hardGo('#auth');
      };
    }
  }

  function syncComposer() {
    const st = store[current];
    if (!el.send || !el.input) return;
    el.send.disabled = st.busy;
    el.send.textContent = st.busy ? '回答中…' : '发送';
  }

  function mapError(err) {
    const status = err?.status || 0;
    const data = err?.data || {};
    const code = data?.error?.code || data?.code || '';
    const raw = data?.error?.message || data?.detail?.message || data?.message || err?.message || '';
    if (status === 401 || code === 'AUTHENTICATION_FAILED') {
      return { text: '登录过期了，重新登录再问。', link: '#auth', linkText: '去登录 →' };
    }
    if (status === 402 || status === 403 || code === 'PAYMENT_REQUIRED') {
      return { text: raw || '这项咨询需要进阶包或月度会员。', link: '#pricing', linkText: '看看价格 →' };
    }
    if (status === 429 || code === 'RATE_LIMITED' || code === 'CHAT_QUOTA_EXHAUSTED') {
      return { text: raw || '问得有点快，歇一会儿再试。' };
    }
    if (status === 0 || err?.name === 'NetworkError') {
      return { text: '网络没连上，检查一下再试。' };
    }
    return { text: raw || '这次没问成，再试一次。' };
  }

  function showErr(err) {
    const m = mapError(err);
    note(m.text, 'bad');
    if (m.link) {
      const a = document.createElement('a');
      a.className = 'v15-consult-link';
      a.href = m.link;
      a.textContent = m.linkText || '去看看 →';
      el.note.appendChild(document.createTextNode(' '));
      el.note.appendChild(a);
    }
  }

  // 没装/没解析到 marked 时的兜底渲染（源码直跑模式没有打包器，裸导入会失败）：
  // 只支持模型回答里真正会出现的几种语法 —— 标题、列表、表格、加粗、行内代码、链接。
  // 先转义再套标签，所以不会把回答里的 HTML 当标签执行。
  function mdToHtml(src) {
    const esc = escapeHtml(src);
    const inline = (t) => t
      .replace(/`([^`]+)`/g, '<code>$1</code>')
      .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
      .replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>');
    const lines = esc.split(/\r?\n/);
    const out = [];
    let list = null;
    let table = null;
    let para = [];
    const flushPara = () => {
      if (para.length) {
        out.push('<p>' + inline(para.join('<br>')) + '</p>');
        para = [];
      }
    };
    const closeList = () => { if (list) { out.push('</' + list + '>'); list = null; } };
    const closeTable = () => { if (table) { out.push('</tbody></table>'); table = null; } };
    const cells = (ln) => ln.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => inline(c.trim()));
    for (let i = 0; i < lines.length; i += 1) {
      const ln = lines[i];
      const t = ln.trim();
      const isTableSep = /^\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?$/.test(t);
      if (t.startsWith('|') && i + 1 < lines.length && isTableSep) {
        flushPara(); closeList(); closeTable();
        out.push('<table><thead><tr>' + cells(ln).map((c) => '<th>' + c + '</th>').join('') + '</tr></thead><tbody>');
        table = true;
        i += 1;
        continue;
      }
      if (table && t.startsWith('|')) {
        out.push('<tr>' + cells(ln).map((c) => '<td>' + c + '</td>').join('') + '</tr>');
        continue;
      }
      closeTable();
      if (!t) { flushPara(); closeList(); continue; }
      const h = /^(#{1,4})\s+(.*)$/.exec(t);
      if (h) { flushPara(); closeList(); out.push('<h4>' + inline(h[2]) + '</h4>'); continue; }
      const ul = /^[-*+]\s+(.*)$/.exec(t);
      if (ul) {
        flushPara();
        if (list !== 'ul') { closeList(); out.push('<ul>'); list = 'ul'; }
        out.push('<li>' + inline(ul[1]) + '</li>');
        continue;
      }
      const ol = /^\d+[.)]\s+(.*)$/.exec(t);
      if (ol) {
        flushPara();
        if (list !== 'ol') { closeList(); out.push('<ol>'); list = 'ol'; }
        out.push('<li>' + inline(ol[1]) + '</li>');
        continue;
      }
      closeList();
      if (/^(-{3,}|\*{3,}|_{3,})$/.test(t)) { flushPara(); out.push('<hr>'); continue; }
      para.push(ln);
    }
    flushPara(); closeList(); closeTable();
    return out.join('');
  }

  // 模型回的是 Markdown（加粗、列表、表格）；不渲染就会满屏 ** 与 |，像没做完。
  // 流式过程中先纯文本显示（避免半截语法乱跳），收到 done 再渲染成 HTML。
  async function renderMarkdown(m) {
    if (!m || !m.node) return;
    const src = m.text || '';
    if (!src) return;
    let html = '';
    try {
      const mod = await import('marked');
      const marked = mod.marked || mod.default;
      html = marked.parse(src, { breaks: true, gfm: true });
      try {
        const p = await import('dompurify');
        const DOMPurify = p.default || p;
        html = DOMPurify.sanitize(html);
      } catch {
        html = mdToHtml(src);
      }
    } catch {
      html = mdToHtml(src);
    }
    if (m.node && isAlive() && html) {
      m.node.innerHTML = html;
      m.node.classList.add('is-md');
      scrollEnd();
    }
  }

  async function send(text) {
    const st = store[current];
    text = String(text || '').trim();
    if (!text || st.busy) return;
    note('');
    const user = { role: 'user', text };
    const ai = { role: 'ai', text: '', streaming: true };
    st.msgs.push(user, ai);
    if (st.msgs.length === 2) {
      // 清掉「问第一句吧」占位
      const hint = el.log.querySelector('.v15-consult-hint');
      if (hint) hint.remove();
    }
    el.log.appendChild(msgNode(user));
    el.log.appendChild(msgNode(ai));
    scrollEnd();

    el.input.value = '';
    st.busy = true;
    syncComposer();

    const agentKey = current;
    try {
      await agentApi.streamChat({
        agent_id: agentKey,
        session_id: st.sid,
        message: text,
        mode: 'flash',
        context: {},
      }, {
        onToken: (t) => {
          ai.text += t;
          if (ai.node && isAlive()) { ai.node.textContent = ai.text; scrollEnd(); }
        },
        onDone: (meta) => {
          ai.streaming = false;
          if (ai.node && isAlive()) {
            if (meta && meta.truncated) note('回答到长度上限了，被截断；可以追问「接着说」。');
            ai.node.parentNode && ai.node.parentNode.classList.remove('is-streaming');
            renderMarkdown(ai);
          }
        },
        onError: (e) => {
          ai.streaming = false;
          ai.err = true;
          if (!ai.text) ai.text = '这次没答上来。';
          if (ai.node && isAlive()) ai.node.textContent = ai.text;
          showErr(e);
        },
      });
    } catch (err) {
      ai.streaming = false;
      if (!ai.text) {
        ai.err = true;
        ai.text = '这次没答上来。';
        if (ai.node && isAlive()) ai.node.textContent = ai.text;
      } else {
        note('回答可能不完整（连接提前中断），可以追问「接着说」。', 'bad');
      }
      showErr(err);
    } finally {
      st.busy = false;
      if (isAlive()) {
        syncComposer();
        if (ai.node && ai.node.parentNode) ai.node.parentNode.classList.remove('is-streaming');
        scrollEnd();
      }
    }
  }

  root.addEventListener('click', (e) => {
    const tab = e.target.closest('.v15-consult-tab');
    if (tab && tab.dataset.agent && AGENTS[tab.dataset.agent]) {
      current = tab.dataset.agent;
      applyAgent();
      return;
    }
    const chip = e.target.closest('.v15-consult-chip');
    if (chip) {
      el.input.value = chip.textContent;
      el.input.focus();
      return;
    }
  });

  el.composer.addEventListener('submit', (e) => {
    e.preventDefault();
    send(el.input.value);
  });

  el.input.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
      e.preventDefault();
      send(el.input.value);
    }
  });

  applyAgent();
  return root;
}

export default V15Consult;
