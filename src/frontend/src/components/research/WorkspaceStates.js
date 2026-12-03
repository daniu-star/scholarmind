// R1-T18 · 工作区级状态视图：loading / unauthorized / error / 能力面板
import { createElement } from '../../utils/dom.js';
import {
  capabilityMeta,
  pill,
  notice,
  button,
  iconBox,
} from './shared.js';
import { iconAlert, iconRefresh } from '../../utils/icons.js';

const CAPABILITY_LABELS = {
  database: '数据库',
  'model.llm': '语言模型',
  'document.parser.text': '文本解析（txt/md）',
  'document.parser.pdf': 'PDF 解析',
  'document.parser.docx': 'Word 解析',
  'retrieval.vector': '向量检索',
  'sources.metadata': '来源元数据',
  'library.local': '本地文献库',
  'task.engine': '任务引擎',
  'task.review': '全文诊断任务',
  'task.draft_from_outline': '大纲起草任务',
  'task.revision': '修改建议任务',
  'export.md': 'Markdown 导出',
  'export.docx': 'Word 导出',
  skills: '技能',
  code_execution: '代码执行',
  browser_agent: '浏览器代理',
  chart_generation: '图表生成',
};

const PRIORITY = [
  'database',
  'model.llm',
  'task.engine',
  'task.review',
  'task.revision',
  'document.parser.text',
  'document.parser.pdf',
  'document.parser.docx',
  'export.md',
  'export.docx',
  'sources.metadata',
  'retrieval.vector',
  'library.local',
  'task.draft_from_outline',
  'skills',
  'code_execution',
  'browser_agent',
  'chart_generation',
];

export function capabilityLabel(name) {
  return CAPABILITY_LABELS[name] || name;
}

export function LoadingState(text = '正在读取研究域能力与项目…') {
  const wrap = createElement('div', { className: 'rw-state rw-loading', role: 'status', 'aria-live': 'polite' });
  wrap.appendChild(createElement('div', { className: 'rw-spinner', 'aria-hidden': 'true' }));
  wrap.appendChild(createElement('p', { className: 'rw-state-title' }, text));
  wrap.appendChild(createElement('p', { className: 'rw-state-text' }, '首次加载需要一点时间；如果长时间没有响应，可稍后重试。'));
  return wrap;
}

export function UnauthorizedState({ onLogin, message = '' } = {}) {
  const wrap = createElement('div', { className: 'rw-state rw-unauthorized', role: 'alert' });
  const icon = iconBox(iconAlert, 28);
  icon.className += ' rw-state-icon';
  wrap.appendChild(icon);
  wrap.appendChild(createElement('h2', { className: 'rw-state-title' }, '需要登录后才能使用研究工作区'));
  wrap.appendChild(
    createElement(
      'p',
      { className: 'rw-state-text' },
      message || '研究域接口全部要求 Bearer Token。登录后本页会自动恢复最近一次的项目、文档与任务。'
    )
  );
  wrap.appendChild(
    notice({
      tone: 'gray',
      text: '未登录时不会读取或写入任何研究数据；页面也不会假装成功。',
    })
  );
  const actions = createElement('div', { className: 'rw-state-actions' });
  actions.appendChild(button('去登录', {
    tone: 'primary',
    onClick: () => {
      if (typeof onLogin === 'function') onLogin();
      else window.location.hash = 'auth';
    },
  }));
  wrap.appendChild(actions);
  return wrap;
}

