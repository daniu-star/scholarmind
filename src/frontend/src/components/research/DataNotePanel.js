// 数据笺（架构 V2）：服务端只出「数」，浏览器出「画」
//
// 取代 T22 的 Bitmap 图表：不再请求 PNG、不再需要加载/下载图片。
// * 版式表格按列对齐，数字右对齐、千分位；
// * 内联 SVG 以墨线绘制折线，横轴取首列，纵轴取其余列；
// * 「笺注」折叠出值域、全量摘要、来源与清洗策略——服务端算的，前端只展示；
// * 复制 Markdown / CSV 让数据能带走去别处排版，弥补没有图片的损失。
import { createElement } from '../../utils/dom.js';
import { button, labeledField, notice, pill, shortId } from './shared.js';

const DEFAULT_VALUES = { tableIndex: 0, xColumn: '', yColumns: '', };

function select(options, value, { onChange, disabled }) {
  const el = createElement('select', {
    className: 'rw-input',
    disabled: disabled ? 'disabled' : undefined,
  });
  options.forEach(([key, label]) => {
    const opt = createElement('option', { value: key }, label);
    if (key === value) opt.selected = true;
    el.appendChild(opt);
  });
  if (onChange && !disabled) el.addEventListener('change', () => onChange(el.value));
  return el;
}

function textInput(value, { onChange, placeholder, disabled }) {
  const el = createElement('input', {
    className: 'rw-input',
    type: 'text',
    value: value || '',
    placeholder: placeholder || '',
  });
  if (disabled) el.disabled = true;
  if (onChange && !disabled) el.addEventListener('input', () => onChange(el.value));
  return el;
}

function fmt(value) {
  if (!Number.isFinite(value)) return '—';
  if (Number.isInteger(value)) return String(value);
  const abs = Math.abs(value);
  if (abs !== 0 && (abs >= 1e6 || abs < 1e-4)) return value.toExponential(3);
  return String(Number(value.toFixed(4)));
}

function fmtAxis(value) {
  if (!Number.isFinite(value)) return '';
  if (Number.isInteger(value)) return String(value);
  return Number(value.toFixed(2)).toString();
}

/** 把两种行布局统一成「首列是横轴」的二维表，供版式表格与复制复用。 */
function noteRows(result) {
  const rows = result.rows || [];
  if (result.row_layout === 'series') {
    const labels = result.x_labels || [];
    return rows.map((row, index) => [labels[index] ?? String(index + 1), ...row]);
  }
  return rows;
}

/** 横向标签是否可当作数值轴（分类轴按等距排布，刻度显示编号而非假数值）。 */
function xIsNumeric(result) {
  return result.row_layout !== 'series';
}

/** Markdown 管道表；用于“带走数据”。 */
function toMarkdown(result) {
  const head = `| ${result.columns.join(' | ')} |`;
  const rule = `| ${result.columns.map(() => '---').join(' | ')} |`;
  const body = noteRows(result).map((row) => `| ${row.map(fmt).join(' | ')} |`);
  return [head, rule, ...body].join('\n');
}

