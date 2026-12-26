// Local static server that mirrors the Cloudflare Pages routing used by this repo:
// real files first, SPA shell for /auth and /app/*, HTTP 404 + 404.html otherwise.
// Run: node tools/serve-seo.mjs [port]
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const port = Number(process.argv[2] || 4173);

const types = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.webmanifest': 'application/manifest+json',
  '.png': 'image/png'
};

function send(res, status, body, type) {
  res.writeHead(status, { 'content-type': type || 'text/plain; charset=utf-8', 'cache-control': 'no-store' });
  res.end(body);
}

function resolveFile(urlPath) {
  const clean = decodeURIComponent(urlPath.split('?')[0]);
  if (clean === '/') return path.join(root, 'index.html');
  const rel = clean.replace(/^\/+/, '');
  const candidates = [
    path.join(root, rel),
    path.join(root, rel, 'index.html'),
    path.join(root, rel + '.html')
  ];
  for (const full of candidates) {
    if (full.startsWith(root) && fs.existsSync(full) && fs.statSync(full).isFile()) return full;
  }
  return null;
}

const server = http.createServer((req, res) => {
  const urlPath = new URL(req.url, 'http://127.0.0.1').pathname;
  if (urlPath === '/courses') {
    res.writeHead(301, { location: '/courses/' });
    return res.end();
  }
  if (urlPath === '/btec') {
    res.writeHead(301, { location: '/btec/' });
    return res.end();
  }
  if (urlPath === '/auth' || urlPath.startsWith('/auth/') || urlPath === '/app' || urlPath.startsWith('/app/')) {
    return send(res, 200, fs.readFileSync(path.join(root, 'index.html')), types['.html']);
  }
  const file = resolveFile(urlPath);
  if (file) {
    const ext = path.extname(file);
    return send(res, 200, fs.readFileSync(file), types[ext] || 'application/octet-stream');
  }
  send(res, 404, fs.readFileSync(path.join(root, '404.html')), types['.html']);
});

server.listen(port, '127.0.0.1', () => {
  console.log('SEO preview http://127.0.0.1:' + port);
});
