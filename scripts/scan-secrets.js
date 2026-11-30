#!/usr/bin/env node
'use strict';
// Looks for passwords, keys and tokens in files that are tracked by git (or staged for commit).
// Run by the pre-commit hook, by CI, and by deploy/security-check.sh.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');

const RULES = [
  ['private key', /-----BEGIN (?:RSA |EC |OPENSSH |DSA |PGP )?PRIVATE KEY-----/],
  ['database URL with password', /\bpostgres(?:ql)?:\/\/[^\s:@/]+:[^\s@/]{3,}@(?!localhost|127\.0\.0\.1|HOST|host)/i],
  ['GitHub token', /\bgh[pousr]_[A-Za-z0-9]{30,}\b/],
  ['Slack token', /\bxox[abprs]-[A-Za-z0-9-]{10,}\b/],
  ['AWS key', /\bAKIA[0-9A-Z]{16}\b/],
  ['OpenAI/Anthropic-style key', /\bsk-(?:ant-|live-|proj-)?[A-Za-z0-9_-]{24,}\b/],
  ['Oracle OCID with fingerprint', /fingerprint\s*=\s*(?:[0-9a-f]{2}:){15}[0-9a-f]{2}/i],
  ['hard-coded password', /\b(?:password|passwd|secret|api[_-]?key|token)\b["']?\s*[:=]\s*["'](?!(?:current|new)-password)[^"'\s$<{][^"']{7,}["']/i],
  ['Moodle calendar token in URL', /[?&]authtoken=[0-9a-f]{20,}/i],
];
const SKIP = /(^|\/)(node_modules|\.git)\/|\.(png|jpg|jpeg|webp|ico|pdf|docx|gz|zip)$|scripts\/scan-secrets\.js$|test\/security\.test\.js$|test\/accounts\.test\.js$|web\/i18n\.js$|package-lock\.json$/;

function files() {
  const staged = process.argv.includes('--staged');
  const out = execFileSync('git', staged ? ['diff', '--cached', '--name-only', '--diff-filter=ACM'] : ['ls-files'], { encoding: 'utf8' });
  return out.split('\n').filter((f) => f && !SKIP.test(f) && fs.existsSync(f));
}
let found = 0;
for (const f of files()) {
  let text; try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
  if (text.includes('\u0000')) continue;
  for (const [name, re] of RULES) {
    const m = re.exec(text);
    if (m) { found++; console.error(`SECRET? ${name} in ${f}:${text.slice(0, m.index).split('\n').length}`); }
  }
  if (/^\.env(\.|$)/.test(require('node:path').basename(f)) && !/\.example$/.test(f)) { found++; console.error(`SECRET? env file is tracked: ${f}`); }
}
if (found) { console.error(`\n${found} possible secret(s). Remove them and rotate the secret if it was ever pushed.`); process.exit(1); }
console.log('No secrets found in tracked files.');
