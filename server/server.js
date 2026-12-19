'use strict';
// Cohort Hub web server: serves web/ and the /api endpoints. No dependencies.
// Security rules are in server/security/ and are explained in docs/security.md.
const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { SECURITY_HEADERS } = require('./security/headers');
const { createLimiter, createLockout } = require('./security/ratelimit');
const { createSessionStore } = require('./security/sessions');
const { createAuditLog } = require('./security/audit');
const { openStore } = require('./store');
const { createApi } = require('./api');

const WEB_DIR = fs.realpathSync(path.join(__dirname, '..', 'web'));
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.woff2': 'font/woff2', '.png': 'image/png', '.webp': 'image/webp', '.ico': 'image/x-icon',
  '.webmanifest': 'application/manifest+json', '.woff': 'font/woff', '.jpg': 'image/jpeg',
};
const DEFAULT_HOSTS = ['localhost', '127.0.0.1', 'cohorthub.rachitmudaliar.dev'];
const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1']);
const TEMPLATE_FILE = path.join(__dirname, '..', 'data', 'timetable.pse6.json');

function clientIp(req) {
  const remote = req.socket.remoteAddress || '';
  // Behind Caddy on the same machine the real address is in X-Forwarded-For (Caddy overwrites any value sent by the client).
  if (remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1') {
    const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
    if (/^[0-9a-f.:]{3,45}$/i.test(xff)) return xff;
  }
  return remote;
}

