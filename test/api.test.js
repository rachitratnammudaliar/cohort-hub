'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('../server/server');
const { hashPassword } = require('../server/security/passwords');
const { verifyChain } = require('../server/security/audit');
const { createAuditLog } = require('../server/security/audit');

const PASSWORD = require('node:crypto').randomBytes(18).toString('base64url');   // a new random password for every test run
// 2026-11-09 is a Monday; the fake clock is 09:24 Vilnius time (07:24 UTC).
const CLOCK = Date.parse('2026-11-09T07:24:00Z');

async function boot(extra = {}) {
  const audit = createAuditLog();
  const server = createServer({ log: () => {}, stateDir: null, audit, adminHash: await hashPassword(PASSWORD), clock: () => CLOCK, ...extra });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const origin = base;
  let adminCookie = null;
  const READS = /^\/api\/(overview|day|week|lessons)\b/;
  const call = async (method, path, body, headers = {}) => {
    // reading the timetable needs a session now: tests sign in as admin unless they pass their own Cookie ('' = nobody)
    if (method === 'GET' && READS.test(path) && headers.Cookie === undefined) {
      if (!adminCookie) { const lr = await fetch(base + '/api/admin/login', { method: 'POST', headers: { 'Content-Type': 'application/json', Origin: origin }, body: JSON.stringify({ password: PASSWORD }) }); adminCookie = lr.headers.get('set-cookie').split(';')[0]; }
      headers = { ...headers, Cookie: adminCookie };
    }
    const res = await fetch(base + path, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' ? { Origin: origin } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let json = null; try { json = await res.json(); } catch { /* no body */ }
    return { status: res.status, json, headers: res.headers };
  };
  const login = async () => {
    const r = await call('POST', '/api/admin/login', { password: PASSWORD });
    return { Cookie: r.headers.get('set-cookie').split(';')[0] };
  };
  return { server, call, login, audit };
}

test('API: public overview shows today\'s lessons with rooms, and the lesson to focus on', async (t) => {
  const { server, call } = await boot(); t.after(() => server.close());
  const r = await call('GET', '/api/overview');
  assert.equal(r.status, 200);
  assert.equal(r.json.now.date, '2026-11-09');
  assert.deepEqual(r.json.today.map((o) => `${o.start} ${o.course} ${o.room}`),
    ['09:00 Professional English PR20 3-45', '12:40 Software Systems Engineering PR20 3-2']);
  assert.equal(r.json.focus.kind, 'now');                       // 09:24 is inside the 09:00-11:35 lesson
  assert.equal(r.json.focus.item.course, 'Professional English');
});

test('API: week, day and lessons; invalid dates are refused', async (t) => {
  const { server, call } = await boot(); t.after(() => server.close());
  assert.equal((await call('GET', '/api/week?date=2026-11-11')).json.monday, '2026-11-09');
  assert.equal((await call('GET', '/api/day?date=2026-11-13')).json.items.length, 0);
  assert.equal((await call('GET', '/api/day?date=9-Nov')).status, 400);
  assert.equal((await call('GET', '/api/day?date=2026-02-31')).status, 400);
  assert.equal((await call('GET', '/api/lessons')).json.lessons.length, 6);
});

test('API: changing data without signing in is refused (401) and nothing is stored', async (t) => {
  const { server, call } = await boot(); t.after(() => server.close());
  const body = { templateId: 'eng-mon', date: '2026-11-09', action: 'cancel', note: 'x' };
  assert.equal((await call('POST', '/api/admin/exceptions', body)).status, 401);
  assert.equal((await call('POST', '/api/admin/assignments', { course: 'Mathematics', title: 'x', due: '2026-12-01' })).status, 401);
  assert.equal((await call('GET', '/api/admin/changes')).status, 401);
  assert.equal((await call('GET', '/api/overview')).json.today[0].status, 'normal');
});

test('API: sign-in, wrong password, lockout after five failures', async (t) => {
  const { server, call } = await boot(); t.after(() => server.close());
  assert.equal((await call('POST', '/api/admin/login', { password: 'nope' })).status, 401);
  const ok = await call('POST', '/api/admin/login', { password: PASSWORD });
  assert.equal(ok.status, 200);
  const cookie = ok.headers.get('set-cookie');
  assert.match(cookie, /^__Host-session=/); assert.match(cookie, /HttpOnly/); assert.match(cookie, /Secure/); assert.match(cookie, /SameSite=Strict/);
  for (let i = 0; i < 4; i++) await call('POST', '/api/admin/login', { password: 'bad' + i });
  const locked = await call('POST', '/api/admin/login', { password: PASSWORD });
  assert.equal(locked.status, 429);                                   // even the right password is refused while locked
  assert.ok(Number(locked.headers.get('retry-after')) > 0);
});

test('API: not set up yet -> 503, never a default password', async (t) => {
  const { server, call } = await boot({ adminHash: '' }); t.after(() => server.close());
  assert.equal((await call('POST', '/api/admin/login', { password: PASSWORD })).status, 503);
});

test('API: admin records a room change and a cancellation; students see them at once (FR2.3)', async (t) => {
  const { server, call, login } = await boot(); t.after(() => server.close());
  const h = await login();
  const move = await call('POST', '/api/admin/exceptions', { templateId: 'sse-mon', date: '2026-11-09', action: 'move', room: 'PR20 3-10', note: 'Room change' }, h);
  assert.equal(move.status, 200);
  await call('POST', '/api/admin/exceptions', { templateId: 'eng-mon', date: '2026-11-09', action: 'cancel', note: 'Lecturer ill' }, h);
  const o = (await call('GET', '/api/overview')).json;
  const [eng, sse] = o.today;
  assert.deepEqual([eng.status, eng.note], ['cancelled', 'Lecturer ill']);
  assert.deepEqual([sse.status, sse.room, sse.was.room, sse.note], ['changed', 'PR20 3-10', 'PR20 3-2', 'Room change']);
  assert.ok(sse.updated);                                             // last-update time (FR2.6)
  assert.equal(o.focus.item.course, 'Software Systems Engineering');  // cancelled lesson is skipped
  // saving again replaces the earlier change
  await call('POST', '/api/admin/exceptions', { templateId: 'sse-mon', date: '2026-11-09', action: 'move', room: 'PR20 3-11', note: 'Fixed' }, h);
  assert.equal((await call('GET', '/api/day?date=2026-11-09')).json.items[1].room, 'PR20 3-11');
  // removing the change restores the timetable
  const list = (await call('GET', '/api/admin/changes', undefined, h)).json.exceptions;
  assert.equal(list.length, 2);
  for (const e of list) assert.equal((await call('DELETE', `/api/admin/exceptions/${e.id}`, {}, h)).status, 200);
  assert.equal((await call('GET', '/api/day?date=2026-11-09')).json.items[0].status, 'normal');
});

test('API: strict validation (unknown fields, wrong weekday, missing reason, missing room, bad enum)', async (t) => {
  const { server, call, login } = await boot(); t.after(() => server.close());
  const h = await login();
  const post = (b) => call('POST', '/api/admin/exceptions', b, h);
  const good = { templateId: 'eng-mon', date: '2026-11-09', action: 'cancel', note: 'x' };
  assert.equal((await post({ ...good, role: 'admin' })).status, 400);             // mass assignment
  assert.equal((await post({ ...good, date: '2026-11-10' })).status, 400);        // Tuesday: English is on Monday
  assert.equal((await post({ ...good, note: '' })).status, 400);                  // reason is required
  assert.equal((await post({ ...good, action: 'move' })).status, 400);            // a room change needs a room
  assert.equal((await post({ ...good, templateId: "x'; DROP TABLE exceptions;--" })).status, 400);
  assert.equal((await post({ ...good, date: '2030-01-07' })).status, 400);        // too far away
  assert.equal((await call('POST', '/api/admin/exceptions', JSON.parse('{"__proto__":{"a":1},"templateId":"eng-mon"}'), h)).status, 400);
  assert.equal((await post(good)).status, 200);
});

test('API: cross-site requests are refused (wrong Origin, non-JSON body, missing Origin)', async (t) => {
  const { server, call, login } = await boot(); t.after(() => server.close());
  const h = await login();
  const body = { course: 'Mathematics', title: 'Homework', due: '2026-12-01' };
  assert.equal((await call('POST', '/api/admin/assignments', body, { ...h, Origin: 'https://evil.example' })).status, 403);
  const noOrigin = await fetch(server.address ? `http://127.0.0.1:${server.address().port}/api/admin/assignments` : '', { method: 'POST', headers: { ...h, 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  assert.equal(noOrigin.status, 403);
  const form = await fetch(`http://127.0.0.1:${server.address().port}/api/admin/assignments`, { method: 'POST', headers: { ...h, Origin: `http://127.0.0.1:${server.address().port}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'course=Mathematics' });
  assert.equal(form.status, 403);
  assert.equal((await call('GET', '/api/overview')).json.assignments.length, 0);
});

test('API: deadlines and announcements (FR3.1, FR4.1); text is stored as text, never as HTML', async (t) => {
  const { server, call, login } = await boot(); t.after(() => server.close());
  const h = await login();
  assert.equal((await call('POST', '/api/admin/assignments', { course: 'Mathematics', title: 'Homework 5', due: '2026-11-20', note: 'Chapter 4' }, h)).status, 200);
  assert.equal((await call('POST', '/api/admin/assignments', { course: 'Mathematics', title: 'Old one', due: '2026-11-01' }, h)).status, 200);
  assert.equal((await call('POST', '/api/admin/assignments', { course: 'Chess', title: 'x', due: '2026-11-20' }, h)).status, 400);
  assert.equal((await call('POST', '/api/admin/announcements', { title: '<img src=x onerror=alert(1)>', body: 'Hello' }, h)).status, 200);
  const o = (await call('GET', '/api/overview')).json;
  assert.deepEqual(o.assignments.map((a) => a.title), ['Homework 5']);          // past deadlines are not shown
  assert.equal(o.announcements[0].title, '<img src=x onerror=alert(1)>');       // the page shows it with textContent
});

test('API: every change and sign-in is in the tamper-evident audit log, without the password', async (t) => {
  const { server, call, login, audit } = await boot(); t.after(() => server.close());
  await call('POST', '/api/admin/login', { password: 'wrong' });
  const h = await login();
  await call('POST', '/api/admin/announcements', { title: 'Hi', body: 'There' }, h);
  const events = audit.entries().map((e) => e.event);
  assert.deepEqual(events, ['login.failed', 'login.ok', 'announcement.add']);
  assert.ok(verifyChain(audit.entries()).ok);
  assert.ok(!JSON.stringify(audit.entries()).includes(PASSWORD));
});

test('API: sign out ends the session', async (t) => {
  const { server, call, login } = await boot(); t.after(() => server.close());
  const h = await login();
  assert.equal((await call('GET', '/api/admin/session', undefined, h)).json.admin, true);
  await call('POST', '/api/admin/logout', {}, h);
  assert.equal((await call('GET', '/api/admin/session', undefined, h)).json.admin, false);
  assert.equal((await call('GET', '/api/admin/changes', undefined, h)).status, 401);
});

test('API: the timetable is private: no session, no data', async (t) => {
  const { server, call, login } = await boot(); t.after(() => server.close());
  for (const p of ['/api/overview', '/api/week', '/api/day?date=2026-11-09', '/api/lessons']) {
    const r = await call('GET', p, undefined, { Cookie: '' });
    assert.equal(r.status, 401, p);
    assert.equal(JSON.stringify(r.json).includes('Professional English'), false);
  }
  assert.equal((await call('GET', '/api/health')).status, 200);       // the health check stays open for the deploy script
  const admin = await login();
  assert.equal((await call('GET', '/api/overview', undefined, admin)).status, 200);
});

test('API: /api/admin/data is for the admin only and holds no password hashes', async (t) => {
  const { server, call, login } = await boot(); t.after(() => server.close());
  assert.equal((await call('GET', '/api/admin/data', undefined, { Cookie: '' })).status, 401);
  const r = await call('GET', '/api/admin/data', undefined, await login());
  assert.equal(r.status, 200);
  assert.ok(Array.isArray(r.json.users) && Array.isArray(r.json.audit) && r.json.counts);
  assert.equal(JSON.stringify(r.json).includes('hash'), false);
  assert.equal(JSON.stringify(r.json).includes('$scrypt'), false);
});

test('Pages: /data is served, and shows nothing before the admin signs in', async (t) => {
  const { server } = await boot(); t.after(() => server.close());
  const base = `http://127.0.0.1:${server.address().port}`;
  const page = await fetch(base + '/data');
  assert.equal(page.status, 200);
  const html = await page.text();
  assert.ok(html.includes('/data.js') && html.includes('noindex'));
  assert.equal((await fetch(base + '/data.js')).status, 200);
});

test('Test mode: 30 minutes of made-up data, no real names, read-only', async (t) => {
  const { server, call, login } = await boot(); t.after(() => server.close());
  const start = await call('POST', '/api/demo/start', {});
  assert.equal(start.status, 200);
  const demo = { Cookie: start.headers.get('set-cookie').split(';')[0] };
  assert.match(start.headers.get('set-cookie'), /Max-Age=1800/);
  const o = (await call('GET', '/api/overview', undefined, demo)).json;
  const all = JSON.stringify([o, (await call('GET', '/api/week', undefined, demo)).json, (await call('GET', '/api/lessons', undefined, demo)).json]);
  for (const real of ['Professional English', 'Adomavi', 'PR20', 'Lukšait', 'Mathematics', 'Software Systems']) assert.equal(all.includes(real), false, real);
  assert.ok(all.includes('Sample course 1'));
  assert.equal((await call('GET', '/api/me', undefined, demo)).json.role, 'demo');
  // it cannot reach anything else
  assert.equal((await call('GET', '/api/admin/data', undefined, demo)).status, 403);
  assert.equal((await call('POST', '/api/admin/assignments', { course: 'Sample course 1', title: 'x', due: '2026-12-01' }, demo)).status, 403);
  assert.equal((await call('POST', '/api/me/done', { assignmentId: 1, done: true }, demo)).status, 403);
  assert.equal((await call('GET', '/api/lecturer/mine', undefined, demo)).status, 403);
  // real data is untouched and still private
  assert.equal((await call('GET', '/api/overview', undefined, { Cookie: '' })).status, 401);
  assert.ok(JSON.stringify((await call('GET', '/api/overview', undefined, await login())).json).includes('Professional English'));
});

test('Test mode ends after 30 minutes', async (t) => {
  let now = CLOCK;
  const { server, call } = await boot({ clock: () => now }); t.after(() => server.close());
  const start = await call('POST', '/api/demo/start', {});
  const demo = { Cookie: start.headers.get('set-cookie').split(';')[0] };
  now += 20 * 60 * 1000; assert.equal((await call('GET', '/api/overview', undefined, demo)).status, 200);
  now += 31 * 60 * 1000; assert.equal((await call('GET', '/api/overview', undefined, demo)).status, 401);
});
