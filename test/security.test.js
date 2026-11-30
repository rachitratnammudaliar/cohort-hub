'use strict';
// Attack tests: each test names the attack it stops (see docs/security.md).
const test = require('node:test');
const assert = require('node:assert');
const net = require('node:net');
const { createServer, clientIp } = require('../server/server');
const { createLimiter, createLockout } = require('../server/security/ratelimit');
const { hashPassword, verifyPassword, checkPasswordPolicy, needsRehash } = require('../server/security/passwords');
const { createSessionStore, parseCookies, sessionCookie } = require('../server/security/sessions');
const { checkCsrf } = require('../server/security/csrf');
const { validate } = require('../server/security/validate');
const { escapeHtml, safeHref, csvCell } = require('../server/security/escape');
const { createAuditLog, verifyChain } = require('../server/security/audit');
const { isPermittedEmail, normalizeEmail } = require('../server/security/email');
const { assertPublicUrl, isPrivateIp } = require('../server/security/ssrf');
const { readJson, hasDangerousKey } = require('../server/security/body');

async function start(opts = {}) {
  const server = createServer({ log: () => {}, stateDir: null, ...opts });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  return { server, port: server.address().port, base: `http://127.0.0.1:${server.address().port}` };
}
const raw = (port, text) => new Promise((resolve) => {
  const s = net.connect(port, '127.0.0.1', () => s.write(text));
  let out = ''; s.on('data', (d) => { out += d; }); s.on('close', () => resolve(out)); s.on('error', () => resolve(out));
  setTimeout(() => { s.destroy(); }, 1500);
});

// ---------------------------------------------------------------- web server
test('headers: strict CSP, HSTS, no framing, no sniffing on every response', async (t) => {
  const { server, base } = await start(); t.after(() => server.close());
  for (const p of ['/', '/api/health', '/api/nothing', '/nope']) {
    const r = await fetch(base + p);
    const csp = r.headers.get('content-security-policy');
    assert.match(csp, /default-src 'none'/); assert.match(csp, /frame-ancestors 'none'/); assert.doesNotMatch(csp, /unsafe-inline|unsafe-eval/);
    assert.match(r.headers.get('strict-transport-security'), /max-age=63072000/);
    assert.strictEqual(r.headers.get('x-content-type-options'), 'nosniff');
    assert.strictEqual(r.headers.get('x-frame-options'), 'DENY');
    assert.ok(r.headers.get('x-request-id'));
    assert.strictEqual(r.headers.get('x-powered-by'), null);
  }
});

test('attack 1 and 13: /admin, dotfiles, .env, .git and source files are not served', async (t) => {
  const { server, base } = await start(); t.after(() => server.close());
  for (const p of ['/.env', '/.git/config', '/.gitignore', '/server/server.js', '/package.json', '/..%2fpackage.json', '/%2e%2e/package.json', '/%2e%2e%2f%2e%2e%2fetc%2fpasswd', '/..%5cpackage.json', '/a%00.html', '/web/../package.json', '/x.php', '/backup.sql', '/id_ed25519']) {
    const r = await fetch(base + p);
    const body = await r.text();
    assert.ok(!/"name": "cohort-hub"|DATABASE_URL|root:x:|BEGIN .*PRIVATE|use strict/.test(body), `leaked via ${p}`);
  }
  const admin = await fetch(base + '/admin');
  assert.ok(!(await admin.text()).includes('secret'));
});

test('symlink inside web/ cannot reach files outside web/', async (t) => {
  const fs = require('node:fs'); const path = require('node:path'); const os = require('node:os');
  const web = path.join(__dirname, '..', 'web'); const link = path.join(web, 'leak.html');
  const secret = path.join(os.tmpdir(), 'cohort-secret-' + process.pid + '.html'); fs.writeFileSync(secret, 'TOPSECRET');
  fs.symlinkSync(secret, link); t.after(() => { fs.unlinkSync(link); fs.unlinkSync(secret); });
  const { server, base } = await start(); t.after(() => server.close());
  const r = await fetch(base + '/leak.html');
  assert.ok(!(await r.text()).includes('TOPSECRET'));
});

