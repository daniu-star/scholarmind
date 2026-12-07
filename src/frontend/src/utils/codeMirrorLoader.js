// CodeMirror 5.65.16 按需加载器（本地 vendor，不依赖 CDN）
// 只有 ComputationalPage 需要它：440KB 不再阻塞其余 11 个页面的首屏。
const BASE = '/vendor/codemirror';
const CSS = [
  'lib/codemirror.css',
  'theme/dracula.css',
  'theme/eclipse.css',
  'theme/neo.css',
  'theme/ayu-light.css',
  'theme/material-darker.css',
];
const JS = [
  'lib/codemirror.js',
  'mode/python/python.js',
  'addon/edit/matchbrackets.js',
  'addon/edit/closebrackets.js',
];

let loading = null;

function injectCss(href) {
  return new Promise((resolve) => {
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = href;
    link.onload = resolve;
    link.onerror = resolve;
    document.head.appendChild(link);
  });
}

function injectJs(src) {
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = src;
    s.async = false;
    s.onload = resolve;
    s.onerror = () => reject(new Error('failed to load ' + src));
    document.head.appendChild(s);
  });
}

export function ensureCodeMirror() {
  if (window.CodeMirror) return Promise.resolve(window.CodeMirror);
  if (loading) return loading;
  loading = Promise.all(CSS.map(f => injectCss(BASE + '/' + f)))
    .then(() => JS.reduce(
      (p, f) => p.then(() => (window.CodeMirror && f !== JS[0] ? null : injectJs(BASE + '/' + f))),
      Promise.resolve(),
    ))
    .then(() => {
      if (!window.CodeMirror) throw new Error('CodeMirror unavailable');
      return window.CodeMirror;
    })
    .catch((err) => { loading = null; throw err; });
  return loading;
}
