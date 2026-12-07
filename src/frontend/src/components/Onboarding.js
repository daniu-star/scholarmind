/**
 * 新手引导（1 屏，2026-12-05 由多步压缩为 1 屏：步骤本身不产生理解，只会拉长到达输入框的路径）
 * 首次访问时自动弹出，完成后写入 localStorage `sm_onboarding_done`
 * 通过 initOnboarding() 在 App.js 中调用
 */
import {
  iconGraduationCap, iconBookOpen, iconMicroscope, iconDoc, iconChart, iconLightning,
  iconGear, iconFlask, iconClipboardCheck, iconBuilding, iconLibrary, iconSparkles,
  iconSearch, iconBook, iconNewspaper, iconChat, iconCode, iconPenTool, iconSun,
} from '../utils/icons.js';

const STORAGE_KEY = 'sm_onboarding_done';

const STEPS = [
  {
    icon: iconSparkles(32),
    title: '开始之前，三件事',
    text: '一、选学科和研究类型，进入对应的 Agent 对话；二、把文档传到研究工作区，先看诊断再决定改哪里；三、每条结论都带来源，导出前可以逐条核对。',
    features: [
      { icon: iconSparkles(24), name: 'Agent 对话', desc: '研究员 / 审查员 / 架构师 / 综述员 / 润色员' },
      { icon: iconLibrary(24), name: '研究工作区', desc: '上传 → 来源 → 诊断 → 采纳修改 → 导出' },
      { icon: iconBook(24), name: '写作工作台', desc: '实时检测、期刊格式、Word 导出' },
    ],
  },
];

let currentStep = 0;
let overlayEl = null;

function renderStep(stepIdx) {
  if (!overlayEl) return;
  const step = STEPS[stepIdx];
  const total = STEPS.length;

  const progressFill = overlayEl.querySelector('.onboarding-progress-fill');
  const progressLabel = overlayEl.querySelector('.onboarding-progress-label');
  const titleEl = overlayEl.querySelector('.onboarding-title');
  const bodyEl = overlayEl.querySelector('.onboarding-body');
  const prevBtn = overlayEl.querySelector('.onboarding-btn-prev');
  const nextBtn = overlayEl.querySelector('.onboarding-btn-next');

  progressFill.style.width = ((stepIdx + 1) / total * 100) + '%';
  progressLabel.textContent = `步骤 ${stepIdx + 1} / ${total}`;
  titleEl.textContent = step.title;

  let bodyHTML = `
    <div class="onboarding-step-icon">${step.icon}</div>
    <p class="onboarding-step-text">${step.text}</p>
  `;
  if (step.features && step.features.length) {
    bodyHTML += '<div class="onboarding-feature-grid">';
    step.features.forEach(f => {
      bodyHTML += `
        <div class="onboarding-feature-item">
          <div class="onboarding-feature-icon">${f.icon}</div>
          <div class="onboarding-feature-name">${f.name}</div>
          <div class="onboarding-feature-desc">${f.desc}</div>
        </div>
      `;
    });
    bodyHTML += '</div>';
  }
  bodyEl.innerHTML = bodyHTML;

  prevBtn.disabled = stepIdx === 0;
  nextBtn.textContent = stepIdx === total - 1 ? '完成' : '下一步';
}

function closeOnboarding() {
  if (overlayEl) {
    overlayEl.remove();
    overlayEl = null;
  }
  currentStep = 0;
}

export function dismissOnboardingForAuth() {
  if (!overlayEl) return;
  overlayEl.remove();
  overlayEl = null;
  currentStep = 0;
}

function finishOnboarding() {
  try {
    localStorage.setItem(STORAGE_KEY, '1');
  } catch (e) {
    // localStorage 不可用时静默失败
  }
  closeOnboarding();
}

export function initOnboarding() {
  // 登录/注册页不弹引导：遮罩会挡住「发送验证码」等按钮（生产审计 P2-3）。
  if (typeof location !== 'undefined' && /(^|#)(auth|login|register)(\b|$)/.test(location.hash)) return;
  // 已完成引导则不弹出
  try {
    if (localStorage.getItem(STORAGE_KEY) === '1') return;
  } catch (e) {
    return;
  }

  // 已存在则不重复创建
  if (document.getElementById('onboardingOverlay')) return;

  currentStep = 0;
  overlayEl = document.createElement('div');
  overlayEl.id = 'onboardingOverlay';
  overlayEl.className = 'onboarding-overlay';

  overlayEl.innerHTML = `
    <div class="onboarding-modal" role="dialog" aria-modal="true" aria-labelledby="onboardingTitle">
      <div class="onboarding-header">
        <div class="onboarding-progress-wrap"${STEPS.length > 1 ? '' : ' hidden'}>
          <span class="onboarding-progress-label">步骤 1 / ${STEPS.length}</span>
          <div class="onboarding-progress-bar">
            <div class="onboarding-progress-fill" style="width: ${(100 / STEPS.length)}%;"></div>
          </div>
          <button class="onboarding-skip-btn" type="button">跳过引导</button>
        </div>
        <h3 class="onboarding-title" id="onboardingTitle">${STEPS[0].title}</h3>
      </div>
      <div class="onboarding-body"></div>
      <div class="onboarding-footer">
        <button class="onboarding-btn onboarding-btn-prev" type="button" disabled${STEPS.length > 1 ? '' : ' hidden'}>上一步</button>
        <button class="onboarding-btn onboarding-btn-primary onboarding-btn-next" type="button">${STEPS.length > 1 ? '下一步' : '开始使用'}</button>
      </div>
    </div>
  `;

  document.body.appendChild(overlayEl);

  // 绑定事件
  const skipBtn = overlayEl.querySelector('.onboarding-skip-btn');
  if (skipBtn) skipBtn.addEventListener('click', finishOnboarding);
  overlayEl.querySelector('.onboarding-btn-prev').addEventListener('click', () => {
    if (currentStep > 0) {
      currentStep--;
      renderStep(currentStep);
    }
  });
  overlayEl.querySelector('.onboarding-btn-next').addEventListener('click', () => {
    if (currentStep < STEPS.length - 1) {
      currentStep++;
      renderStep(currentStep);
    } else {
      finishOnboarding();
    }
  });

  // ESC 关闭
  overlayEl.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') finishOnboarding();
  });

  // 渲染首步
  renderStep(0);

  // 点击遮罩不关闭（避免误触），仅通过按钮关闭
}

/**
 * 重置引导状态（供设置页调用）
 */
export function resetOnboarding() {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch (e) {
    // 静默失败
  }
  initOnboarding();
}
