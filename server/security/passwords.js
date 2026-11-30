'use strict';
// Password hashing with scrypt (built into Node). Format: scrypt$N$r$p$salt$hash (base64).
const crypto = require('node:crypto');

const PARAMS = { N: 2 ** 15, r: 8, p: 1, keylen: 64 };
const MAXMEM = 128 * PARAMS.N * PARAMS.r * 2;
const scrypt = (pw, salt, o) => new Promise((res, rej) =>
  crypto.scrypt(pw, salt, o.keylen, { N: o.N, r: o.r, p: o.p, maxmem: MAXMEM }, (e, k) => (e ? rej(e) : res(k))));

const COMMON = new Set(['password', 'password1', 'password123', 'qwertyuiop', 'qwerty123456', '123456789012',
  'iloveyou1234', 'letmein12345', 'administrator', 'welcome12345', 'cohorthub123', 'kaunokolegija', 'password1!', 'password@1', 'qwerty@123', 'admin@123', 'welcome@1', 'p@ssw0rd', 'p@ssword1']);

/** Rules (like Instagram): 8 to 128 characters with an upper-case letter, a lower-case letter, a number and a special character; not a common password; not the e-mail address. */
function checkPasswordPolicy(password, email = '') {
  const errors = [];
  if (typeof password !== 'string') return ['Password is required'];
  if (password.length < 8) errors.push('Use at least 8 characters');
  if (!/[A-Z]/.test(password)) errors.push('Add an upper-case letter');
  if (!/[a-z]/.test(password)) errors.push('Add a lower-case letter');
  if (!/[0-9]/.test(password)) errors.push('Add a number');
  if (!/[^A-Za-z0-9]/.test(password)) errors.push('Add a special character, for example ! or @');
  if (password.length > 128) errors.push('Use at most 128 characters');
  const low = password.toLowerCase();
  if (COMMON.has(low)) errors.push('This password is too common');
  if (email && (low === String(email).toLowerCase() || low.includes(String(email).split('@')[0].toLowerCase()) && email.split('@')[0].length >= 4)) errors.push('Do not use your e-mail address in the password');
  if (/^(.)\1+$/.test(password)) errors.push('Do not repeat one character');
  return errors;
}

async function hashPassword(password) {
  if (typeof password !== 'string' || password.length === 0 || password.length > 128) throw new Error('invalid password');
  const salt = crypto.randomBytes(16);
  const hash = await scrypt(password.normalize('NFKC'), salt, PARAMS);
  return ['scrypt', PARAMS.N, PARAMS.r, PARAMS.p, salt.toString('base64'), hash.toString('base64')].join('$');
}

// A hash of a random value, used so that an unknown account takes as long to check as a known one.
let DUMMY;
async function verifyPassword(password, stored) {
  if (typeof password !== 'string' || password.length > 128) { await verifyPassword('x', await dummy()); return false; }
  const target = typeof stored === 'string' && stored.startsWith('scrypt$') ? stored : await dummy();
  const [, N, r, p, salt, hash] = target.split('$');
  const expected = Buffer.from(hash, 'base64');
  const actual = await scrypt(password.normalize('NFKC'), Buffer.from(salt, 'base64'), { N: +N, r: +r, p: +p, keylen: expected.length });
  const ok = crypto.timingSafeEqual(actual, expected);
  return ok && target === stored;
}
async function dummy() { return (DUMMY ||= await hashPassword(crypto.randomBytes(18).toString('base64'))); }

function needsRehash(stored) {
  const [, N, r, p] = String(stored).split('$');
  return +N !== PARAMS.N || +r !== PARAMS.r || +p !== PARAMS.p;
}

module.exports = { hashPassword, verifyPassword, needsRehash, checkPasswordPolicy };
