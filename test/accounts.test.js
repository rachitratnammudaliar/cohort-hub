'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { DatabaseSync } = require('node:sqlite');
const { createServer } = require('../server/server');
const { hashPassword } = require('../server/security/passwords');
const { createAuditLog } = require('../server/security/audit');
const { openStore } = require('../server/store');

const ADMIN_PW = crypto.randomBytes(18).toString('base64url');
const pw = () => crypto.randomBytes(9).toString('base64url');          // random test passwords, never real ones
const CLOCK = Date.parse('2026-11-09T07:24:00Z');

async function boot() {
  const audit = createAuditLog();
  const server = createServer({ log: () => {}, stateDir: null, audit, adminHash: await hashPassword(ADMIN_PW), clock: () => CLOCK });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  const call = async (method, p, body, headers = {}, origin = base) => {
    const res = await fetch(base + p, {
      method,
      headers: { ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}), ...(method !== 'GET' && origin ? { Origin: origin } : {}), ...headers },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
    let json = null; try { json = await res.json(); } catch { /* none */ }
    return { status: res.status, json, headers: res.headers };
  };
  const cookieOf = (r) => ({ Cookie: r.headers.get('set-cookie').split(';')[0] });
  const admin = async () => cookieOf(await call('POST', '/api/admin/login', { password: ADMIN_PW }));
  // sign up, approve as admin, sign in: returns the cookie and id
  const makeUser = async (role, courses = [], name = 'Test Person') => {
    const email = `u${crypto.randomBytes(4).toString('hex')}@example.test`, password = pw();
    assert.equal((await call('POST', '/api/account/request', { name, email, password, role })).status, 200);
    const a = await admin();
    const id = (await call('GET', '/api/admin/users', undefined, a)).json.users.find((u) => u.email === email).id;
    assert.equal((await call('POST', `/api/admin/users/${id}/approve`, role === 'lecturer' ? { courses } : {}, a)).status, 200);
    const li = await call('POST', '/api/login', { email, password });
    assert.equal(li.status, 200);
    return { id, email, password, cookie: cookieOf(li), admin: a };
  };
  return { server, call, admin, makeUser, audit, base };
}

test('accounts: request, wait for approval, then sign in (FR1.1, FR1.2, FR1.4)', async (t) => {
  const { server, call, admin } = await boot(); t.after(() => server.close());
  const email = 'rita@example.test', password = pw();
  assert.equal((await call('POST', '/api/account/request', { name: 'Rita', email, password, role: 'student' })).status, 200);
  const early = await call('POST', '/api/login', { email, password });
  assert.equal(early.status, 403);                                           // correct password, not approved yet
  assert.equal(early.headers.get('set-cookie'), null);
  const a = await admin();
  const list = (await call('GET', '/api/admin/users', undefined, a)).json.users;
  assert.equal(list[0].status, 'pending');
  assert.equal(JSON.stringify(list).includes('scrypt'), false);               // the password hash never leaves the server
  await call('POST', `/api/admin/users/${list[0].id}/approve`, {}, a);
  const ok = await call('POST', '/api/login', { email, password });
  assert.equal(ok.status, 200);
  const me = await call('GET', '/api/me', undefined, { Cookie: ok.headers.get('set-cookie').split(';')[0] });
  assert.deepEqual([me.json.role, me.json.name], ['student', 'Rita']);
});

test('accounts: the same answer for a new and an already used e-mail; weak passwords and extra fields are refused', async (t) => {
  const { server, call } = await boot(); t.after(() => server.close());
  const body = { name: 'Rita', email: 'rita@example.test', password: pw(), role: 'student' };
  const first = await call('POST', '/api/account/request', body);
  const again = await call('POST', '/api/account/request', body);
  assert.deepEqual([first.status, first.json], [again.status, again.json]);
  assert.equal((await call('POST', '/api/account/request', { ...body, email: 'b@example.test', password: '123456' })).status, 400);
  assert.equal((await call('POST', '/api/account/request', { ...body, email: 'c@example.test', status: 'active' })).status, 400);   // cannot choose own status
  assert.equal((await call('POST', '/api/account/request', { ...body, email: 'd@example.test', role: 'admin' })).status, 400);        // cannot ask to be admin
  assert.equal((await call('POST', '/api/account/request', { ...body, email: 'e@example.test' }, {}, 'https://evil.example')).status, 403);   // CSRF
});

