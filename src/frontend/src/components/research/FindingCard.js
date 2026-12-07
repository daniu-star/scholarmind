// R1-T18 · 单条诊断项卡片（严重度/定位/依据/未解决项）
import { createElement } from '../../utils/dom.js';
import {
  button,
  notice,
  pill,
  severityMeta,
  shortId,
} from './shared.js';

const VERIFICATION_LABELS = {
  tool: '工具校验',
  model: '模型判断',
  human: '需人工确认',
  none: '无校验',
};

function locatorLines(locator) {
  if (!locator) return [];
  if (typeof locator === 'string') return [locator];
  if (typeof locator !== 'object') return [String(locator)];
  return Object.entries(locator)
    .filter(([, value]) => value !== null && value !== undefined && value !== '')
    .map(([key, value]) => `${key}: ${typeof value === 'object' ? JSON.stringify(value) : value}`);
}

const MATERIAL_LABELS = {
  full_text: '全文',
  abstract: '摘要',
  metadata: '仅元数据',
};

function materialLabel(level) {
  return MATERIAL_LABELS[level] || '仅元数据';
}

export function FindingCard({
  finding,
  index = 0,
  selected = false,
  onToggle,
  onAdopt,
  adoptDisabled = false,
  adoptDisabledReason = '',
} = {}) {
  const severity = severityMeta(finding.severity);
  const cardEl = createElement('article', {
    className: `rw-finding rw-finding-${finding.severity || 'minor'}${selected ? ' rw-finding-selected' : ''}`,
    'aria-label': `诊断项 ${index + 1}`,
  });

  const head = createElement('div', { className: 'rw-finding-head' });
  const checkId = `rw-finding-${finding.id}`;
  const checkbox = createElement('input', {
    type: 'checkbox',
    id: checkId,
    className: 'rw-check',
    'aria-label': `选择诊断项 ${index + 1} 作为修改目标`,
  });
  checkbox.checked = Boolean(selected);
  checkbox.addEventListener('change', () => onToggle?.(finding.id, checkbox.checked));
  head.appendChild(checkbox);

  const label = createElement('label', { className: 'rw-finding-label', for: checkId });
  label.appendChild(pill(`${severity.label} · ${finding.category || '未分类'}`, severity.tone));
  label.appendChild(
    pill(finding.scope === 'local' ? '局部片段' : '全文范围', finding.scope === 'local' ? 'gray' : 'blue')
  );
  label.appendChild(
    createElement(
      'span',
      { className: 'rw-small rw-muted' },
      `${VERIFICATION_LABELS[finding.verification_method] || finding.verification_method || '未知校验'} · 编号 ${shortId(finding.id, 14)}`
    )
  );
  head.appendChild(label);
  cardEl.appendChild(head);

  if (finding.required_user_action) {
    cardEl.appendChild(
      notice({
        tone: 'amber',
        title: '需要你处理',
        text: finding.required_user_action,
      })
    );
  }

  const body = createElement('div', { className: 'rw-finding-body' });

  const problem = createElement('div', { className: 'rw-finding-section' });
  problem.appendChild(createElement('h4', { className: 'rw-finding-title' }, finding.problem || '问题描述为空'));
  if (finding.quote) {
    const quote = createElement('blockquote', { className: 'rw-quote' }, finding.quote);
    problem.appendChild(quote);
  }
  const locs = locatorLines(finding.locator);
  if (locs.length) {
    const locBox = createElement('div', { className: 'rw-locator' });
    locBox.appendChild(createElement('span', { className: 'rw-label' }, '定位'));
    const list = createElement('ul', { className: 'rw-plain-list rw-mono-list' });
    locs.forEach((line) => list.appendChild(createElement('li', {}, line)));
    locBox.appendChild(list);
    problem.appendChild(locBox);
  }
  body.appendChild(problem);

  if (finding.reason) {
    const reason = createElement('div', { className: 'rw-finding-section' });
    reason.appendChild(createElement('h4', { className: 'rw-finding-title' }, '为什么是问题'));
    reason.appendChild(createElement('p', { className: 'rw-finding-text' }, finding.reason));
    body.appendChild(reason);
  }

  if (finding.recommendation) {
    const recommendation = createElement('div', { className: 'rw-finding-section' });
    recommendation.appendChild(createElement('h4', { className: 'rw-finding-title' }, '修改建议'));
    recommendation.appendChild(createElement('p', { className: 'rw-finding-text' }, finding.recommendation));
    body.appendChild(recommendation);
  }

  // MARKER_SOURCE_LINKS：把「文献引用」对到项目里已保存的来源。
  if (Array.isArray(finding.source_links) && finding.source_links.length) {
    const links = createElement('div', { className: 'rw-finding-section' });
    links.appendChild(
      createElement('h4', { className: 'rw-finding-title' }, `项目来源（${finding.source_links.length}）`)
    );
    const list = createElement('div', { className: 'rw-src-links' });
    finding.source_links.forEach((link) => {
      const row = createElement('div', { className: 'rw-src-link' });
      const main = createElement('div', { className: 'rw-src-link-main' });
      main.appendChild(
        createElement('span', { className: 'rw-src-link-title' }, link.title || '（无标题）')
      );
      const meta = [link.authors, link.year ? String(link.year) : '', link.doi || ''].filter(Boolean);
      if (meta.length) {
        main.appendChild(createElement('span', { className: 'rw-src-link-meta' }, meta.join(' · ')));
      }
      row.appendChild(main);
      const tags = createElement('div', { className: 'rw-src-link-tags' });
      tags.appendChild(pill(materialLabel(link.material_level), link.material_level === 'full_text' ? 'green' : 'gray'));
      if (link.match === 'doi') tags.appendChild(pill('DOI 对上', 'green'));
      row.appendChild(tags);
      list.appendChild(row);
    });
    links.appendChild(list);
    body.appendChild(links);
  } else if (finding.source_gap) {
    const gap = createElement('div', { className: 'rw-finding-section' });
    const box = createElement('div', { className: 'rw-src-gap' });
    box.appendChild(createElement('span', { className: 'rw-src-gap-title' }, '引用的文献不在项目来源里'));
    const misses = Array.isArray(finding.unmatched_citations) ? finding.unmatched_citations : [];
    if (misses.length) {
      const texts = misses.slice(0, 4).map((item) => {
        if (item && item.kind === 'doi') return `DOI ${item.value || ''}`.trim();
        const author = item && item.value ? item.value : '未识别作者';
        const year = item && item.year ? ` ${item.year}` : '';
        return `${author}${year}`;
      });
      box.appendChild(createElement('span', { className: 'rw-src-gap-list' }, texts.join('、')));
    }
    gap.appendChild(box);
    body.appendChild(gap);
  }

  if (Array.isArray(finding.evidence_refs) && finding.evidence_refs.length) {
    const evidence = createElement('div', { className: 'rw-finding-section' });
    evidence.appendChild(createElement('h4', { className: 'rw-finding-title' }, `依据（${finding.evidence_refs.length}）`));
    const chips = createElement('div', { className: 'rw-chips' });
    // P1-03：短 ID 本身读不出内容，也不能点。改为可展开：点一下展开完整引用文本。
    const full = createElement('div', { className: 'rw-ref-full', hidden: 'hidden' });
    finding.evidence_refs.forEach((ref) => {
      const text = typeof ref === 'string' ? ref : JSON.stringify(ref);
      const chip = createElement('button', {
        className: 'rw-ref-pill',
        type: 'button',
        title: text,
        'aria-expanded': 'false',
      }, shortId(text, 40));
      chip.addEventListener('click', () => {
        const row = createElement('div', { className: 'rw-ref-row' },
          createElement('span', { className: 'rw-ref-quote' }, text),
        );
        const opened = chip.getAttribute('aria-expanded') === 'true';
        chip.setAttribute('aria-expanded', opened ? 'false' : 'true');
        chip.classList.toggle('is-open', !opened);
        if (opened) { row.remove(); return; }
        full.hidden = false;
        full.appendChild(row);
      });
      chips.appendChild(chip);
    });
    full.hidden = true;
    evidence.appendChild(chips);
    evidence.appendChild(full);
    body.appendChild(evidence);
  }

  if (Array.isArray(finding.checked_sections) && finding.checked_sections.length) {
    const checked = createElement('div', { className: 'rw-finding-section' });
    checked.appendChild(createElement('h4', { className: 'rw-finding-title' }, '已核对的小节'));
    const chips = createElement('div', { className: 'rw-chips' });
    finding.checked_sections.forEach((section) => {
      chips.appendChild(pill(typeof section === 'string' ? section : JSON.stringify(section), 'gray'));
    });
    checked.appendChild(chips);
    body.appendChild(checked);
  }

  cardEl.appendChild(body);

  const footer = createElement('div', { className: 'rw-finding-footer' });
  if (adoptDisabled && adoptDisabledReason) {
    footer.appendChild(createElement('span', { className: 'rw-hint' }, adoptDisabledReason));
  }
  if (onAdopt) {
    footer.appendChild(
      button('仅此项生成修改建议', {
        onClick: () => onAdopt(finding),
        disabled: adoptDisabled,
        title: adoptDisabled ? adoptDisabledReason : '创建只含该诊断项的 revision 任务',
      })
    );
  }
  cardEl.appendChild(footer);

  return cardEl;
}
