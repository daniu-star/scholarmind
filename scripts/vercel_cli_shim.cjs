const os = require('os');
const safe = () => 'scholarmind-cli';
try { Object.defineProperty(os, 'hostname', { value: safe, configurable: true, writable: true }); } catch { os.hostname = safe; }

// The local transparent proxy intermittently blackholes api.vercel.com (TCP timeout)
// while vercel.com/api stays reachable. Rewrite the origin in every fetch() call so
// the CLI keeps deploying without touching its bundled constants.
const FROM = 'https://api.vercel.com';
const TO = 'https://vercel.com/api';
const rewrite = (value) =>
  typeof value === 'string' && value.startsWith(FROM) ? TO + value.slice(FROM.length) : value;

const realFetch = globalThis.fetch;
if (typeof realFetch === 'function' && !globalThis.__dshFetchPatched) {
  globalThis.__dshFetchPatched = true;
  globalThis.fetch = function patched(input, init) {
    if (typeof input === 'string') {
      input = rewrite(input);
    } else if (input && typeof input === 'object' && typeof input.url === 'string' && input.url.startsWith(FROM)) {
      input = new Request(rewrite(input.url), input);
    } else if (input instanceof URL) {
      input = new URL(rewrite(input.toString()));
    }
    return realFetch.call(this, input, init);
  };
}
