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
  assert.match(await (await fetch(`${base}/`)).text(), /View the project/);   // front page is the project story

  const app = await fetch(`${base}/app`);   // the app itself
  assert.strictEqual(app.status, 200);
  assert.match(await app.text(), /\/app\.js/);
  const photo = await fetch(`${base}/home/assets/img/campus-wide.jpg`);
  assert.strictEqual(photo.status, 200);
  assert.strictEqual(photo.headers.get('content-type'), 'image/jpeg');
  assert.strictEqual((await fetch(`${base}/home/assets/fonts/lora-var.woff`)).status, 200);

  const download = await fetch(`${base}/download`);
  assert.strictEqual(download.status, 200);
  assert.match(await download.text(), /Download for Mac/);
  assert.match(await (await fetch(`${base}/download/`)).text(), /Download for Windows[\s\S]*Download for Android/);

  assert.strictEqual((await fetch(`${base}/api/nothing`)).status, 404);
  assert.notStrictEqual((await fetch(`${base}/..%2f..%2fetc%2fpasswd`)).status, 200);
  assert.strictEqual((await fetch(`${base}/api/health`, { method: 'POST' })).status, 405);
});

test('robots.txt and sitemap.xml are served for search engines', async () => {
  const server = createServer({ stateDir: null });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  try {
    const base = `http://127.0.0.1:${server.address().port}`;
    const r = await fetch(`${base}/robots.txt`);
    assert.equal(r.status, 200);
    assert.match(await r.text(), /Sitemap: https:\/\/cohorthub\.rachitmudaliar\.dev\/sitemap\.xml/);
    const s = await fetch(`${base}/sitemap.xml`);
    assert.equal(s.status, 200);
    assert.match(s.headers.get('content-type'), /xml/);
  } finally {
    server.close();
  }
});
