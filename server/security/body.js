'use strict';
// Reads a JSON request body with a size limit and a time limit.
// Keys that can change Object.prototype are refused at any depth (prototype pollution).
function hasDangerousKey(v, depth = 0) {
  if (depth > 8) return true;                                  // absurdly deep = refuse
  if (v === null || typeof v !== 'object') return false;
  for (const k of Object.keys(v)) {
    if (k === '__proto__' || k === 'constructor' || k === 'prototype') return true;
    if (hasDangerousKey(v[k], depth + 1)) return true;
  }
  return false;
}

function readJson(req, { maxBytes = 100 * 1024, timeoutMs = 10000 } = {}) {
  return new Promise((resolve, reject) => {
    const declared = Number(req.headers['content-length'] || 0);
    if (declared > maxBytes) return reject(Object.assign(new Error('Body too large'), { status: 413 }));
    const chunks = []; let size = 0;
    const timer = setTimeout(() => { reject(Object.assign(new Error('Body timeout'), { status: 408 })); req.destroy(); }, timeoutMs);
    req.on('data', (c) => {
      size += c.length;
      if (size > maxBytes) { clearTimeout(timer); reject(Object.assign(new Error('Body too large'), { status: 413 })); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      clearTimeout(timer);
      try {
        const v = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        if (hasDangerousKey(v)) throw new Error('bad key');
        resolve(v);
      } catch { reject(Object.assign(new Error('Invalid JSON'), { status: 400 })); }
    });
    req.on('error', (e) => { clearTimeout(timer); reject(e); });
  });
}
module.exports = { readJson, hasDangerousKey };
