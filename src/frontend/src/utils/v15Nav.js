/**
 * V15 十屏的右上角导航（价格 / 关于 / 账户或登录）
 *
 * 为什么加在一个逐像素复刻的版面上：
 * 设计稿的十屏里没有导航，结果是整条链路进得去却出不来 ——
 * 用户从首屏上传、走完诊断、导出，却没有任何入口去看价格、账户、关于。
 * 位置选在 y≈48 的右上角，那一片在十屏里都是空的（正文从 y250 开始），
 * 所以只占背景，不压内容。样式与页脚 folio 同族：Inter 12px、宽字距、55% 米色。
 *
 * 这是对 Ardot 稿的一处**有意偏离**，README 里单列一节。
 */
import { createElement } from './dom.js';

const LINKS = [
  { label: '咨询', page: 'consult-external' },
  { label: '价格', page: 'pricing' },
  { label: '关于', page: 'about' },
];

function hasToken() {
  try {
    return Boolean(localStorage.getItem('sm_token'));
  } catch {
    return false;
  }
}

export function mountTopNav(host) {
  if (!host) return null;
  const logged = hasToken();
  const nav = createElement('nav', { className: 'v15-topnav' });

  LINKS.forEach(({ label, page }) => {
    nav.appendChild(createElement('a', {
      className: 'v15-topnav-link',
      href: `#${page}`,
    }, label));
  });

  const account = createElement('a', {
    className: 'v15-topnav-link is-account',
    href: logged ? '#settings' : '#auth',
  }, logged ? '账户' : '登录');

  if (!logged) {
    // 登录后回到校样室，而不是被丢回旧首页
    account.addEventListener('click', () => {
      try {
        sessionStorage.setItem('sm_after_login', '#workspace');
      } catch { /* 隐私模式 */ }
    });
  }

  nav.appendChild(account);
  host.appendChild(nav);
  return nav;
}

export default mountTopNav;
