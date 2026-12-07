import { state } from '../app/store.js';

// 页面级导航令牌：切页时自增，旧的异步回调据此判断自己是否已过期。
export function captureNavToken(props) {
  if (props && typeof props.navToken === 'number') return props.navToken;
  return state.navToken ?? 0;
}

export function isStale(token) {
  return token !== (state.navToken ?? 0);
}