export function ErrorState({ error, onRetry } = {}) {
  const wrap = createElement('div', { className: 'rw-state rw-error', role: 'alert' });
  const icon = iconBox(iconAlert, 28);
  icon.className += ' rw-state-icon';
  wrap.appendChild(icon);
  wrap.appendChild(createElement('h2', { className: 'rw-state-title' }, '研究工作区没加载出来'));
  // 面向用户的文案：不暴露接口路径、状态码与内部错误码；网络类错误自动重试。
  const offline = !error?.status;
  wrap.appendChild(
    createElement(
      'p',
      { className: 'rw-state-text' },
      offline ? '暂时连接不上服务，正在自动重试；也可以点下面的按钮立即重试。' : '服务返回了一个异常，请稍后重试。'
    )
  );
  if (error?.status >= 500) {
    wrap.appendChild(
      createElement('p', { className: 'rw-state-meta' }, '如果反复出现，请把当前时间反馈给我们以便排查。')
    );
  }
  if (offline && onRetry) {
    setTimeout(() => { if (document.contains(wrap)) onRetry(); }, 8000);
  }
  const actions = createElement('div', { className: 'rw-state-actions' });
  if (onRetry) {
    const retry = button('重新加载', { onClick: onRetry });
    retry.insertBefore(iconBox(iconRefresh, 14), retry.firstChild);
    actions.appendChild(retry);
  }
  actions.appendChild(button('去登录', { onClick: () => { window.location.hash = 'auth'; } }));
  wrap.appendChild(actions);
  return wrap;
}

export function CapabilityPanel({ capabilities = [], loading = false, error = null } = {}) {
  const wrap = createElement('section', { className: 'rw-card rw-cap-card', 'aria-label': '功能状态' });
  const head = createElement('div', { className: 'rw-card-head' });
  const left = createElement('div');
  left.appendChild(createElement('h2', { className: 'rw-card-title' }, '功能状态'));
  const limits = capabilities.filter((cap) => cap.status !== 'ready');
  left.appendChild(
    createElement(
      'p',
      { className: 'rw-card-sub' },
      loading || !capabilities.length
        ? '正在读取功能状态…'
        : limits.length
          ? '下列功能当前受限，相关按钮会禁用并说明原因；其余功能可正常使用。'
          : '全部功能可用。'
    )
  );
  head.appendChild(left);
  wrap.appendChild(head);

  const body = createElement('div', { className: 'rw-card-body rw-cap-body' });
  if (loading) {
    body.appendChild(createElement('p', { className: 'rw-hint' }, '正在读取功能状态…'));
  } else if (error) {
    body.appendChild(
      notice({ tone: 'red', title: '功能状态读取失败', text: '暂时读不到功能状态，不影响已开始的诊断任务。' })
    );
  } else if (!capabilities.length) {
    body.appendChild(
      notice({
        tone: 'gray',
        title: '暂时读不到功能状态',
        text: '上传、诊断、导出仍会由服务端校验；如需帮助请联系我们。',
      })
    );
  } else {
    const ordered = [...capabilities].sort((a, b) => {
      const ai = PRIORITY.indexOf(a.name);
      const bi = PRIORITY.indexOf(b.name);
      return (ai === -1 ? 99 : ai) - (bi === -1 ? 99 : bi);
    });
    const list = createElement('ul', { className: 'rw-cap-list' });
    const readyList = createElement('ul', { className: 'rw-cap-list' });
    ordered.forEach((cap) => {
      const meta = capabilityMeta(cap.status);
      const target = cap.status === 'ready' ? readyList : list;
      const row = createElement('li', { className: 'rw-cap-row' });
      const line = createElement('div', { className: 'rw-cap-line' });
      line.appendChild(createElement('span', { className: 'rw-cap-name' }, capabilityLabel(cap.name)));
      line.appendChild(pill(meta.label, meta.tone));
      row.appendChild(line);
      if (cap.status !== 'ready') {
        const rawDetail = cap.detail == null || cap.detail === ''
          ? ''
          : (typeof cap.detail === 'string' ? cap.detail : JSON.stringify(cap.detail));
        const detail = [cap.reason, cap.granularity ? `粒度：${cap.granularity}` : '', rawDetail]
          .filter(Boolean)
          .join(' · ');
        if (detail) row.appendChild(createElement('p', { className: 'rw-cap-reason' }, detail));
      }
      target.appendChild(row);
    });
    if (list.children.length) body.appendChild(list);
    if (readyList.children.length) {
      const more = createElement('details', { className: 'rw-cap-more' });
      more.appendChild(
        createElement('summary', {}, `查看全部 ${readyList.children.length} 项可用功能`)
      );
      more.appendChild(readyList);
      body.appendChild(more);
    }
  }
  wrap.appendChild(body);
  return wrap;
}
