/**
 * 首屏之下的滚动叙事：同一份稿子的三段。
 * 1 原稿 → 2 批注 → 3 导出。
 * 只改 transform / opacity，滚动进度写进 --p，不做布局读写。
 */

const LINES = [
  '一、问题的提出',
  '既有研究多把弱关系直接等同于内推机会。',
  '这一用法在中文转引中常被默认放大。',
  '本文采用 2019—2023 年三省十二城问卷，有效样本 1,420 份。',
  '在高流动行业组中，弱关系的系数明显收窄。',
  '因此前文关于跨层跳槽的推论需要加上边界。',
];

const ANNS = [
  { no: '01', head: '口径', body: '「高流动」先给阈值，别人才复现得了。' },
  { no: '02', head: '措辞', body: '系数收窄不等于不成立，建议改成「方向不变、强度减弱」。' },
];

function el(tag, cls, text) {
  const n = document.createElement(tag);
  if (cls) n.className = cls;
  if (text != null) n.textContent = text;
  return n;
}

function paper(variant) {
  const p = el('div', 'v15-act-paper is-' + variant);
  p.appendChild(el('div', 'v15-act-grain'));
  const lines = el('div', 'v15-act-lines');
  LINES.forEach((t, i) => {
    const row = el('div', 'v15-act-line' + (i === 4 ? ' is-hit' : ''));
    row.appendChild(el('span', 'v15-act-no', i === 0 ? '' : String(i * 4 + 37).padStart(2, '0')));
    if (variant === 'export' && i === 4) {
      // 修订要落在这一行里，不能浮在正文上：删除线 + 插入下划线 + 句尾
      const tx = el('span', 'v15-act-tx');
      tx.appendChild(document.createTextNode('在高流动行业组中，弱关系的系数'));
      tx.appendChild(el('span', 'v15-act-del', '显著相关'));
      tx.appendChild(el('span', 'v15-act-ins', '呈弱相关'));
      tx.appendChild(document.createTextNode('。'));
      row.appendChild(tx);
    } else {
      row.appendChild(el('span', 'v15-act-tx', t));
    }
    lines.appendChild(row);
  });
  p.appendChild(lines);
  return p;
}

function anns() {
  const box = el('div', 'v15-act-anns');
  ANNS.forEach((a) => {
    const n = el('div', 'v15-act-ann');
    n.appendChild(el('div', 'v15-act-ann-head', '第 ' + (a.no === '01' ? '41' : '45') + ' 行 · ' + a.head));
    n.appendChild(el('div', 'v15-act-ann-body', a.body));
    box.appendChild(n);
  });
  return box;
}

function marks() {
  const box = el('div', 'v15-act-marks');
  box.appendChild(el('div', 'v15-act-proof', '校样 03/12'));
  box.appendChild(el('div', 'v15-act-seal', '校'));
  return box;
}

function act(kicker, title, note, body) {
  const sec = el('section', 'v15-act');
  const stage = el('div', 'v15-act-stage');
  const left = el('div', 'v15-act-left');
  left.appendChild(el('div', 'v15-act-kicker', kicker));
  left.appendChild(el('div', 'v15-act-title', title));
  left.appendChild(el('div', 'v15-act-note', note));
  stage.appendChild(left);

  const right = el('div', 'v15-act-right');
  right.appendChild(body);
  stage.appendChild(right);

  sec.appendChild(stage);
  return sec;
}

export function buildActs() {
  const wrap = el('div', 'v15-acts');

  wrap.appendChild(act('01 / 原稿', '先读一遍', '18,412 字 · 24 段', paper('plain')));

  const a2 = act('02 / 批注', '每条指到行', '41 条 · 按行号定位', paper('marked'));
  a2.querySelector('.v15-act-paper').appendChild(anns());
  wrap.appendChild(a2);

  const a3 = act('03 / 导出', '原样带走', 'Word 修订 · PDF 校样', paper('export'));
  a3.querySelector('.v15-act-paper').appendChild(marks());
  wrap.appendChild(a3);

  [...wrap.children].forEach((sec, i) => sec.classList.add('is-' + (i + 1)));
  return wrap;
}

/** 滚动进度 → --p（0 进入视口，1 离开），只写变量 */
export function bindActs(wrap) {
  const acts = [...wrap.querySelectorAll('.v15-act')];
  if (!acts.length) return () => {};

  let raf = 0;
  const update = () => {
    raf = 0;
    if (!wrap.isConnected) return;
    const vh = window.innerHeight;
    for (const a of acts) {
      const r = a.getBoundingClientRect();
      // 该段在视口内的行进距离：从「段顶进入视口底」到「段底离开视口顶」
      const span = r.height + vh;
      const p = Math.min(1, Math.max(0, (vh - r.top) / span));
      a.style.setProperty('--p', p.toFixed(3));
    }
  };
  const kick = () => { if (!raf) raf = requestAnimationFrame(update); };

  window.addEventListener('scroll', kick, { passive: true });
  window.addEventListener('resize', kick, { passive: true });
  kick();

  return () => {
    window.removeEventListener('scroll', kick);
    window.removeEventListener('resize', kick);
    if (raf) cancelAnimationFrame(raf);
  };
}
