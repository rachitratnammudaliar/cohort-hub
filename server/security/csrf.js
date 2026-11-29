'use strict';
// Cross-site request protection for requests that change data (POST, PUT, PATCH, DELETE).
// 1) the Origin header must be this site, 2) the body must be JSON (a plain HTML form cannot send it),
// 3) the cookie is SameSite=Strict. A page on another site fails all three.
const STATE_CHANGING = new Set(['POST', 'PUT', 'PATCH', 'DELETE']);

function checkCsrf(req, allowedOrigins) {
  if (!STATE_CHANGING.has(req.method)) return { ok: true };
  const origin = req.headers.origin;
  if (!origin || !allowedOrigins.includes(origin)) return { ok: false, reason: 'bad origin' };
  const type = String(req.headers['content-type'] || '').split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') return { ok: false, reason: 'JSON required' };
  if (req.headers['sec-fetch-site'] && !['same-origin', 'none'].includes(req.headers['sec-fetch-site'])) return { ok: false, reason: 'cross-site' };
  return { ok: true };
}

module.exports = { checkCsrf };