test('accounts: wrong passwords look the same for known and unknown e-mails, and lock after 5', async (t) => {
  const { server, call, makeUser } = await boot(); t.after(() => server.close());
  const u = await makeUser('student');
  const wrong = await call('POST', '/api/login', { email: u.email, password: 'not-the-password' });
  const unknown = await call('POST', '/api/login', { email: 'nobody@example.test', password: 'not-the-password' });
  assert.deepEqual([wrong.status, wrong.json], [unknown.status, unknown.json]);
  for (let i = 0; i < 4; i++) await call('POST', '/api/login', { email: u.email, password: 'bad' + i });
  const locked = await call('POST', '/api/login', { email: u.email, password: u.password });   // even the right password waits
  assert.equal(locked.status, 429);
});

test('accounts: a student cannot use admin or lecturer pages, and every refusal is logged (FR1.5)', async (t) => {
  const { server, call, makeUser, audit } = await boot(); t.after(() => server.close());
  const s = await makeUser('student');
  assert.equal((await call('GET', '/api/admin/users', undefined, s.cookie)).status, 403);
  assert.equal((await call('POST', '/api/admin/assignments', { course: 'Mathematics', title: 'x', due: '2026-12-01' }, s.cookie)).status, 403);
  assert.equal((await call('POST', '/api/lecturer/assignments', { course: 'Mathematics', title: 'x', due: '2026-12-01' }, s.cookie)).status, 403);
  assert.equal((await call('GET', '/api/lecturer/mine')).status, 401);                       // not signed in at all
  assert.ok(audit.entries().filter((e) => e.event === 'access.denied').length >= 3);
});

test('accounts: a lecturer can change only their own courses (FR3.1, FR4.1)', async (t) => {
  const { server, call, makeUser, admin, audit } = await boot(); t.after(() => server.close());
  const l = await makeUser('lecturer', ['Mathematics'], 'Buzienė Z.');
  const mine = await call('POST', '/api/lecturer/assignments', { course: 'Mathematics', title: 'Colloquium', due: '2026-12-10' }, l.cookie);
  assert.equal(mine.status, 200);
  const other = await call('POST', '/api/lecturer/assignments', { course: 'Programming Java', title: 'Nope', due: '2026-12-10' }, l.cookie);
  assert.equal(other.status, 403);
  assert.equal((await call('POST', '/api/lecturer/announcements', { course: 'Programming Java', title: 'x', body: 'y' }, l.cookie)).status, 403);
  const ann = await call('POST', '/api/lecturer/announcements', { course: 'Mathematics', title: 'Room', body: 'Bring a calculator' }, l.cookie);
  assert.equal(ann.status, 200);
  const news = (await call('GET', '/api/overview', undefined, await admin())).json.announcements[0];
  assert.deepEqual([news.course, news.author], ['Mathematics', 'Buzienė Z.']);
  // an admin-made item for another course cannot be removed by this lecturer
  const a = await admin();
  const foreign = (await call('POST', '/api/admin/assignments', { course: 'Programming Java', title: 'Self study', due: '2026-12-16' }, a)).json.id;
  assert.equal((await call('DELETE', `/api/lecturer/assignments/${foreign}`, {}, l.cookie)).status, 403);
  assert.equal((await call('DELETE', `/api/lecturer/assignments/${mine.json.id}`, {}, l.cookie)).status, 200);
  assert.ok(audit.entries().some((e) => e.event === 'access.denied' && e.detail.needs === 'own course'));
  assert.equal((await call('GET', '/api/lecturer/mine', undefined, l.cookie)).json.assignments.length, 0);
});

test('accounts: approving a lecturer needs at least one course; unknown courses are refused', async (t) => {
  const { server, call, admin } = await boot(); t.after(() => server.close());
  await call('POST', '/api/account/request', { name: 'Lect', email: 'l@example.test', password: pw(), role: 'lecturer' });
  const a = await admin();
  const id = (await call('GET', '/api/admin/users', undefined, a)).json.users[0].id;
  assert.equal((await call('POST', `/api/admin/users/${id}/approve`, {}, a)).status, 400);
  assert.equal((await call('POST', `/api/admin/users/${id}/approve`, { courses: ['Made Up Course'] }, a)).status, 400);
  assert.equal((await call('POST', `/api/admin/users/${id}/approve`, { courses: ['Mathematics'] }, a)).status, 200);
});

