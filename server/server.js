'use strict';
// Cohort Hub web server: serves web/ and the /api endpoints. No dependencies.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');

const WEB_DIR = path.join(__dirname, '..', 'web');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon',
};
const SECURITY = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'X-Frame-Options': 'DENY',
  'Content-Security-Policy': "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'",
};

function send(res, status, headers, body) {
  res.writeHead(status, { ...SECURITY, ...headers });
  res.end(body);
}

function createServer() {
  return http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      return send(res, 405, { Allow: 'GET, HEAD' }, 'Method not allowed');
    }
    if (url.pathname === '/api/health') {
      const body = JSON.stringify({ status: 'ok', service: 'cohort-hub', time: new Date().toISOString() });
      return send(res, 200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body);
    }
    if (url.pathname.startsWith('/api/')) {
      return send(res, 404, { 'Content-Type': 'application/json' }, JSON.stringify({ error: 'not found' }));
    }
    let rel;
    try { rel = decodeURIComponent(url.pathname); } catch { return send(res, 400, {}, 'Bad request'); }
    let file = path.normalize(path.join(WEB_DIR, rel === '/' ? 'index.html' : rel));
    if (!file.startsWith(WEB_DIR + path.sep)) return send(res, 403, {}, 'Forbidden');
    fs.readFile(file, (err, data) => {
      if (err) {
        // Single-page app: unknown paths fall back to index.html
        return fs.readFile(path.join(WEB_DIR, 'index.html'), (e2, idx) =>
          e2 ? send(res, 404, {}, 'Not found')
             : send(res, 200, { 'Content-Type': TYPES['.html'] }, req.method === 'HEAD' ? '' : idx));
      }
      const type = TYPES[path.extname(file)] || 'application/octet-stream';
      send(res, 200, { 'Content-Type': type, 'Cache-Control': 'no-cache' }, req.method === 'HEAD' ? '' : data);
    });
  });
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  createServer().listen(port, '127.0.0.1', () => console.log(`Cohort Hub listening on 127.0.0.1:${port}`));
}
module.exports = { createServer };