function toCsv(result) {
  const esc = (value) => {
    const text = fmt(value);
    return /[",\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
  };
  const rows = noteRows(result);
  return [result.columns.map(esc).join(','), ...rows.map((row) => row.map(esc).join(','))].join('\n');
}

async function copyText(text, label) {
  try {
    await navigator.clipboard.writeText(text);
    return `${label}已复制`;
  } catch (err) {
    return `${label}复制失败，请手动选择表格`;
  }
}

/** 版式表格：首列为横轴，其余为数值列。 */
function noteTable(result) {
  const table = createElement('table', { className: 'note-table' });
  const thead = createElement('thead');
  const headRow = createElement('tr');
  result.columns.forEach((name, index) => {
    headRow.appendChild(
      createElement(
        'th',
        { className: index === 0 ? 'note-th note-th--axis' : 'note-th' },
        name
      )
    );
  });
  thead.appendChild(headRow);
  table.appendChild(thead);

  const tbody = createElement('tbody');
  noteRows(result).forEach((row) => {
    const tr = createElement('tr');
    row.forEach((value, index) => {
      const axis = index === 0 && !xIsNumeric(result);
      tr.appendChild(
        createElement(
          'td',
          { className: index === 0 && !axis ? 'note-td note-td--axis' : axis ? 'note-td note-td--label' : 'note-td note-td--num' },
          index === 0 && axis ? String(value) : fmt(value)
        )
      );
    });
    tbody.appendChild(tr);
  });
  table.appendChild(tbody);

  const wrap = createElement('div', { className: 'note-table-wrap' });
  wrap.appendChild(table);
  return wrap;
}

/** 内联墨线图：横轴首列（数值或分类等距）、纵轴其余列，多列时用透明度区分。 */
function noteChart(result) {
  const { columns } = result;
  const rows = noteRows(result);
  if (!rows.length || columns.length < 2) return null;

  const W = 560;
  const H = 210;
  const PAD = { l: 44, r: 16, t: 16, b: 30 };
  const innerW = W - PAD.l - PAD.r;
  const innerH = H - PAD.t - PAD.b;

  const numericX = xIsNumeric(result);
  const xs = rows.map((row) => row[0]);
  const xMin = numericX ? Math.min(...xs) : 0;
  const xMax = numericX ? Math.max(...xs) : Math.max(rows.length - 1, 1);
  const ySeries = [];
  for (let c = 1; c < columns.length; c += 1) {
    ySeries.push({ name: columns[c], values: rows.map((row) => row[c]) });
  }
  const allY = ySeries.flatMap((item) => item.values);
  let yMin = Math.min(...allY);
  let yMax = Math.max(...allY);
  if (yMin === yMax) {
    yMin -= 1;
    yMax += 1;
  }

  const sx = (x, index) => {
    if (!numericX) {
      return rows.length === 1
        ? PAD.l + innerW / 2
        : PAD.l + (index / (rows.length - 1)) * innerW;
    }
    return xMax === xMin ? PAD.l + innerW / 2 : PAD.l + ((x - xMin) / (xMax - xMin)) * innerW;
  };
  const sy = (y) => PAD.t + innerH - ((y - yMin) / (yMax - yMin)) * innerH;

  const parts = [];
  // 网格与坐标轴：四道横线，颜色走 CSS 变量，暗亮主题都成立。
  for (let i = 0; i <= 3; i += 1) {
    const y = PAD.t + (innerH / 3) * i;
    parts.push(`<line class="note-grid" x1="${PAD.l}" y1="${y.toFixed(1)}" x2="${W - PAD.r}" y2="${y.toFixed(1)}" />`);
  }
  parts.push(`<line class="note-axis" x1="${PAD.l}" y1="${PAD.t}" x2="${PAD.l}" y2="${PAD.t + innerH}" />`);
  parts.push(`<line class="note-axis" x1="${PAD.l}" y1="${PAD.t + innerH}" x2="${W - PAD.r}" y2="${PAD.t + innerH}" />`);

  ySeries.forEach((series, index) => {
    const points = series.values
      .map((value, i) => `${sx(xs[i], i).toFixed(1)},${sy(value).toFixed(1)}`)
      .join(' ');
    const opacity = ySeries.length === 1 ? 1 : Math.max(0.45, 1 - index * 0.25);
    parts.push(
      `<polyline class="note-line" points="${points}" opacity="${opacity}" />`
    );
    parts.push(
      `<text class="note-label" x="${W - PAD.r}" y="${PAD.t + 12 + index * 17}" text-anchor="end">${escapeXml(series.name)}</text>`
    );
  });

  if (numericX) {
    const ticks = 4;
    for (let i = 0; i <= ticks; i += 1) {
      const ratio = i / ticks;
      const x = PAD.l + innerW * ratio;
      const value = xMin + (xMax - xMin) * ratio;
      parts.push(
        `<text class="note-label" x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle">${escapeXml(fmtAxis(value))}</text>`
      );
    }
  } else {
    // 分类轴：最多标 5 个标签，超长截断——完整标签在版式表格与复制文本里。
    const step = Math.max(1, Math.ceil(rows.length / 5));
    rows.forEach((row, index) => {
      if (index % step !== 0 && index !== rows.length - 1) return;
      const x = sx(xs[index], index);
      const label = String(row[0] ?? '');
      const text = label.length > 8 ? `${label.slice(0, 8)}…` : label;
      parts.push(
        `<text class="note-label" x="${x.toFixed(1)}" y="${H - 8}" text-anchor="middle">${escapeXml(text)}</text>`
      );
    });
  }

  [yMin, yMin + (yMax - yMin) / 2, yMax].forEach((value, index) => {
    const y = PAD.t + innerH - (innerH / 2) * index;
    parts.push(
      `<text class="note-label" x="${PAD.l - 8}" y="${(y + 3).toFixed(1)}" text-anchor="end">${escapeXml(fmtAxis(value))}</text>`
    );
  });

  const wrap = createElement('div', { className: 'note-chart' });
  wrap.innerHTML = `<svg viewBox="0 0 ${W} ${H}" role="img" aria-label="数据笺墨线图">${parts.join('')}</svg>`;
  return wrap;
}

function escapeXml(text) {
  return String(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** 笺注：值域、摘要、来源与清洗策略（全部来自服务端）。 */
function noteAnnotations(result) {
  const rows = [];
  rows.push(['行数', result.truncated ? `${result.row_count} / ${result.total_rows}（已截断）` : String(result.total_rows)]);
  Object.entries(result.value_ranges || {}).forEach(([column, range]) => {
    rows.push([`值域 · ${column}`, `${fmt(range?.min)} – ${fmt(range?.max)}`]);
  });
  rows.push(['数据摘要', shortId(result.data_digest, 18)]);
  rows.push(['文档版本', shortId(result.source?.document_version_id || '', 14)]);
  rows.push(['清洗策略', '非数值即拒绝，不插值、不丢行']);
  const skipped = result.cleaning?.skipped_columns || [];
  if (skipped.length) {
    rows.push(['已跳过列', skipped.join('、')]);
  }
  if (result.row_layout === 'series') {
    rows.push(['横轴', `${result.x_name}（分类轴，按原文标签等距排布）`]);
  }
  rows.push(['绘制方式', '浏览器内绘制，不生成图片文件']);

  const list = createElement('dl', { className: 'note-annot' });
  rows.forEach(([key, value]) => {
    list.appendChild(createElement('dt', {}, key));
    list.appendChild(createElement('dd', {}, value));
  });
  return list;
}

/**
 * @param {object} options
 * @param {string[]} [options.columns] 当前版本第一张表的列名
 * @param {Array} [options.tables] 可选的表（多表时让用户显式选）
 * @param {number} [options.tableCount]
 * @param {string} [options.disabledReason] 非空即禁用生成按钮
 * @param {object} [options.values] {tableIndex,xColumn,yColumns}
 * @param {object|null} [options.result] 数据笺响应
 * @param {string} [options.error]
 * @param {boolean} [options.loading]
 * @param {(patch:object)=>void} [options.onChange]
 * @param {()=>void} [options.onGenerate]
 */
export function DataNotePanel({
  columns = [],
  tables = [],
  tableCount = 0,
  disabledReason = '',
  values = DEFAULT_VALUES,
  result = null,
  error = '',
  loading = false,
  onChange = () => {},
  onGenerate = () => {},
} = {}) {
  const current = { ...DEFAULT_VALUES, ...(values || {}) };
  const disabled = Boolean(disabledReason) || loading;

  const card = createElement('section', { className: 'rw-card note-panel' });
  const head = createElement('div', { className: 'rw-card-head' });
  head.appendChild(createElement('h3', { className: 'rw-card-title' }, '数据笺'));
  head.appendChild(
    pill(
      disabledReason ? '不可用' : tableCount > 0 ? `识别到 ${tableCount} 张表` : '待识别表格',
      disabledReason ? 'red' : tableCount > 0 ? 'green' : 'gray'
    )
  );
  card.appendChild(head);
  card.appendChild(
    createElement(
      'p',
      { className: 'rw-card-sub' },
      '取当前版本的表格，给出可复核的表格与墨线图；分类轴保留原文标签，非数值列如实跳过。'
    )
  );

  if (disabledReason) {
    card.appendChild(notice({ tone: 'amber', title: '数据笺当前不可用', text: disabledReason }));
  } else if (tableCount === 0) {
    card.appendChild(
      notice({
        tone: 'gray',
        title: '此卷无表，可继续诊断',
        text: '上传含表格的 Markdown/CSV/XLSX/Word 后，这里会列出可选列名。',
      })
    );
  }

  const grid = createElement('div', { className: 'note-form' });
  if (tables.length > 1) {
    const options = tables.map((item) => [
      String(item.index),
      `表 ${item.index + 1}（${item.columns.join(' / ').slice(0, 40)}）`,
    ]);
    grid.appendChild(
      labeledField(
        '表格',
        select(options, String(current.tableIndex ?? 0), {
          disabled,
          onChange: (value) => onChange({ tableIndex: Number(value) }),
        }),
        '多张表时显式选择，不做自动猜测'
      )
    );
  }
  grid.appendChild(
    labeledField(
      '横轴列',
      textInput(current.xColumn, {
        disabled,
        placeholder: columns[0] || '首列',
        onChange: (xColumn) => onChange({ xColumn }),
      }),
      '留空则取首列'
    )
  );
  grid.appendChild(
    labeledField(
      '纵轴列',
      textInput(current.yColumns, {
        disabled,
        placeholder: columns.slice(1).join(', ') || '其余列',
        onChange: (yColumns) => onChange({ yColumns }),
      }),
      '逗号分隔；留空则取其余列'
    )
  );
  card.appendChild(grid);

  const actions = createElement('div', { className: 'note-actions' });
  actions.appendChild(
    button(loading ? '正在取数…' : '生成数据笺', {
      tone: 'primary',
      disabled,
      onClick: onGenerate,
    })
  );
  card.appendChild(actions);

  if (error) {
    card.appendChild(notice({ tone: 'red', title: '取数失败', text: error }));
  }

  if (result) {
    const sheet = createElement('div', { className: 'note-sheet' });
    const meta = createElement('div', { className: 'note-sheet-head' });
    meta.appendChild(
      createElement('span', { className: 'note-sheet-title' }, `${result.columns.join(' · ')}`)
    );
    meta.appendChild(pill(`${result.row_count} 行`, 'gray'));
    sheet.appendChild(meta);

    const chart = noteChart(result);
    if (chart) sheet.appendChild(chart);
    sheet.appendChild(noteTable(result));
    sheet.appendChild(noteAnnotations(result));

    const tools = createElement('div', { className: 'note-tools' });
    const status = createElement('span', { className: 'note-copy-status' });
    tools.appendChild(
      button('复制 Markdown', {
        tone: 'ghost',
        onClick: async () => {
          status.textContent = await copyText(toMarkdown(result), 'Markdown ');
        },
      })
    );
    tools.appendChild(
      button('复制 CSV', {
        tone: 'ghost',
        onClick: async () => {
          status.textContent = await copyText(toCsv(result), 'CSV ');
        },
      })
    );
    tools.appendChild(status);
    sheet.appendChild(tools);

    card.appendChild(sheet);
  }

  return card;
}