test('Host header: unknown host names are refused', async (t) => {
  const { server, port } = await start(); t.after(() => server.close());
  const out = await raw(port, 'GET / HTTP/1.1\r\nHost: evil.example\r\nConnection: close\r\n\r\n');
  assert.match(out, /^HTTP\/1.1 400/);
});

test('methods: POST, PUT, DELETE, TRACE and OPTIONS are refused', async (t) => {
  const { server, base } = await start(); t.after(() => server.close());
  for (const m of ['POST', 'PUT', 'DELETE', 'PATCH', 'OPTIONS']) assert.strictEqual((await fetch(base + '/api/health', { method: m })).status, 405, m);
  const { port } = server.address() ? { port: server.address().port } : {};
  assert.match(await raw(port, 'TRACE / HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n'), /^HTTP\/1.1 (405|400)/);
});

test('attack 7 and 9: too many requests from one address get 429', async (t) => {
  const { server, base } = await start({ limiter: createLimiter({ windowMs: 60000, max: 5 }) }); t.after(() => server.close());
  const codes = []; for (let i = 0; i < 8; i++) codes.push((await fetch(base + '/api/health')).status);
  assert.deepStrictEqual(codes.slice(0, 5), [200, 200, 200, 200, 200]);
  assert.ok(codes.slice(5).every((c) => c === 429));
  assert.ok((await fetch(base + '/api/health')).headers.get('retry-after'));
});

test('slow-loris and giant headers: oversized headers are refused', async (t) => {
  const { server, port } = await start(); t.after(() => server.close());
  const out = await raw(port, 'GET / HTTP/1.1\r\nHost: localhost\r\nX-Big: ' + 'a'.repeat(20000) + '\r\n\r\n');
  assert.match(out, /^HTTP\/1.1 (431|400)/);
});

test('errors never show server details', async (t) => {
  const { server, base } = await start(); t.after(() => server.close());
  const text = await (await fetch(base + '/api/anything')).text();
  assert.ok(!/node_modules|at Object|\/home\/|stack/i.test(text));
});

test('client address: X-Forwarded-For is only trusted from the local proxy', () => {
  const mk = (remote, xff) => ({ socket: { remoteAddress: remote }, headers: { 'x-forwarded-for': xff } });
  assert.strictEqual(clientIp(mk('127.0.0.1', '203.0.113.9')), '203.0.113.9');
  assert.strictEqual(clientIp(mk('198.51.100.7', '203.0.113.9')), '198.51.100.7');   // a client cannot fake its address
  assert.strictEqual(clientIp(mk('127.0.0.1', '<script>')), '127.0.0.1');
});