function createServer(opts = {}) {
  const hosts = (opts.allowedHosts || (process.env.ALLOWED_HOSTS ? process.env.ALLOWED_HOSTS.split(',') : DEFAULT_HOSTS)).map((h) => h.trim().toLowerCase());
  const limiter = opts.limiter || createLimiter({ windowMs: 60_000, max: 300 });   // 300 requests per minute per address
  // Where the database and the audit log live. systemd gives the service its own private folder (STATE_DIRECTORY).
  const stateDir = opts.stateDir === undefined ? (process.env.STATE_DIRECTORY || path.join(__dirname, '..', '.data')) : opts.stateDir;
  const store = opts.store || openStore(stateDir);
  const audit = opts.audit || createAuditLog({ file: stateDir ? path.join(stateDir, 'audit.log') : null });
  const template = opts.template || JSON.parse(fs.readFileSync(TEMPLATE_FILE, 'utf8'));
  // Only the exact site address may send changes (the first CSRF check); http is allowed only for local testing.
  const isAllowedOrigin = (o) => {
    if (typeof o !== 'string') return false;
    if (opts.allowedOrigins) return opts.allowedOrigins.includes(o);
    if (hosts.some((h) => !LOCAL_HOSTS.has(h) && o === `https://${h}`)) return true;
    return hosts.some((h) => LOCAL_HOSTS.has(h)) && /^http:\/\/(localhost|127\.0\.0\.1)(:\d{1,5})?$/.test(o);
  };
  const api = createApi({
    store, template, audit, isAllowedOrigin,
    adminHash: opts.adminHash === undefined ? process.env.ADMIN_PASSWORD_HASH : opts.adminHash,
    sessions: opts.sessions || createSessionStore({ idleMs: 30 * 60 * 1000, absoluteMs: 12 * 60 * 60 * 1000, maxPerUser: 3 }),
    loginLimiter: opts.loginLimiter || createLimiter({ windowMs: 60_000, max: 10 }),
    signupLimiter: opts.signupLimiter || createLimiter({ windowMs: 3_600_000, max: 5 }),
    lockout: opts.lockout || createLockout({ maxFails: 5 }),
    clock: opts.clock,
  });
  const log = opts.log || ((o) => process.stdout.write(JSON.stringify(o) + '\n'));

  const server = http.createServer({ maxHeaderSize: 8192, requestTimeout: 15_000, headersTimeout: 10_000 }, async (req, res) => {
    const started = Date.now();
    const id = crypto.randomBytes(6).toString('hex');
    const ip = clientIp(req);
    let path_ = '-';
    const send = (status, headers, body) => {
      res.writeHead(status, { ...SECURITY_HEADERS, 'X-Request-Id': id, ...headers });
      res.end(body);
    };
    res.on('finish', () => log({ t: new Date().toISOString(), id, ip, m: req.method, p: path_, s: res.statusCode, ms: Date.now() - started })); // path only: query strings can hold secrets

    try {
      // 1. Only our own host name is accepted (blocks Host-header tricks).
      const host = String(req.headers.host || '').toLowerCase().replace(/:\d+$/, '');
      if (!hosts.includes(host)) return send(400, {}, 'Bad request');
      // 2. Rate limit per address.
      const rl = limiter.check(ip);
      if (!rl.allowed) return send(429, { 'Retry-After': String(rl.retryAfter) }, 'Too many requests');
      // 3. Pages and files: GET and HEAD only. Data-changing methods exist only under /api/ and are checked there
      //    (admin session, Origin, JSON body, strict schema).
      const isApi = req.url.startsWith('/api/');
      const apiMethods = ['GET', 'HEAD', 'POST', 'DELETE'];
      if (!(isApi ? apiMethods : ['GET', 'HEAD']).includes(req.method)) return send(405, { Allow: isApi ? apiMethods.join(', ') : 'GET, HEAD' }, 'Method not allowed');
      if (/[\u0000-\u001f]/.test(req.url) || req.url.length > 2048) return send(400, {}, 'Bad request');

      let url;
      try { url = new URL(req.url, 'http://localhost'); } catch { return send(400, {}, 'Bad request'); }
      path_ = url.pathname.slice(0, 200);

      if (url.pathname === '/api/health') {
        if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, { Allow: 'GET, HEAD' }, 'Method not allowed');
        const body = JSON.stringify({ status: 'ok', service: 'cohort-hub' });   // no version, time or host details
        return send(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' }, body);
      }
      if (url.pathname.startsWith('/api/')) {
        const json = { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' };
        try {
          const r = await api.handle(req, url, ip);
          if (!r) return send(404, json, JSON.stringify({ error: 'not found' }));
          return send(r.status, { ...json, ...(r.headers || {}) }, req.method === 'HEAD' ? '' : JSON.stringify(r.body));
        } catch (e) {
          if (e && e.status) {
            const extra = e.retryAfter ? { 'Retry-After': String(e.retryAfter) } : {};
            return send(e.status, { ...json, ...extra }, JSON.stringify({ error: e.message, ...(e.details ? { details: e.details } : {}) }));
          }
          throw e;
        }
      }
      if (url.pathname === '/') url.pathname = '/home/index.html';   // front page: the project story; the app itself lives at /app
      if (url.pathname === '/app') url.pathname = '/index.html';
      if (url.pathname === '/admin') url.pathname = '/admin.html';
      if (url.pathname === '/privacy') url.pathname = '/privacy.html';
      if (url.pathname === '/data') url.pathname = '/data.html';   // admin data view; /test is the sample (test mode) page, served by the single-page fallback
      if (url.pathname === '/download' || url.pathname === '/download/') url.pathname = '/download.html';   // desktop app download page

      let rel;
      try { rel = decodeURIComponent(url.pathname); } catch { return send(400, {}, 'Bad request'); }
      if (rel.includes('\0') || rel.includes('\\')) return send(400, {}, 'Bad request');
      const segments = rel.split('/').filter(Boolean);
      if (segments.some((s) => s.startsWith('.') || s === '..')) return send(404, {}, 'Not found');   // no dotfiles, no ..
      const wanted = path.join(WEB_DIR, rel === '/' ? 'index.html' : rel);
      const ext = path.extname(wanted);
      const serveIndex = () => fs.readFile(path.join(WEB_DIR, 'index.html'), (e2, idx) =>
        e2 ? send(404, {}, 'Not found')
           : send(200, { 'Content-Type': TYPES['.html'], 'Cache-Control': 'no-cache' }, req.method === 'HEAD' ? '' : idx));
      if (ext && !TYPES[ext]) return send(404, {}, 'Not found');   // only known file types are ever served
      fs.realpath(wanted, (err, real) => {
        if (err) return serveIndex();                                  // single-page app: unknown paths show index.html
        if (!real.startsWith(WEB_DIR + path.sep)) return send(403, {}, 'Forbidden');   // symlink or .. escape
        fs.readFile(real, (e, data) => {
          if (e) return serveIndex();
          send(200, { 'Content-Type': TYPES[path.extname(real)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }, req.method === 'HEAD' ? '' : data);
        });
      });
    } catch (e) {
      log({ t: new Date().toISOString(), id, error: String(e && e.message).slice(0, 200) });   // details stay in the log, never in the response
      if (!res.headersSent) send(500, {}, 'Server error');
    }
  });
  server.maxHeadersCount = 50;
  server.keepAliveTimeout = 5_000;
  server.on('clientError', (err, socket) => { if (socket.writable) socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n'); });
  server.on('close', () => { if (limiter.stop) limiter.stop(); if (!opts.store) store.close(); });
  return server;
}

if (require.main === module) {
  const port = Number(process.env.PORT) || 3000;
  createServer().listen(port, '127.0.0.1', () => console.log(`Cohort Hub listening on 127.0.0.1:${port}`));
}
module.exports = { createServer, clientIp };
