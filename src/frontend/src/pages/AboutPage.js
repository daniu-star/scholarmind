import { createElement } from '../utils/dom.js';
import { navigateTo } from '../app/router.js';
import { loadPlanPrices } from '../config/catalog.js';

export function AboutPage() {
  const page = createElement('div', { className: 'page active about-page' });

  // ── Hero ──
  const hero = createElement('section', { className: 'about-hero' },
    createElement('div', { className: 'about-hero-aura' }),
    createElement('button', {
      className: 'about-back-btn',
      'aria-label': '返回首页',
      title: '返回首页',
      innerHTML: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><line x1="19" y1="12" x2="5" y2="12"/><polyline points="12 19 5 12 12 5"/></svg>',
    }),
    createElement('div', { className: 'about-hero-content' },
      createElement('h1', { className: 'about-hero-title' }, 'ScholarMind 智能学术研究平台'),
      createElement('p', { className: 'about-hero-subtitle' },
        '让学术研究，回归思考本身。融合 RAG 知识检索、多 Agent 协作与学科化研究流程，从选题到成文的全程智能伙伴。'),
      createElement('div', { className: 'about-hero-cta' },
        createElement('button', { className: 'about-hero-btn-primary' }, '立即体验'),
        createElement('button', { className: 'about-hero-btn-secondary' }, '了解产品功能'),
      ),
    ),
  );
  hero.querySelector('.about-back-btn').addEventListener('click', () => navigateTo('landing'));
  hero.querySelector('.about-hero-btn-primary').addEventListener('click', () => navigateTo('homepage'));
  hero.querySelector('.about-hero-btn-secondary').addEventListener('click', () => navigateTo('landing'));
  page.appendChild(hero);

  // ── Core Capabilities ──
  const caps = createElement('section', { className: 'about-section' },
    createElement('h2', { className: 'about-section-title' }, '核心能力'),
    createElement('p', { className: 'about-section-subtitle' }, '四大引擎驱动学术研究的全流程智能化'),
    createElement('div', { className: 'about-cards-grid' },
      ...[
        { title: '多 Agent 协作', desc: '五大 Agent 各司其职，从选题、检索、写作到审稿，智能分工、协同推进。' },
        { title: 'RAG 知识增强', desc: '对接学术数据库元数据与向量检索；引用可回溯到已保存的来源记录。' },
        { title: '学科化流程', desc: '五大学科专属研究范式，依据学科特性定制研究路径与写作规范。' },
        { title: '循环审稿', desc: '生成、外审、修改多轮迭代打磨，每一稿都有专家级反馈。' },
      ].map(c =>
        createElement('div', { className: 'about-card' },
          createElement('div', { className: 'about-card-icon' },
            createElement('span', { className: 'about-card-icon-placeholder' }),
          ),
          createElement('h3', { className: 'about-card-title' }, c.title),
          createElement('p', { className: 'about-card-desc' }, c.desc),
        )
      ),
    ),
  );
  page.appendChild(caps);

  // ── Pricing ──
  const pricing = createElement('section', { className: 'about-section' },
    createElement('h2', { className: 'about-section-title' }, '灵活计费'),
    createElement('p', { className: 'about-section-subtitle' }, '按需选择，从个人到企业，总有一档适合你'),
    createElement('div', { className: 'about-pricing-table' },
      ...[
        { name: '免费试用', price: '¥0', features: ['基础对话能力', '有限文献检索', 'Flash 模型', '单学科研究入口'], featured: false },
        { name: '全功能月度', price: '¥39.9/30天', planId: 'monthly_all', features: ['全部 Agent 与快速通道', '不限对话与 Pipeline', 'Flash 模型'], featured: false },
        { name: '全功能 Pro 月度', price: '¥59.9/30天', planId: 'monthly_pro', features: ['全功能月度全部权益', '默认使用 Pro 深度模型'], featured: true },
        { name: '单次 / 进阶包', price: '¥4.99 起', planId: 'paper_once', features: ['单次生成 ¥4.99', '5 次进阶包 ¥19.99，含外审 30 天'], featured: false },
      ].map(p =>
        createElement('div', { className: 'about-pricing-card' + (p.featured ? ' about-pricing-card--featured' : '') },
          p.featured ? createElement('span', { className: 'about-pricing-badge' }, '推荐') : null,
          createElement('h3', { className: 'about-pricing-name' }, p.name),
          createElement('div', {
          className: 'about-pricing-price',
          'data-plan-price': p.planId || '',
        }, p.price),
          createElement('ul', { className: 'about-pricing-features' },
            ...p.features.map(f => createElement('li', {}, f)),
          ),
        )
      ),
    ),
    createElement('p', { className: 'about-pricing-note' },
      '按次或按月计费，以价格页为准。'),
  );
  page.appendChild(pricing);

  // ── Special Features ──
  const features = createElement('section', { className: 'about-section' },
    createElement('h2', { className: 'about-section-title' }, '特殊功能'),
    createElement('p', { className: 'about-section-subtitle' }, '为学术研究深度定制的差异化能力'),
    ...[
      { title: 'Flash / Pro 双模型', desc: 'Flash 模型快速应答，秒级响应研究提问；Pro 模型深度推理，逐层剖析复杂论证。一快一深，按需切换。' },
      { title: '学科化定制', desc: '五大学科专属研究范式，依据学科特性定制研究路径、方法选择与写作规范，让方法与内容深度契合。' },
      { title: '论文排版', desc: '内置期刊通用格式模板，自动整理参考文献与图表，导出 Word 供投稿前核对。' },
    ].map(f =>
      createElement('div', { className: 'about-feature-block' },
        createElement('div', { className: 'about-feature-content' },
          createElement('h3', {}, f.title),
          createElement('p', {}, f.desc),
        ),
      )
    ),
  );
  page.appendChild(features);

  // ── Data & privacy ──
  // P0-11：原文宣称「本地优先 / 数据不出机器」，与真实数据流不符。
  // 这里只写可核对的事实，不写承诺。
  const privacy = createElement('section', { className: 'about-section', id: 'about-privacy' },
    createElement('h2', { className: 'about-section-title' }, '数据与隐私'),
    createElement('p', { className: 'about-section-subtitle' }, '你的文稿存在哪里、发给谁、能不能删掉'),
    createElement('div', { className: 'about-privacy-list' },
      ...[
        { k: '存储位置', v: '项目、文档与诊断记录保存在服务端数据库，按账号隔离；同一账号换设备可继续。' },
        { k: '模型调用', v: '生成与诊断时，相关正文片段会发送给模型服务商用于本次推理；不用于训练，也不转发给第三方。' },
        { k: '引用核对', v: '只有你自己填写的 DOI 会去 Crossref 查询元数据；自由文本引用不会被猜测匹配。' },
        { k: '删除', v: '删除文档后，其正文立即从检索范围移除；已生成的导出文件不受影响。' },
        { k: '本地部署', v: '企业版支持私有化部署，数据不出内网；个人版为云端服务，不自带离线模式。' },
      ].map(item =>
        createElement('div', { className: 'about-privacy-row' },
          createElement('div', { className: 'about-privacy-key' }, item.k),
          createElement('div', { className: 'about-privacy-value' }, item.v),
        )
      ),
    ),
  );
  page.appendChild(privacy);

  // ── Footer ──
  const footer = createElement('footer', { className: 'landing-footer' },
    createElement('div', { className: 'landing-footer-content' },
      createElement('div', { className: 'landing-footer-legal' },
        createElement('span', {}, '© 2026 ScholarMind. 保留所有权利。'),
      ),
    ),
  );
  page.appendChild(footer);

  // 金额以后端目录为准；免费档没有对应商品，保持「¥0」不参与刷新。
  loadPlanPrices().then((prices) => {
    page.querySelectorAll('[data-plan-price]').forEach((el) => {
      const id = el.getAttribute('data-plan-price');
      const entry = prices[id];
      if (entry && entry.price) el.textContent = entry.price;
    });
  });

  return page;
}
