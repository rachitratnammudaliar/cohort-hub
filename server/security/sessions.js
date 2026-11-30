'use strict';
// Sessions: a random 256-bit token in a __Host- cookie (HttpOnly, Secure, SameSite=Strict).
// Only the SHA-256 of the token is stored, so a leaked session table cannot be used to sign in.
const crypto = require('node:crypto');

const COOKIE = '__Host-session';
const sha = (t) => crypto.createHash('sha256').update(t).digest('hex');

function createSessionStore({ idleMs = 30 * 60 * 1000, absoluteMs = 12 * 60 * 60 * 1000, maxPerUser = 5 } = {}) {
  const byHash = new Map(); // tokenHash -> { userId, role, createdAt, lastSeen }
  return {
    /** Call after a successful sign-in. A new token is always issued (stops session fixation). */
    create(userId, role, now = Date.now(), maxAgeMs) {
      const token = crypto.randomBytes(32).toString('base64url');
      const mine = [...byHash.entries()].filter(([, s]) => s.userId === userId).sort((a, b) => a[1].lastSeen - b[1].lastSeen);
      while (mine.length >= maxPerUser) byHash.delete(mine.shift()[0]); // oldest session out
      byHash.set(sha(token), { userId, role, createdAt: now, lastSeen: now, absMs: maxAgeMs || absoluteMs });
      return token;
    },
    get(token, now = Date.now()) {
      if (typeof token !== 'string' || token.length < 40 || token.length > 100) return null;
      const h = sha(token);
      const s = byHash.get(h);
      if (!s) return null;
      if (now - s.lastSeen > idleMs || now - s.createdAt > s.absMs) { byHash.delete(h); return null; }
      s.lastSeen = now;
      return { userId: s.userId, role: s.role };
    },
    destroy(token) { byHash.delete(sha(String(token))); },
    destroyAllFor(userId) { for (const [h, s] of byHash) if (s.userId === userId) byHash.delete(h); }, // password change, disable account
    size: () => byHash.size,
  };
}

function parseCookies(header = '') {
  const out = Object.create(null);
  for (const part of String(header).slice(0, 4096).split(';')) {
    const i = part.indexOf('=');
    if (i < 1) continue;
    const k = part.slice(0, i).trim();
    if (k) out[k] = part.slice(i + 1).trim();
  }
  return out;
}

const sessionCookie = (token, maxAgeSec = 12 * 3600) => `${COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAgeSec}`;
const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

module.exports = { createSessionStore, parseCookies, sessionCookie, clearCookie, COOKIE };
