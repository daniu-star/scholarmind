import { createElement } from '../utils/dom.js';
import { state, watch } from '../app/store.js';
import { navigateTo } from '../app/router.js';
import {
  iconGraduationCap, iconBook, iconMicroscope,
  iconPen, iconSparkles, iconGear, iconGlobe, iconBrain
} from '../utils/icons.js';

const THEME_CHIPS = [
  { id: 'paper', label: '纸本', gradient: 'linear-gradient(135deg,#DCCB98,#FDF9EE)' },
  { id: 'ink', label: '墨纸', gradient: 'linear-gradient(135deg,#1D1811,#0E0C09)' },
];

function switchLandingTheme(themeId) {
  state.settings = { ...state.settings, theme: themeId };
}

export function LandingPage() {
  const page = createElement('div', { className: 'page active landing-page' });

  // ── Global Nav ──
  const nav = createElement('nav', { className: 'global-top-nav', id: 'globalTopNav' },
    createElement('div', { className: 'global-nav-brand' },
      createElement('div', { className: 'global-nav-logo-icon' }, 'S'),
      createElement('span', { className: 'global-nav-brand-text' }, 'ScholarMind'),
    ),
    createElement('button', { className: 'global-nav-cta' }, '进入工作区',
      // Inline arrow SVG
      createElement('span', { innerHTML: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>' }),
    ),
  );
  // P2-20：首屏给一个可点的主题开关。之前 THEME_CHIPS 定义了却从没渲染，
  // 访客第一屏看不到「纸本 / 墨纸」这两套基底。
  const themeToggle = createElement('button', {
    className: 'global-nav-theme',
    type: 'button',
    title: '切换纸本 / 墨纸',
    'aria-label': '切换主题',
  }, '纸本');
  const current = () => (document.documentElement.getAttribute('data-theme') === 'ink' ? '墨纸' : '纸本');
  themeToggle.textContent = current();
  themeToggle.addEventListener('click', () => {
    const nextId = current() === '纸本' ? 'ink' : 'paper';
    switchLandingTheme(nextId);
    document.documentElement.setAttribute('data-theme', nextId);
    themeToggle.textContent = nextId === 'ink' ? '墨纸' : '纸本';
  });
  nav.appendChild(themeToggle);
  nav.querySelector('.global-nav-brand').addEventListener('click', () => navigateTo('landing'));
  // B3-1：按钮写「进入工作区」就必须进工作区，不能落到学科选择页。
  nav.querySelector('.global-nav-cta').addEventListener('click', () => navigateTo('research'));
  page.appendChild(nav);

  // ── Hero ──
  const hero = createElement('section', { className: 'landing-hero' },
    createElement('div', { className: 'landing-hero-aura' }),
    createElement('div', { className: 'landing-hero-content' },
      // B3-1：只在这里保留主张，其余位置改述机制（文案席要求全站该承诺只剩 1 处）。
      createElement('h1', { className: 'landing-hero-title' }, '从选题到成稿，引用有据可查'),
      createElement('p', { className: 'landing-hero-subtitle' },
        '上传文献，检索证据，核对来源，导出 Word。DOI 引用去 Crossref 取元数据并标出来源；自由文本不做猜测匹配。'),
      // v4.5：左栏底部承接。三条都是产品已有环节，不写数字、不写承诺。
      createElement('ul', { className: 'landing-hero-facts' },
        createElement('li', {}, '文献上传后自动切块建索引'),
        createElement('li', {}, '结论句自动挂出处编号'),
        createElement('li', {}, '导出 Word 按目标刊模板'),
      ),
      createElement('div', { className: 'landing-hero-cta' },
        createElement('button', { className: 'landing-btn-primary' }, '开始使用'),
        createElement('button', { className: 'landing-btn-secondary' }, '了解更多'),
      ),
      // P2-20 · 主题切换：独立一行 + 小标题「主题」，并补 aria 分组语义，
      // 避免两个色点被误读成「学科选择」。
      createElement('div', {
        className: 'landing-theme-switcher',
        role: 'group',
        'aria-label': '界面主题',
      },
        createElement('span', { className: 'landing-theme-switcher-label', id: 'landingThemeLabel' }, '主题'),
        ...THEME_CHIPS.map(chip =>
          createElement('button', {
            className: 'landing-theme-chip',
            id: 'themeChip' + chip.id.charAt(0).toUpperCase() + chip.id.slice(1).replace('-', ''),
            type: 'button',
            title: chip.label,
            'aria-label': `切换到${chip.label}主题`,
            'aria-describedby': 'landingThemeLabel',
            'aria-pressed': 'false',
          },
            createElement('span', { className: 'landing-theme-chip-color', style: 'background:' + chip.gradient }),
          )
        ),
      ),
    ),
    // v4.2：首屏右侧的锚点。左半屏是主张，右半屏必须给出「主张如何被兑现」
    // 的实物，否则 1440 宽下右半屏整块空置，重心单边倾斜。
    // 这里展示的是一条结论的来路，四段都是产品真实环节，不编造数据。
    createElement('aside', { className: 'landing-hero-proof', 'aria-label': '一条结论的来路' },
      createElement('div', { className: 'proof-head' },
        createElement('span', { className: 'proof-kicker' }, '一条结论的来路'),
        createElement('span', { className: 'proof-badge' }, '可核对'),
      ),
      createElement('ol', { className: 'proof-steps' },
        createElement('li', { className: 'proof-step' },
          createElement('span', { className: 'proof-no' }, '01'),
          createElement('div', { className: 'proof-body' },
            createElement('span', { className: 'proof-meta' }, '写作'),
            createElement('p', { className: 'proof-claim' }, '结论句写在正文里，后面挂出处编号。'),
          ),
        ),
        createElement('li', { className: 'proof-step' },
          createElement('span', { className: 'proof-no' }, '02'),
          createElement('div', { className: 'proof-body' },
            createElement('span', { className: 'proof-meta' }, '核对'),
            createElement('p', { className: 'proof-claim' }, 'DOI 去 Crossref 取元数据，作者、年份、刊名以注册信息为准。'),
          ),
        ),
        createElement('li', { className: 'proof-step' },
          createElement('span', { className: 'proof-no' }, '03'),
          createElement('div', { className: 'proof-body' },
            createElement('span', { className: 'proof-meta' }, '标注'),
            createElement('p', { className: 'proof-claim' }, '没有 DOI 的自由文本不做猜测匹配，标为待补来源。'),
          ),
        ),
        createElement('li', { className: 'proof-step' },
          createElement('span', { className: 'proof-no' }, '04'),
          createElement('div', { className: 'proof-body' },
            createElement('span', { className: 'proof-meta' }, '导出'),
            createElement('p', { className: 'proof-claim' }, '导出 Word 时生成标准引文条目，编号与正文对应，格式按目标刊模板。'),
          ),
        ),
      ),
      createElement('p', { className: 'proof-foot' }, '四步走完，这条结论可以被别人检查。'),
    ),
    createElement('div', { className: 'landing-hero-scroll-hint' },
      // Down chevron
      createElement('span', { innerHTML: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><polyline points="6 9 12 15 18 9"/></svg>' }),
    ),
  );
  // Wire up CTA buttons
  const [btnStart, btnLearn] = hero.querySelectorAll('.landing-hero-cta button');
  btnStart.addEventListener('click', () => navigateTo('homepage'));
  btnLearn.addEventListener('click', () => navigateTo('about'));
  // Wire up theme chips（P2-20：aria-pressed 反映当前主题，键盘/读屏都能判断选中态）
  const themeChips = hero.querySelectorAll('.landing-theme-chip');
  const syncChipPressed = () => {
    const active = state?.settings?.theme;
    themeChips.forEach((chip, i) => {
      chip.setAttribute('aria-pressed', THEME_CHIPS[i].id === active ? 'true' : 'false');
    });
  };
  themeChips.forEach((chip, i) => {
    chip.addEventListener('click', () => {
      switchLandingTheme(THEME_CHIPS[i].id);
      syncChipPressed();
    });
  });
  syncChipPressed();
  page.appendChild(hero);

  // ── Feature Blocks ──
  const features = createElement('section', { className: 'landing-features', id: 'landing-features' },
    // Block 1: RAG
    createElement('div', { className: 'landing-feature-block reveal' },
      createElement('div', { className: 'landing-feature-text' },
        createElement('div', { className: 'landing-feature-tag' }, '知识增强'),
        createElement('h2', { className: 'landing-feature-title' }, 'RAG 知识检索，每条结论都标出来源'),
        createElement('p', { className: 'landing-feature-desc' },
          '接入 CNKI、WoS、Scopus、PubMed 等学术数据库的元数据，按主题检索相关文献，结果附来源。'),
      ),
      createElement('div', { className: 'landing-feature-visual' },
        createElement('div', { className: 'mockup-rag' },
          createElement('div', { className: 'mockup-rag-card', innerHTML: iconBook(18) + '<span style="margin-left:8px">CNKI 网页检索</span>' }),
          createElement('div', { className: 'mockup-rag-card', innerHTML: iconBrain(18) + '<span style="margin-left:8px">WoS 已连接</span>' }),
          createElement('div', { className: 'mockup-rag-card', innerHTML: iconMicroscope(18) + '<span style="margin-left:8px">Scopus 已连接</span>' }),
          createElement('div', { className: 'mockup-rag-card', innerHTML: iconSparkles(18) + '<span style="margin-left:8px">PubMed 已连接</span>' }),
        ),
      ),
    ),
    // Block 2: Multi-Agent
    createElement('div', { className: 'landing-feature-block reveal reverse' },
      createElement('div', { className: 'landing-feature-text' },
        createElement('div', { className: 'landing-feature-tag' }, '智能协作'),
        createElement('h2', { className: 'landing-feature-title' }, '多 Agent 协作，专业分工各司其职'),
        createElement('p', { className: 'landing-feature-desc' },
          '选题、文献综述、研究设计、论文撰写、润色、外审——每个环节由专属 Agent 负责，像一支学术团队为你服务。'),
      ),
      createElement('div', { className: 'landing-feature-visual' },
        createElement('div', { className: 'mockup-agents mockup-agent-flow' },
          ...[
            { icon: iconBrain(20), label: '选题' },
            { icon: iconBook(20), label: '综述' },
            { icon: iconGear(20), label: '设计' },
            { icon: iconPen(20), label: '撰写' },
            { icon: iconSparkles(20), label: '润色' },
            { icon: iconGraduationCap(20), label: '外审' },
          ].map(a => createElement('div', { className: 'mockup-agent-node' },
            createElement('span', { innerHTML: a.icon, style: 'vertical-align:middle;margin-right:4px' }),
            createElement('span', {}, a.label),
          )),
        ),
      ),
    ),
    // Block 3: Review Cycle
    createElement('div', { className: 'landing-feature-block reveal' },
      createElement('div', { className: 'landing-feature-text' },
        createElement('div', { className: 'landing-feature-tag' }, '质量保障'),
        createElement('h2', { className: 'landing-feature-title' }, '多轮审稿，逐条给依据'),
        createElement('p', { className: 'landing-feature-desc' },
          '按 9 个维度给出审稿意见，每条说明理由；修改进 diff，可逐条采纳或拒绝。'),
      ),
      createElement('div', { className: 'landing-feature-visual' },
        createElement('div', { className: 'mockup-verdicts' },
          createElement('div', { className: 'mockup-verdict' },
            createElement('span', { className: 'mockup-verdict-tag is-must' }, '必改'),
            createElement('span', { className: 'mockup-verdict-text' }, '样本量与结论不匹配：扩样或收窄结论'),
          ),
          createElement('div', { className: 'mockup-verdict' },
            createElement('span', { className: 'mockup-verdict-tag' }, '可辩护'),
            createElement('span', { className: 'mockup-verdict-text' }, '抽样局限已在方法一节说明，可保留'),
          ),
          createElement('div', { className: 'mockup-verdict' },
            createElement('span', { className: 'mockup-verdict-tag' }, '已采纳'),
            createElement('span', { className: 'mockup-verdict-text' }, '第 3 章补一段反例讨论'),
          ),
        ),
      ),
    ),
  );
  page.appendChild(features);

  // ── Core Capability Cards ──
  const cards = createElement('section', { className: 'landing-cards' },
    createElement('h2', { className: 'landing-section-title reveal' }, '核心能力'),
    createElement('div', { className: 'landing-cards-grid' },
      ...[
        { icon: iconBrain, title: '智能选题', desc: '从现象到角度，一步步引导你把问题问对' },
        { icon: iconBook, title: '文献综述', desc: '自动检索、筛选、整合相关文献' },
        { icon: iconMicroscope, title: '研究设计', desc: '量化、质性、混合方法全覆盖' },
        { icon: iconPen, title: '论文撰写', desc: '按章节续写与改写，改动保留 diff' },
        { icon: iconGraduationCap, title: '外审专家', desc: '9 维度专业评审意见' },
        { icon: iconSparkles, title: '循环润色', desc: '语言、逻辑、格式全方位优化' },
      ].map((c, i) =>
        createElement('div', { className: 'landing-card reveal', style: 'animation-delay:' + (i * 80) + 'ms' },
          createElement('div', { className: 'landing-card-icon' },
            createElement('span', { innerHTML: c.icon(32) }),
          ),
          createElement('h3', {}, c.title),
          createElement('p', {}, c.desc),
        )
      ),
    ),
  );
  page.appendChild(cards);

  // ── Discipline Teaser ──
  const disciplines = createElement('section', { className: 'landing-disciplines reveal' },
    createElement('h2', { className: 'landing-section-title' }, '选择你的学科，开启研究之旅'),
    createElement('div', { className: 'landing-disciplines-grid' },
      ...[
        { id: 'engineering', icon: iconGear, name: '工科', desc: '实验 · 仿真 · 设计' },
        { id: 'science', icon: iconMicroscope, name: '理科', desc: '理论 · 实验 · 计算' },
        { id: 'humanities', icon: iconBook, name: '人文社科', desc: '调查 · 质化 · 量化' },
        { id: 'interdisciplinary', icon: iconGlobe, name: '交叉学科', desc: '跨领域 · 融合研究' },
      ].map(d =>
        createElement('div', { className: 'landing-discipline' },
          createElement('div', { className: 'landing-discipline-icon' },
            createElement('span', { innerHTML: d.icon(36) }),
          ),
          createElement('div', { className: 'landing-discipline-name' }, d.name),
          createElement('div', { className: 'landing-discipline-desc' }, d.desc),
        )
      ),
    ),
  );
  // Wire up discipline clicks
  disciplines.querySelectorAll('.landing-discipline').forEach((el, i) => {
    const ids = ['engineering', 'science', 'humanities', 'interdisciplinary'];
    el.addEventListener('click', () => navigateTo(ids[i]));
  });
  page.appendChild(disciplines);

  // 页脚链接：全部指向真实页面，不再用 href="#" 占位（死链）。
  function footerItem(label, pageId, opts = {}) {
    const btn = createElement('button', { className: 'landing-footer-link', type: 'button' }, label);
    btn.addEventListener('click', () => {
      navigateTo(pageId);
      if (opts.hash) {
        // 等目标页渲染完成再滚动到锚点，避免在旧 DOM 上找节点
        setTimeout(() => {
          const target = document.getElementById(opts.hash);
          if (target) {
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            target.setAttribute('tabindex', '-1');
            target.focus({ preventScroll: true });
          }
        }, 120);
      }
    });
    return createElement('li', {}, btn);
  }

  // ── Footer ──
  const footer = createElement('footer', { className: 'landing-footer' },
    createElement('div', { className: 'landing-footer-content' },
      createElement('div', { className: 'landing-footer-grid' },
        createElement('div', { className: 'landing-footer-col landing-footer-brand-col' },
          createElement('div', { className: 'landing-footer-brand' },
            createElement('div', { className: 'global-nav-logo-icon', style: 'width:28px;height:28px;font-size:0.8rem' }, 'S'),
            'ScholarMind',
          ),
          createElement('p', { className: 'landing-footer-tagline' },
            '选题、取证、写作、外审，四个工作台连成一条流程。'),
        ),
        createElement('div', { className: 'landing-footer-col' },
          createElement('h4', {}, '产品'),
          createElement('ul', {},
            footerItem('Agent 对话', 'homepage'),
            footerItem('写作工作台', 'writing'),
            footerItem('计算社会科学', 'computational'),
            footerItem('研究工作区', 'research'),
          ),
        ),
        createElement('div', { className: 'landing-footer-col' },
          createElement('h4', {}, '开始使用'),
          createElement('ul', {},
            footerItem('快速开始', 'homepage'),
            footerItem('准备度评估', 'readiness'),
            footerItem('价格', 'pricing'),
            footerItem('设置', 'settings'),
          ),
        ),
        createElement('div', { className: 'landing-footer-col' },
          createElement('h4', {}, '关于'),
          createElement('ul', {},
            footerItem('平台介绍', 'about'),
            footerItem('数据与隐私', 'about', { hash: 'about-privacy' }),
          ),
        ),
      ),
      createElement('div', { className: 'landing-footer-legal' },
        createElement('span', {}, '© 2026 ScholarMind. 保留所有权利。'),
      ),
    ),
  );
  page.appendChild(footer);

  // 滚动入场接线：.reveal 在 pages.css:99 是 opacity:0，此前没有任何 JS 触发 .visible
  const revealNodes = Array.from(page.querySelectorAll('.reveal'));
  if (revealNodes.length) {
    let fallback = null;
    if (typeof IntersectionObserver !== 'function') {
      revealNodes.forEach(el => el.classList.add('visible'));
    } else {
      const io = new IntersectionObserver((entries) => {
        entries.forEach(en => {
          if (en.isIntersecting) {
            en.target.classList.add('visible');
            io.unobserve(en.target);
          }
        });
      }, { rootMargin: '0px 0px -10% 0px', threshold: 0.05 });
      revealNodes.forEach(el => io.observe(el));
      // 兜底：2.5s 后仍未进入视口的强制显示，避免整段空白
      fallback = setTimeout(() => {
        revealNodes.forEach(el => el.classList.add('visible'));
        io.disconnect();
      }, 2500);
      page._cleanup = () => { if (fallback) clearTimeout(fallback); io.disconnect(); };
    }
  }

  return page;
}
