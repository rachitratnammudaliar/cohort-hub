'use strict';
// Creates the admin password hash. The password is typed hidden and is never saved or printed.
// On the server:  node scripts/make-admin-hash.js | sudo tee -a /etc/cohort-hub.env > /dev/null
// then:           sudo systemctl restart cohort-hub
const { hashPassword, checkPasswordPolicy } = require('../server/security/passwords');

function ask(prompt) {
  return new Promise((resolve, reject) => {
    if (!process.stdin.isTTY) return reject(new Error('Run this in a terminal (the password must be typed).'));
    process.stderr.write(prompt);
    let value = '';
    process.stdin.setRawMode(true); process.stdin.resume(); process.stdin.setEncoding('utf8');
    const onData = (ch) => {
      for (const c of ch) {
        if (c === '\r' || c === '\n') { process.stdin.setRawMode(false); process.stdin.pause(); process.stdin.off('data', onData); process.stderr.write('\n'); return resolve(value); }
        if (c === '\u0003') { process.stderr.write('\n'); process.exit(130); }
        if (c === '\u007f' || c === '\b') value = value.slice(0, -1); else value += c;
      }
    };
    process.stdin.on('data', onData);
  });
}

(async () => {
  const a = await ask('Choose the admin password (8+ characters, with an upper-case letter, a number and a special character): ');
  const errors = checkPasswordPolicy(a);
  if (errors.length) { console.error('Not accepted: ' + errors.join('. ') + '.'); process.exit(1); }
  const b = await ask('Type it again: ');
  if (a !== b) { console.error('The two passwords are different. Nothing was written.'); process.exit(1); }
  process.stdout.write(`ADMIN_PASSWORD_HASH=${await hashPassword(a)}\n`);
  console.error('Done. The hash was written to the output, not the password.');
})().catch((e) => { console.error(e.message); process.exit(1); });