// ---------------------------------------------------------------- passwords, sessions, lockout
test('attack 9: passwords are hashed (scrypt), salted, and compared safely', async () => {
  const h1 = await hashPassword('correct horse battery'); const h2 = await hashPassword('correct horse battery');
  assert.notStrictEqual(h1, h2);                                  // different salt each time
  assert.ok(h1.startsWith('scrypt$') && !h1.includes('correct'));
  assert.strictEqual(await verifyPassword('correct horse battery', h1), true);
  assert.strictEqual(await verifyPassword('correct horse batterz', h1), false);
  assert.strictEqual(await verifyPassword('x'.repeat(5000), h1), false);          // huge input refused, no CPU burn
  assert.strictEqual(await verifyPassword('anything', undefined), false);          // unknown account: same work, false
  assert.strictEqual(needsRehash(h1), false);
});
test('password rules', () => {
  assert.ok(checkPasswordPolicy('short').length);
  assert.ok(checkPasswordPolicy('alllowercase1!').length);      // needs an upper-case letter
  assert.ok(checkPasswordPolicy('NoNumber!!').length);          // needs a number
  assert.ok(checkPasswordPolicy('NoSpecial12').length);         // needs a special character
  assert.ok(checkPasswordPolicy('P@ssw0rd').length);            // common
  assert.deepStrictEqual(checkPasswordPolicy('Tiger#2026'), []);
  assert.ok(checkPasswordPolicy('password123').length);
  assert.ok(checkPasswordPolicy('aaaaaaaaaaaaaa').length);
  assert.ok(checkPasswordPolicy('Rachit.mudaliar-2026', 'rachit.mudaliar@x.lt').length);
  assert.deepStrictEqual(checkPasswordPolicy('Violet-train-sparkle-9'), []);
});
test('attack 9: lockout after repeated wrong passwords, doubling each time', () => {
  const l = createLockout({ maxFails: 3, baseMs: 1000 }); let now = 1_000_000;
  for (let i = 0; i < 3; i++) l.fail('a@x.lt', now);
  assert.ok(l.isLocked('a@x.lt', now) > 0);
  assert.strictEqual(l.isLocked('a@x.lt', now + 1500), 0);
  for (let i = 0; i < 3; i++) l.fail('a@x.lt', now + 1500);
  assert.ok(l.isLocked('a@x.lt', now + 1500 + 1500) > 0);   // second lock lasts 2 s
  l.success('a@x.lt'); assert.strictEqual(l.isLocked('a@x.lt', now + 1500), 0);
});
test('sessions: random token, only its hash is kept, expires, new token on every sign-in', () => {
  const s = createSessionStore({ idleMs: 1000, absoluteMs: 5000 }); const t0 = 1_000;
  const a = s.create('u1', 'student', t0), b = s.create('u1', 'student', t0);
  assert.notStrictEqual(a, b); assert.ok(a.length >= 43);
  assert.deepStrictEqual(s.get(a, t0 + 500), { userId: 'u1', role: 'student' });
  assert.strictEqual(s.get(a, t0 + 5000), null);                    // idle timeout
  assert.strictEqual(s.get('x'.repeat(50)), null); assert.strictEqual(s.get(undefined), null);
  s.destroyAllFor('u1'); assert.strictEqual(s.size(), 0);
  const c = sessionCookie('tok'); assert.match(c, /HttpOnly/); assert.match(c, /Secure/); assert.match(c, /SameSite=Strict/); assert.match(c, /^__Host-/);
  const store = createSessionStore({ maxPerUser: 2 }); for (let i = 0; i < 5; i++) store.create('u', 'student'); assert.strictEqual(store.size(), 2);
});
test('cookies: parser ignores junk', () => {
  assert.deepStrictEqual({ ...parseCookies('a=1; b=2; =x; junk') }, { a: '1', b: '2' });
  assert.strictEqual(Object.getPrototypeOf(parseCookies('__proto__=x')), null);
});

