'use strict';
// Only university e-mail addresses may register (FR1.1). The list is set in ALLOWED_EMAIL_DOMAINS (comma separated).
function normalizeEmail(raw) {
  if (typeof raw !== 'string' || raw.length > 254) return null;
  const e = raw.toLowerCase();                          // no trimming: a trailing space or new line is refused, not repaired
  if (!/^[\x21-\x7e]+$/.test(e)) return null;            // ASCII only: blocks look-alike letters and spaces
  const parts = e.split('@');
  if (parts.length !== 2 || !parts[0] || parts[0].length > 64) return null; // exactly one @
  if (/^[.]|[.]$|\.\./.test(parts[0]) || /[<>(),;:\\"\[\]]/.test(parts[0])) return null;
  return e;
}
function isPermittedEmail(raw, allowedDomains) {
  const e = normalizeEmail(raw);
  if (!e || !Array.isArray(allowedDomains) || allowedDomains.length === 0) return false; // no list = nobody allowed
  const domain = e.split('@')[1];
  return allowedDomains.map((d) => d.trim().toLowerCase()).includes(domain);
}
const domainsFromEnv = (v = process.env.ALLOWED_EMAIL_DOMAINS || '') => v.split(',').map((s) => s.trim()).filter(Boolean);
module.exports = { normalizeEmail, isPermittedEmail, domainsFromEnv };