test('accounts: students mark deadlines as done, and only students (FR3.4)', async (t) => {
  const { server, call, makeUser, admin } = await boot(); t.after(() => server.close());
  const a = await admin();
  const as = (await call('POST', '/api/admin/assignments', { course: 'Mathematics', title: 'AS1', due: '2026-12-01' }, a)).json.id;
  const s = await makeUser('student');
  assert.equal((await call('POST', '/api/me/done', { assignmentId: as, done: true }, s.cookie)).status, 200);
  assert.deepEqual((await call('GET', '/api/me', undefined, s.cookie)).json.done, [as]);
  assert.equal((await call('POST', '/api/me/done', { assignmentId: as, done: false }, s.cookie)).status, 200);
  assert.deepEqual((await call('GET', '/api/me', undefined, s.cookie)).json.done, []);
  assert.equal((await call('POST', '/api/me/done', { assignmentId: 99999, done: true }, s.cookie)).status, 404);
  assert.equal((await call('POST', '/api/me/done', { assignmentId: as, done: true })).status, 401);
  const l = await makeUser('lecturer', ['Mathematics']);
  assert.equal((await call('POST', '/api/me/done', { assignmentId: as, done: true }, l.cookie)).status, 403);
  // one student's marks are not visible to another
  const s2 = await makeUser('student');
  await call('POST', '/api/me/done', { assignmentId: as, done: true }, s.cookie);
  assert.deepEqual((await call('GET', '/api/me', undefined, s2.cookie)).json.done, []);
});

test('accounts: disabling or deleting an account ends its access at once', async (t) => {
  const { server, call, makeUser } = await boot(); t.after(() => server.close());
  const s = await makeUser('student');
  assert.equal((await call('GET', '/api/me', undefined, s.cookie)).json.role, 'student');
  assert.equal((await call('POST', `/api/admin/users/${s.id}/disable`, {}, s.admin)).status, 200);
  assert.equal((await call('GET', '/api/me', undefined, s.cookie)).json.role, null);          // the old cookie no longer works
  const again = await call('POST', '/api/login', { email: s.email, password: s.password });
  assert.equal(again.status, 403);
  assert.equal((await call('DELETE', `/api/admin/users/${s.id}`, {}, s.admin)).status, 200);
  assert.equal((await call('POST', '/api/login', { email: s.email, password: s.password })).status, 401);
});

test('accounts: an older database gets the new columns without losing data', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ch-mig-'));
  const old = new DatabaseSync(path.join(dir, 'cohort-hub.sqlite'));
  old.exec(`CREATE TABLE assignments (id INTEGER PRIMARY KEY AUTOINCREMENT, course TEXT NOT NULL, title TEXT NOT NULL, due TEXT NOT NULL, note TEXT, at TEXT NOT NULL);
    CREATE TABLE announcements (id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, body TEXT NOT NULL, at TEXT NOT NULL);
    INSERT INTO assignments (course, title, due, at) VALUES ('Mathematics', 'Old one', '2026-12-01', 'x');
    INSERT INTO announcements (title, body, at) VALUES ('Old news', 'body', 'x');`);
  old.close();
  const s = openStore(dir);
  assert.equal(s.listAssignments()[0].title, 'Old one');
  assert.equal(s.listAnnouncements()[0].author, null);
  assert.ok(s.addAssignment({ course: 'Mathematics', title: 'New', due: '2026-12-02', createdBy: 1 }));
  s.close();
  fs.rmSync(dir, { recursive: true, force: true });
});

test('privacy notice is public and has both languages', async (t) => {
  const { server, base } = await boot(); t.after(() => server.close());
  const res = await fetch(base + '/privacy');
  const html = await res.text();
  assert.equal(res.status, 200);
  assert.ok(html.includes('<h1>Privacy</h1>') && html.includes('Privatumas'));
});
