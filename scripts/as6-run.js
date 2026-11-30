'use strict';
// Runs the AS6 test cases and prints one JSON line per case.
// Usage: node scripts/as6-run.js            (readable table)
//        node scripts/as6-run.js --json     (machine-readable)
const { cases } = require('../test/as6.cases');

const results = cases.map((c) => {
  try { c.check(); return { fr: c.fr, id: c.id, pass: true, error: '' }; } catch (e) {
    return { fr: c.fr, id: c.id, pass: false, error: String(e.message).split('\n')[0] };
  }
});
if (process.argv.includes('--json')) console.log(JSON.stringify(results, null, 1));
else {
  for (const r of results) console.log(`${r.fr}  ${r.id}  ${r.pass ? 'PASS' : 'FAIL  ' + r.error}`);
  const ok = results.filter((r) => r.pass).length;
  console.log(`\n${ok} of ${results.length} passed`);
}
process.exitCode = results.every((r) => r.pass) ? 0 : 1;