// ---------------------------------------------------------------- cross-site, input, output
test('CSRF: other websites cannot change data', () => {
  const ok = { method: 'POST', headers: { origin: 'https://cohorthub.rachitmudaliar.dev', 'content-type': 'application/json' } };
  const allowed = ['https://cohorthub.rachitmudaliar.dev'];
  assert.ok(checkCsrf(ok, allowed).ok);
  assert.ok(!checkCsrf({ ...ok, headers: { ...ok.headers, origin: 'https://evil.example' } }, allowed).ok);
  assert.ok(!checkCsrf({ ...ok, headers: { 'content-type': 'application/json' } }, allowed).ok);                       // no Origin
  assert.ok(!checkCsrf({ ...ok, headers: { ...ok.headers, 'content-type': 'application/x-www-form-urlencoded' } }, allowed).ok); // HTML form
  assert.ok(!checkCsrf({ ...ok, headers: { ...ok.headers, 'sec-fetch-site': 'cross-site' } }, allowed).ok);
  assert.ok(checkCsrf({ method: 'GET', headers: {} }, allowed).ok);
});
test('attack 5 and 8: validation refuses -1, huge numbers, unknown fields (role) and wrong types', () => {
  const signup = { fullName: { type: 'string', min: 2, max: 80 }, email: { type: 'email' }, password: { type: 'password' } };
  const good = { fullName: 'Rachit M', email: 'A@Stud.Lt', password: 'x'.repeat(12) };
  const r = validate(signup, good); assert.ok(r.ok); assert.strictEqual(r.value.email, 'a@stud.lt');
  assert.ok(!validate(signup, { ...good, role: 'admin' }).ok);                    // attack 8: mass assignment
  assert.ok(!validate(signup, { ...good, isAdmin: true }).ok);
  assert.ok(!validate(signup, { ...good, fullName: 'x\u0000y' }).ok);
  assert.ok(!validate(signup, { ...good, fullName: ['a', 'b'] }).ok);
  assert.ok(!validate(signup, { ...good, email: 'a@b@c.lt' }).ok);
  assert.ok(!validate(signup, JSON.parse('{"__proto__":{"admin":true},"fullName":"Ab","email":"a@b.lt","password":"x"}')).ok);
  assert.ok(!validate(signup, null).ok); assert.ok(!validate(signup, []).ok);
  const qty = { count: { type: 'int', min: 1, max: 10 }, d: { type: 'date' }, t: { type: 'time' }, k: { type: 'enum', values: ['a', 'b'] } };
  assert.ok(validate(qty, { count: 3, d: '2026-11-29', t: '09:30', k: 'a' }).ok);
  for (const bad of [{ count: -1 }, { count: 0 }, { count: 11 }, { count: 1.5 }, { count: '3' }, { count: 1e21 }, { count: NaN }, { count: 3, d: '2026-02-30' }, { count: 3, t: '24:00' }, { count: 3, k: 'c' }])
    assert.ok(!validate(qty, { d: '2026-11-29', t: '09:30', k: 'a', ...bad }).ok, JSON.stringify(bad));
});
test('attack 11: user text is escaped; javascript: links are refused; spreadsheet formulas are neutralised', () => {
  assert.strictEqual(escapeHtml('<script>alert("hi")</script>'), '&lt;script&gt;alert(&quot;hi&quot;)&lt;/script&gt;');
  assert.strictEqual(escapeHtml(`'"><img src=x onerror=alert(1)>`).includes('<'), false);
  assert.strictEqual(safeHref('javascript:alert(1)'), null); assert.strictEqual(safeHref('data:text/html,x'), null); assert.strictEqual(safeHref('JaVaScRiPt:alert(1)'), null);
  assert.strictEqual(safeHref('https://moodle.example/course'), 'https://moodle.example/course');
  assert.strictEqual(csvCell('=HYPERLINK("http://evil")'), `'=HYPERLINK("http://evil")`);
});
test('attack 14: SQL text is just text (rule: queries only use $1, $2 parameters)', () => {
  const fs = require('node:fs'); const path = require('node:path');
  const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? (e.name === 'node_modules' ? [] : walk(path.join(d, e.name))) : [path.join(d, e.name)]);
  for (const f of [...walk(path.join(__dirname, '..', 'server')), ...walk(path.join(__dirname, '..', 'src'))].filter((x) => x.endsWith('.js'))) {
    const src = fs.readFileSync(f, 'utf8');
    assert.ok(!/\.query\(\s*`[^`]*\$\{/.test(src) && !/\.query\([^)]*\+\s*\w/.test(src), `string-built SQL in ${f}`);
    assert.ok(!/\beval\(|new Function\(|child_process/.test(src.replace(/\/\/.*$/gm, '')) || f.includes('security.test'), `dangerous call in ${f}`);
  }
});

// ---------------------------------------------------------------- audit, e-mail, outgoing requests, body
test('attack 8 and FR7.2: audit log detects edited or deleted lines and hides secrets', () => {
  const log = createAuditLog(); log.record('login.failed', { ip: '1.2.3.4', detail: { email: 'a@x.lt', password: 'hunter2', nested: { token: 'abc' } } });
  log.record('account.approved', { actor: 'admin1' }); log.record('timetable.changed', { actor: 'admin1' });
  const e = log.entries(); assert.ok(verifyChain(e).ok);
  assert.strictEqual(e[0].detail.password, '[hidden]'); assert.strictEqual(e[0].detail.nested.token, '[hidden]');
  const edited = structuredClone(e); edited[1].actor = 'someone-else'; assert.deepStrictEqual(verifyChain(edited), { ok: false, line: 2 });
  assert.deepStrictEqual(verifyChain([e[0], e[2]]), { ok: false, line: 2 });                      // deleted line
});
test('audit log file is private and survives restart', () => {
  const fs = require('node:fs'), os = require('node:os'), path = require('node:path');
  const f = path.join(os.tmpdir(), `audit-${process.pid}.log`); t_cleanup(f);
  const a = createAuditLog({ file: f }); a.record('one'); a.record('two');
  const b = createAuditLog({ file: f }); b.record('three');
  assert.ok(verifyChain(b.entries()).ok); assert.strictEqual(b.entries().length, 3);
  assert.strictEqual(fs.statSync(f).mode & 0o077, 0);
  function t_cleanup(file) { process.on('exit', () => { try { fs.unlinkSync(file); } catch {} }); }
});
test('e-mail: only listed university domains, ASCII only, one @', () => {
  const d = ['stud.example.lt'];
  assert.ok(isPermittedEmail('Rachit@Stud.Example.lt', d));
  for (const bad of ['a@gmail.com', 'a@stud.example.lt.evil.com', 'a@evil.com@stud.example.lt', 'a b@stud.example.lt', 'а@stud.example.lt', '"a"@stud.example.lt', 'a@stud.example.lt\n', '<a>@stud.example.lt', '..a@stud.example.lt', ''])
    assert.ok(!isPermittedEmail(bad, d), bad);
  assert.ok(!isPermittedEmail('a@stud.example.lt', []));              // no list configured = nobody
  assert.strictEqual(normalizeEmail('x'.repeat(300) + '@a.lt'), null);
});
test('SSRF: importers cannot be pointed at private or internal addresses', async () => {
  for (const ip of ['127.0.0.1', '10.0.0.5', '169.254.169.254', '172.16.0.1', '192.168.1.1', '0.0.0.0', '100.64.0.1', '::1', 'fd00::1', 'fe80::1', '::ffff:127.0.0.1']) assert.ok(isPrivateIp(ip), ip);
  assert.ok(!isPrivateIp('8.8.8.8')); assert.ok(!isPrivateIp('130.61.214.182'));
  const fake = (addr) => async () => [{ address: addr }];
  for (const u of ['http://example.com/x', 'https://127.0.0.1/', 'https://[::1]/', 'https://localhost/', 'https://user:pw@example.com/', 'https://example.com:8443/', 'file:///etc/passwd', 'ftp://x', 'not a url', 'https://metadata.internal/'])
    await assert.rejects(() => assertPublicUrl(u, { lookup: fake('93.184.216.34') }), u);
  await assert.rejects(() => assertPublicUrl('https://rebind.example/', { lookup: fake('169.254.169.254') }));   // name that points inside
  await assert.rejects(() => assertPublicUrl('https://mixed.example/', { lookup: async () => [{ address: '8.8.8.8' }, { address: '10.0.0.1' }] }));
  assert.ok(await assertPublicUrl('https://moodle.example/calendar/export.php', { lookup: fake('93.184.216.34') }));
});
test('request bodies: size limit, bad JSON, prototype pollution keys', async (t) => {
  const http = require('node:http');
  const srv = http.createServer(async (req, res) => { try { const v = await readJson(req, { maxBytes: 100, timeoutMs: 500 }); res.end(JSON.stringify(v)); } catch (e) { res.statusCode = e.status || 500; res.end(e.message); } });
  await new Promise((r) => srv.listen(0, '127.0.0.1', r)); t.after(() => srv.close());
  const url = `http://127.0.0.1:${srv.address().port}/`;
  assert.strictEqual((await fetch(url, { method: 'POST', body: '{"a":1}' })).status, 200);
  assert.strictEqual((await fetch(url, { method: 'POST', body: '{"a":"' + 'x'.repeat(500) + '"}' })).status, 413);
  assert.strictEqual((await fetch(url, { method: 'POST', body: '{bad' })).status, 400);
  assert.strictEqual((await fetch(url, { method: 'POST', body: '{"__proto__":{"admin":true}}' })).status, 400);
  assert.strictEqual((await fetch(url, { method: 'POST', body: '{"a":{"constructor":{"x":1}}}' })).status, 400);
  assert.ok(hasDangerousKey(JSON.parse('{"a":[{"__proto__":1}]}')));
});
