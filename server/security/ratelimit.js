'use strict';
// Rate limiting and login lockout (in memory; one server process).

/** Fixed-window limiter: at most `max` hits per `windowMs` for each key. */
function createLimiter({ windowMs, max, maxKeys = 50000 }) {
  const hits = new Map(); // key -> { count, resetAt }
  const timer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of hits) if (v.resetAt <= now) hits.delete(k);
  }, Math.min(windowMs, 60000));
  timer.unref();
  return {
    check(key, now = Date.now()) {
      let e = hits.get(key);
      if (!e || e.resetAt <= now) {
        if (!e && hits.size >= maxKeys) return { allowed: false, retryAfter: Math.ceil(windowMs / 1000) }; // memory guard
        e = { count: 0, resetAt: now + windowMs };
        hits.set(key, e);
      }
      e.count += 1;
      return { allowed: e.count <= max, retryAfter: Math.max(1, Math.ceil((e.resetAt - now) / 1000)), remaining: Math.max(0, max - e.count) };
    },
    reset(key) { hits.delete(key); },
    stop() { clearInterval(timer); },
  };
}

/**
 * Login lockout: after `maxFails` wrong passwords for one account (or one IP) sign-in is
 * refused for a time that doubles each time (1 min, 2 min, 4 min ... up to 1 hour).
 * The same answer is given for known and unknown accounts so nobody can find out who is registered.
 */
function createLockout({ maxFails = 5, baseMs = 60000, maxMs = 3600000, maxKeys = 50000 } = {}) {
  const fails = new Map(); // key -> { count, lockedUntil, strikes }
  return {
    isLocked(key, now = Date.now()) {
      const e = fails.get(key);
      return !!e && e.lockedUntil > now ? Math.ceil((e.lockedUntil - now) / 1000) : 0;
    },
    fail(key, now = Date.now()) {
      let e = fails.get(key);
      if (!e) {
        if (fails.size >= maxKeys) fails.delete(fails.keys().next().value);
        e = { count: 0, lockedUntil: 0, strikes: 0 };
        fails.set(key, e);
      }
      e.count += 1;
      if (e.count >= maxFails) {
        e.strikes += 1;
        e.count = 0;
        e.lockedUntil = now + Math.min(maxMs, baseMs * 2 ** (e.strikes - 1));
      }
    },
    success(key) { fails.delete(key); },
  };
}

module.exports = { createLimiter, createLockout };
