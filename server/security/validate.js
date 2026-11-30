'use strict';
// Strict input checking. Every field must be listed in the schema; unknown fields are rejected,
// so a request cannot add "role":"admin" or any other field that the form does not offer (mass assignment).
const EMAIL = /^[a-z0-9._%+-]{1,64}@[a-z0-9.-]{1,190}\.[a-z]{2,24}$/;
const CONTROL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F‪-‮⁦-⁩]/; // control and bidi-override characters
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const rules = {
  string: (v, s) => typeof v === 'string' && v.length >= (s.min ?? 0) && v.length <= (s.max ?? 200) && !CONTROL.test(v) && (!s.pattern || s.pattern.test(v)),
  email: (v) => typeof v === 'string' && v.length <= 254 && EMAIL.test(v.toLowerCase()),
  int: (v, s) => Number.isSafeInteger(v) && v >= (s.min ?? 0) && v <= (s.max ?? 1e9),   // no negative counts unless min says so
  bool: (v) => typeof v === 'boolean',
  uuid: (v) => typeof v === 'string' && UUID.test(v),
  date: (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + 'T00:00:00Z')) && new Date(v + 'T00:00:00Z').toISOString().startsWith(v),
  time: (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v),
  enum: (v, s) => s.values.includes(v),
  enumList: (v, s) => Array.isArray(v) && v.length <= s.values.length && v.every((x) => s.values.includes(x)) && new Set(v).size === v.length,
  password: (v) => typeof v === 'string' && v.length >= 1 && v.length <= 128,   // length rules are in passwords.js
};

/** schema: { field: { type, required, ...options } } -> { ok, value, errors } */
function validate(schema, input) {
  const errors = [];
  if (input === null || typeof input !== 'object' || Array.isArray(input)) return { ok: false, errors: ['Body must be an object'] };
  const proto = Object.getPrototypeOf(input);
  if (proto !== Object.prototype && proto !== null) return { ok: false, errors: ['Body must be a plain object'] };
  for (const k of Object.keys(input)) if (!Object.hasOwn(schema, k)) errors.push(`Unknown field: ${String(k).slice(0, 40)}`);
  const value = {};
  for (const [name, s] of Object.entries(schema)) {
    const v = input[name];
    if (v === undefined || v === null || v === '') { if (s.required !== false) errors.push(`${name} is required`); continue; }
    const check = rules[s.type];
    if (!check) throw new Error(`unknown type ${s.type}`);
    if (!check(v, s)) { errors.push(`${name} is not valid`); continue; }
    value[name] = s.type === 'email' ? v.toLowerCase() : (typeof v === 'string' && s.type === 'string' ? v.normalize('NFC').trim() : v);
  }
  return { ok: errors.length === 0, value, errors };
}

module.exports = { validate };
