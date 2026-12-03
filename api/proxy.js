'use strict';

/**
 * /api/* 反代函数。
 *
 * 为什么需要它：vercel.json 的 rewrite 会把原始 Host（www.quannengyanjiu.cn）带给隧道，
 * 而 ngrok 免费域名只接受自己的 Host（否则 421 / “no tunnel”），因此必须由函数
 * 在服务端发起请求，让 Host 等于后端域名。
 *
 * 约束：Vercel 函数请求体上限 4.5 MB、最长 60 s（Hobby），所以前端仍用分片上传，
 * 这里只保证常规 JSON 请求与小响应能稳定通过。
 */

const DEFAULT_BACKEND_ORIGIN =
  process.env.BACKEND_ORIGIN || 'https://kindred-oxidant-green.ngrok-free.dev';

const HOP_BY_HOP = new Set([
  'connection',
  'keep-alive',
  'proxy-authenticate',
  'proxy-authorization',
  'te',
  'trailer',
  'transfer-encoding',
  'upgrade',
  'host',
  'content-length',
]);

function backendOrigin() {
  return (process.env.BACKEND_ORIGIN || DEFAULT_BACKEND_ORIGIN).replace(/\/+$/, '');
}

module.exports = async (req, res) => {
  const incoming = new URL(req.url, 'http://localhost');
  const params = new URLSearchParams(incoming.search);
  const path = params.get('__p') || '';
  params.delete('__p');
  const query = params.toString();
  const target = `${backendOrigin()}/api/${path}${query ? `?${query}` : ''}`;

  const headers = {};
  for (const [key, value] of Object.entries(req.headers)) {
    if (!value || HOP_BY_HOP.has(key.toLowerCase()) || key.toLowerCase() === 'accept-encoding') {
      continue;
    }
    headers[key] = Array.isArray(value) ? value.join(',') : value;
  }
  // ngrok 免费档对非浏览器 UA 会返回插页，带上跳过头可拿到真实 JSON。
  headers['ngrok-skip-browser-warning'] = 'true';

  let body;
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    const chunks = [];
    for await (const chunk of req) {
      chunks.push(chunk);
    }
    body = Buffer.concat(chunks);
  }

  try {
    const upstream = await fetch(target, {
      method: req.method,
      headers,
      body: body && body.length ? body : undefined,
      redirect: 'manual',
    });
    res.statusCode = upstream.status;
    for (const [key, value] of upstream.headers) {
      if (HOP_BY_HOP.has(key.toLowerCase()) || key.toLowerCase() === 'content-encoding') {
        continue;
      }
      res.setHeader(key, value);
    }
    res.setHeader('Cache-Control', 'no-store');
    const payload = Buffer.from(await upstream.arrayBuffer());
    res.end(payload);
  } catch (err) {
    res.statusCode = 502;
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.end(
      JSON.stringify({
        error: {
          code: 'PROXY_UPSTREAM_UNAVAILABLE',
          message: '后端暂时不可达，请稍后重试。',
          details: { reason: String(err && err.message ? err.message : err).slice(0, 200) },
          retryable: true,
        },
      })
    );
  }
};

module.exports.config = { api: { bodyParser: false } };