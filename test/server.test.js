'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { createServer } = require('../server/server');

test('server: health, home page, API 404, path traversal blocked', async (t) => {
  const server = createServer({ stateDir: null });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;

  const health = await fetch(`${base}/api/health`);
  assert.strictEqual(health.status, 200);
  assert.strictEqual((await health.json()).status, 'ok');

  const home = await fetch(`${base}/`);
  assert.strictEqual(home.status, 200);
  assert.match(await home.text(), /Cohort Hub/);
  assert.strictEqual(home.headers.get('x-frame-options'), 'DENY');

  const download = await fetch(`${base}/download`);
  assert.strictEqual(download.status, 200);
  assert.match(await download.text(), /Download for Mac/);
  assert.match(await (await fetch(`${base}/download/`)).text(), /Download for Windows[\s\S]*Download for Android/);

  assert.strictEqual((await fetch(`${base}/api/nothing`)).status, 404);
  assert.notStrictEqual((await fetch(`${base}/..%2f..%2fetc%2fpasswd`)).status, 200);
  assert.strictEqual((await fetch(`${base}/api/health`, { method: 'POST' })).status, 405);
});
