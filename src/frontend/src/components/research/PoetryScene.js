// 诗配画 · 阶段题跋（架构 V2）
//
// 每个研究阶段配一句古诗 + 一幅内联 SVG 水墨小景：
// * 诗：给长时间写作的人一个呼吸点，也让阶段切换有“翻页”的仪式感；
// * 画：纯 SVG 路径，不请求任何图片资源，不占服务端内存（图片渲染已下线）。
//
// 诗句均为公有领域古文，落款注明出处，避免“伪古风”拼贴。
import { createElement } from '../../utils/dom.js';

/** 与研究流程一一对应（顺序即 stepper 顺序；来源步复用上一句）。 */
export const STAGE_POEMS = [
  {
    key: 'project',
    stage: '项目',
    lines: ['问渠那得清如许', '为有源头活水来'],
    source: '朱熹《观书有感》',
    scene: 'spring',
  },
  {
    key: 'upload',
    stage: '上传',
    lines: ['旧书不厌百回读', '熟读深思子自知'],
    source: '苏轼《送安惇秀才失解西归》',
    scene: 'scroll',
  },
  {
    key: 'scope',
    stage: '确认范围',
    lines: ['不畏浮云遮望眼', '只缘身在最高层'],
    source: '王安石《登飞来峰》',
    scene: 'tower',
  },
  {
    key: 'diagnose',
    stage: '全文诊断',
    lines: ['欲穷千里目', '更上一层楼'],
    source: '王之涣《登鹳雀楼》',
    scene: 'stairs',
  },
  {
    key: 'findings',
    stage: '问题与依据',
    lines: ['奇文共欣赏', '疑义相与析'],
    source: '陶渊明《移居》',
    scene: 'lamps',
  },
  {
    key: 'target',
    stage: '选择目标',
    lines: ['会当凌绝顶', '一览众山小'],
    source: '杜甫《望岳》',
    scene: 'peaks',
  },
  {
    key: 'revision',
    stage: '采纳修改',
    lines: ['如切如磋', '如琢如磨'],
    source: '《诗经·卫风·淇奥》',
    scene: 'jade',
  },
  {
    key: 'export',
    stage: '导出',
    lines: ['删繁就简三秋树', '领异标新二月花'],
    source: '郑板桥',
    scene: 'branch',
  },
];

const SCENES = {
  spring: `
    <path d="M6 78 C 22 60, 34 66, 46 52 C 56 41, 66 48, 78 36" />
    <path d="M6 88 C 24 76, 40 82, 58 66 C 70 56, 82 62, 96 50" opacity=".55" />
    <path d="M84 22 v 18" /><circle cx="84" cy="18" r="2.4" fill="currentColor" stroke="none" />
    <path d="M28 92 q 8 -6 16 0" opacity=".6" />`,
  scroll: `
    <rect x="24" y="30" width="60" height="40" rx="2" />
    <path d="M30 40 h 48 M30 48 h 40 M30 56 h 44 M30 64 h 30" opacity=".6" />
    <path d="M24 30 h -6 v 40 h 6 M84 30 h 6 v 40 h -6" />`,
  tower: `
    <path d="M60 18 v 64" /><path d="M48 34 h 24 M45 48 h 30 M42 62 h 36 M39 76 h 42" />
    <path d="M18 44 q 10 -8 22 0 M92 40 q 8 -7 20 0" opacity=".5" />
    <path d="M14 84 h 84" opacity=".5" />`,
  stairs: `
    <path d="M18 82 h 18 v -12 h 18 v -12 h 18 v -12 h 18" />
    <path d="M12 82 h 84" opacity=".5" />
    <path d="M22 26 q 12 -10 26 -2 M64 22 q 12 -8 24 2" opacity=".45" />`,
  lamps: `
    <path d="M34 40 v 26 M66 40 v 26" /><circle cx="34" cy="36" r="6" /><circle cx="66" cy="36" r="6" />
    <path d="M26 78 h 16 M58 78 h 16" opacity=".6" />
    <path d="M44 58 q 6 -4 12 0" opacity=".7" />`,
  peaks: `
    <path d="M10 84 L 34 40 L 52 66 L 64 30 L 84 74 L 98 56" />
    <path d="M10 92 h 88" opacity=".45" />
    <path d="M58 18 l 6 6 M70 22 l 4 4" opacity=".5" />`,
  jade: `
    <circle cx="58" cy="52" r="24" /><circle cx="58" cy="52" r="6" opacity=".7" />
    <path d="M40 34 q 10 8 18 18 M76 70 q -10 -8 -18 -18" opacity=".55" />
    <path d="M86 30 l 6 6 M92 26 l 4 4" opacity=".5" />`,
  branch: `
    <path d="M20 92 C 40 78, 44 56, 62 44 C 74 36, 82 28, 92 22" />
    <path d="M48 70 q 10 -4 14 8 M64 44 q -8 -10 -16 -6 M78 30 q 8 2 12 10" opacity=".6" />
    <circle cx="92" cy="22" r="3" fill="currentColor" stroke="none" opacity=".8" />`,
};

function sceneSvg(kind) {
  const body = SCENES[kind] || SCENES.spring;
  const wrap = createElement('div', { className: 'poem-scene' });
  wrap.innerHTML = `<svg viewBox="0 0 112 96" role="img" aria-label="水墨小景" fill="none"
      stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round">${body}</svg>`;
  return wrap;
}

/**
 * 诗笺：竖排诗句 + 水墨小景 + 朱砂印。
 * @param {{stageIndex?: number, stageKey?: string, compact?: boolean}} [options]
 */
export function PoetryScene({ stageIndex = 0, stageKey = '', compact = false } = {}) {
  const byKey = STAGE_POEMS.find((item) => item.key === stageKey);
  const poem = byKey || STAGE_POEMS[Math.max(0, Math.min(stageIndex, STAGE_POEMS.length - 1))];

  const root = createElement('div', {
    className: compact ? 'poem-card poem-card--compact' : 'poem-card',
  });

  const verse = createElement('div', { className: 'poem-verse', role: 'img' });
  verse.setAttribute('aria-label', `${poem.lines.join('，')}（${poem.source}）`);
  poem.lines.forEach((line) => {
    verse.appendChild(createElement('span', { className: 'poem-line' }, line));
  });

  const seal = createElement('div', { className: 'poem-seal' });
  seal.appendChild(createElement('span', { className: 'poem-seal-char' }, poem.stage.slice(0, 1)));
  seal.appendChild(createElement('span', { className: 'poem-seal-no' }, String(stageIndex + 1)));

  const meta = createElement('div', { className: 'poem-meta' });
  meta.appendChild(createElement('span', { className: 'poem-stage' }, poem.stage));
  meta.appendChild(createElement('span', { className: 'poem-source' }, poem.source));

  root.appendChild(verse);
  root.appendChild(sceneSvg(poem.scene));
  root.appendChild(seal);
  root.appendChild(meta);
  return root;
}

/** 占位留白：没有诗可配时保持版式高度，不塌陷。 */
export function PoemSkeleton() {
  return createElement('div', { className: 'poem-card poem-card--skeleton' });
}
