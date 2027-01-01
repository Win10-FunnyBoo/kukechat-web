/**
 * kukechat Worker
 * - /            → public/ 里的静态网页（KukeChat 网页版）
 * - /proxy?url=  → 自托管 CORS 代理，转发 KukeChat REST API 请求
 */

// 只允许代理官方 HTTPS 后端，不允许通过环境变量放宽
const ALLOWED_ORIGIN = 'https://chat-api.kuke.ink';

function corsHeaders(request) {
  return {
    'Access-Control-Allow-Origin': request.headers.get('Origin') || '*',
    'Access-Control-Allow-Methods': 'GET, POST, PUT, PATCH, DELETE, OPTIONS',
    'Access-Control-Allow-Headers': request.headers.get('Access-Control-Request-Headers') || '*',
    'Access-Control-Expose-Headers': '*',
    'Access-Control-Max-Age': '86400'
  };
}

function jsonResponse(body, status, headers) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...headers }
  });
}

async function handleProxy(request) {
  const cors = corsHeaders(request);

  // 浏览器预检必须直接应答，不能转发给上游（KukeChat 后端不支持 OPTIONS）
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: cors });
  }

  const url = new URL(request.url);
  const raw = url.searchParams.get('url');
  if (!raw) return jsonResponse({ error: '缺少 url 参数' }, 400, cors);

  let target;
  try {
    target = new URL(raw);
  } catch (_) {
    return jsonResponse({ error: '无效的 url' }, 400, cors);
  }
  if (target.origin !== ALLOWED_ORIGIN || target.username || target.password) {
    return jsonResponse({ error: `仅允许代理 ${ALLOWED_ORIGIN}` }, 403, cors);
  }

  const skip = new Set([
    'host', 'connection', 'content-length', 'origin', 'referer',
    'sec-fetch-mode', 'sec-fetch-site', 'sec-fetch-dest', 'accept-encoding',
    'cf-connecting-ip', 'cf-ipcountry', 'cf-ray', 'cf-visitor',
    'x-forwarded-for', 'x-forwarded-proto'
  ]);
  const headers = new Headers();
  request.headers.forEach((value, key) => {
    if (!skip.has(key.toLowerCase())) headers.set(key, value);
  });

  try {
    const upstream = await fetch(target.toString(), {
      method: request.method,
      headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? undefined : request.body,
      redirect: 'manual'
    });
    const out = new Headers(upstream.headers);
    Object.entries(cors).forEach(([key, value]) => out.set(key, value));
    return new Response(upstream.body, {
      status: upstream.status,
      statusText: upstream.statusText,
      headers: out
    });
  } catch (err) {
    return jsonResponse({ error: `上游请求失败：${err && err.message ? err.message : '未知错误'}` }, 502, cors);
  }
}

export default {
  async fetch(request, env) {
    const pathname = new URL(request.url).pathname;
    if (pathname === '/proxy') return handleProxy(request);
    return env.ASSETS.fetch(request);
  }
};
