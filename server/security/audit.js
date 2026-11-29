'use strict';
// Tamper-evident audit log (FR7.2): every record contains the hash of the record before it.
// If anyone edits or deletes a line, verifyChain() reports where the chain breaks.
const crypto = require('node:crypto');
const fs = require('node:fs');

const SECRET_KEYS = /pass|token|secret|cookie|authorization|key|session/i;
const redact = (o, depth = 0) => {
  if (depth > 4 || o === null || typeof o !== 'object') return typeof o === 'string' ? o.slice(0, 300) : o;
  const out = Array.isArray(o) ? [] : {};
  for (const [k, v] of Object.entries(o)) out[k] = SECRET_KEYS.test(k) ? '[hidden]' : redact(v, depth + 1);
  return out;
};
const hashOf = (prev, body) => crypto.createHash('sha256').update(prev + body).digest('hex');

function createAuditLog({ file = null, now = () => new Date() } = {}) {
  const lines = [];
  let prev = '0'.repeat(64);
  if (file && fs.existsSync(file)) {
    const old = fs.readFileSync(file, 'utf8').split('\n').filter(Boolean);
    lines.push(...old);
    if (old.length) prev = JSON.parse(old[old.length - 1]).hash;
  }
  return {
    record(event, { actor = null, ip = null, detail = {} } = {}) {
      const body = JSON.stringify({ time: now().toISOString(), event, actor, ip, detail: redact(detail) });
      const hash = hashOf(prev, body);
      const line = JSON.stringify({ ...JSON.parse(body), prev, hash });
      prev = hash;
      lines.push(line);
      if (file) fs.appendFileSync(file, line + '\n', { mode: 0o600 });
      return JSON.parse(line);
    },
    entries: () => lines.map((l) => JSON.parse(l)),
  };
}

/** Returns { ok: true } or { ok: false, line } with the first broken line number (1-based). */
function verifyChain(entries) {
  let prev = '0'.repeat(64);
  for (let i = 0; i < entries.length; i++) {
    const { prev: p, hash, ...rest } = entries[i];
    const body = JSON.stringify({ time: rest.time, event: rest.event, actor: rest.actor, ip: rest.ip, detail: rest.detail });
    if (p !== prev || hashOf(prev, body) !== hash) return { ok: false, line: i + 1 };
    prev = hash;
  }
  return { ok: true };
}

module.exports = { createAuditLog, verifyChain, redact };
