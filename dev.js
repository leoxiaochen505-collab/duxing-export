/**
 * 本地预览服务器（零依赖）—— 只为在 Mac 上看效果 + 试表单，不参与线上部署。
 *   node dev.js           → http://localhost:8787
 * 它会把 POST /api/inquiry 交给真正的 Pages Function 处理，
 * 所以本地测通 = 线上逻辑一致（发信走 Resend，本地没配 key 就打印到终端）。
 */
import http from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { onRequestPost } from './functions/api/inquiry.js';

const ROOT = dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 8787);

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg',
  '.webp': 'image/webp', '.ico': 'image/x-icon', '.txt': 'text/plain; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8', '.woff2': 'font/woff2',
};

// .dev.vars 里可以放 RESEND_API_KEY 等，格式同 .env
let env = { ...process.env };
try {
  const txt = await readFile(join(ROOT, '.dev.vars'), 'utf8');
  for (const line of txt.split('\n')) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
} catch { /* 没有就算了 */ }

async function serveStatic(res, urlPath) {
  let rel = decodeURIComponent(urlPath.split('?')[0]);
  if (rel.endsWith('/')) rel += 'index.html';
  const full = normalize(join(ROOT, rel));
  if (!full.startsWith(ROOT)) { res.writeHead(403).end('Forbidden'); return; }
  try {
    const info = await stat(full);
    const target = info.isDirectory() ? join(full, 'index.html') : full;
    const body = await readFile(target);
    res.writeHead(200, {
      'content-type': MIME[extname(target)] || 'application/octet-stream',
      'cache-control': 'no-store',
    });
    res.end(body);
  } catch {
    res.writeHead(404, { 'content-type': 'text/html; charset=utf-8' });
    res.end('<h1>404</h1><p><a href="/">Back home</a></p>');
  }
}

const server = http.createServer(async (req, res) => {
  const url = req.url || '/';

  if (url.startsWith('/api/inquiry')) {
    if (req.method !== 'POST') { res.writeHead(405).end('Method Not Allowed'); return; }

    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks).toString('utf8');

    const request = new Request('http://localhost' + url, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'cf-connecting-ip': req.socket.remoteAddress || '127.0.0.1',
        'user-agent': req.headers['user-agent'] || '',
      },
      body,
    });

    try {
      const out = await onRequestPost({ request, env });
      const text = await out.text();
      console.log(`[api] ${out.status} ${text.slice(0, 200)}`);
      res.writeHead(out.status, { 'content-type': 'application/json; charset=utf-8' });
      res.end(text);
    } catch (err) {
      console.error('[api] handler threw', err);
      res.writeHead(500, { 'content-type': 'application/json' });
      res.end(JSON.stringify({ error: 'Local handler error, see terminal.' }));
    }
    return;
  }

  await serveStatic(res, url);
});

server.listen(PORT, '127.0.0.1', () => {
  console.log(`\n  Du Xing Trading export site → http://localhost:${PORT}\n  (Ctrl+C to stop)\n`);
});
