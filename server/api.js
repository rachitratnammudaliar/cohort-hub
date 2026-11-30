'use strict';
// The /api routes. Everything except /api/health needs a signed-in, approved account (student, lecturer or admin).
// Changing anything needs the admin session, a matching Origin, a JSON body and a valid schema.
const tt = require('../src/core/timetable');
const { localParts } = require('../src/core/ics');
const { slotOf } = tt;
const { validate } = require('./security/validate');
const { readJson } = require('./security/body');
const { checkCsrf } = require('./security/csrf');
const { verifyPassword, hashPassword, checkPasswordPolicy } = require('./security/passwords');
const { buildDemo } = require('./demo');
const { parseCookies, sessionCookie, clearCookie, COOKIE } = require('./security/sessions');

const TZ = 'Europe/Vilnius';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^\d{1,9}$/;

class HttpError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}

function createApi({ store, template, adminHash, sessions, audit, loginLimiter, signupLimiter, lockout, isAllowedOrigin, clock = Date.now }) {
  const courseNames = [...new Set(template.template.map((t) => t.course))];
  const templateIds = template.template.map((t) => t.id);
  const lessons = template.template.map((t) => ({ id: t.id, course: t.course, lecturer: t.lecturer, day: t.day, ...slotOf(t), room: t.room }));

  const data = () => ({ ...template, exceptions: store.listExceptions(), extras: [], updatedAt: store.updatedAt() });
  const nowParts = () => localParts(clock(), TZ);
  const dateParam = (url, name = 'date') => {
    const v = url.searchParams.get(name);
    if (v === null) return nowParts().date;
    if (!DATE.test(v)) throw new HttpError(400, 'Invalid date');
    try { tt.isoWeekday(v); } catch { throw new HttpError(400, 'Invalid date'); }
    return v;
  };
  const ok = (body, extra = {}) => ({ status: 200, body, ...extra });
  const must = (schema, input) => {
    const r = validate(schema, input);
    if (!r.ok) throw new HttpError(400, 'Check the form', r.errors);
    return r.value;
  };
  const adminOnly = (req, ip) => {
    const s = sessions.get(parseCookies(req.headers.cookie)[COOKIE], clock());
    if (!s) throw new HttpError(401, 'Sign in required');
    if (s.role !== 'admin') { audit.record('access.denied', { actor: `user:${String(s.userId).slice(1)}`, ip, detail: { path: req.url.split('?')[0].slice(0, 80), needs: 'admin' } }); throw new HttpError(403, 'Not allowed for your account'); }
    return s;
  };
  // ----- who is asking: admin, an approved student or lecturer, or nobody -----
  const whoIs = (req) => {
    const s = sessions.get(parseCookies(req.headers.cookie)[COOKIE], clock());
    if (!s) return null;
    if (s.role === 'admin') return { role: 'admin', id: 'admin', actor: 'admin' };
    if (s.role === 'demo') return { role: 'demo', id: 'demo', name: 'Test mode', actor: 'demo' };
    const u = /^u(\d{1,9})$/.test(String(s.userId)) ? store.userById(Number(String(s.userId).slice(1))) : null;
    if (!u || u.status !== 'active' || u.role !== s.role) return null;     // disabled or removed accounts lose access at once
    return { role: u.role, id: u.id, name: u.name, courses: u.courses, actor: `user:${u.id}` };
  };
  const require_ = (req, role, ip) => {
    const w = whoIs(req);
    if (!w) throw new HttpError(401, 'Sign in required');
    if (w.role !== role) { audit.record('access.denied', { actor: w.actor, ip, detail: { path: req.url.split('?')[0].slice(0, 80), needs: role } }); throw new HttpError(403, 'Not allowed for your account'); }
    return w;
  };
  const csrf = (req) => {
    const c = checkCsrf(req, { includes: (o) => isAllowedOrigin(o) });
    if (!c.ok) throw new HttpError(403, 'Request refused');
  };

  async function handle(req, url, ip) {
    const p = url.pathname;
    const m = req.method;
    const ctx = { actor: 'admin', ip };

    // ---------- reads: any signed-in, approved account (test mode gets made-up sample data) ----------
    if (m === 'GET' && (p === '/api/overview' || p === '/api/day' || p === '/api/week' || p === '/api/lessons')) {
      const w = whoIs(req);
      if (!w) throw new HttpError(401, 'Sign in required');
      const demo = w.role === 'demo' ? buildDemo(template, nowParts().date, tt) : null;
      const d = demo ? demo.data : data();
      if (p === '/api/overview') {
        const { date, time } = nowParts();
        const items = tt.resolveDay(d, date);
        const current = items.find((o) => o.status !== 'cancelled' && o.start <= time && time < o.end);
        const focus = current ? { kind: 'now', item: current } : (() => { const n = tt.nextUp(d, date, time); return n ? { kind: 'next', item: n } : null; })();
        return ok({
          now: { date, time, ms: clock(), tz: TZ },
          today: items,
          focus,
          assignments: (demo ? demo.assignments : store.listAssignments()).filter((a) => a.due >= date).slice(0, 30),
          announcements: demo ? demo.announcements : store.listAnnouncements(5),
          updated: demo ? demo.updated : store.updatedAt(),
        }, { cache: true });
      }
      if (p === '/api/day') return ok({ date: dateParam(url), items: tt.resolveDay(d, dateParam(url)) }, { cache: true });
      if (p === '/api/week') return ok(tt.resolveWeek(d, dateParam(url)), { cache: true });
      return ok(demo ? { lessons: demo.lessons, courses: demo.courses } : { lessons, courses: courseNames }, { cache: true });
    }

    // ---------- test mode: 30 minutes of sample data, no sign-in, nothing real ----------
    if (p === '/api/demo/start' && m === 'POST') {
      csrf(req);
      const rl = loginLimiter.check(ip);
      if (!rl.allowed) throw Object.assign(new HttpError(429, 'Too many attempts'), { retryAfter: rl.retryAfter });
      await readJson(req, { maxBytes: 64 });
      const token = sessions.create('demo', 'demo', clock(), 30 * 60 * 1000);
      audit.record('demo.start', { actor: 'demo', ip });
      return ok({ role: 'demo', minutes: 30 }, { headers: { 'Set-Cookie': sessionCookie(token, 30 * 60) } });
    }

    // ---------- admin sign-in ----------
    if (p === '/api/admin/session' && m === 'GET') {
      const s = sessions.get(parseCookies(req.headers.cookie)[COOKIE], clock());
      return ok({ admin: !!(s && s.role === 'admin') });
    }
    if (p === '/api/admin/login' && m === 'POST') {
      csrf(req);
      const rl = loginLimiter.check(ip);
      if (!rl.allowed) throw Object.assign(new HttpError(429, 'Too many attempts'), { retryAfter: rl.retryAfter });
      const wait = Math.max(lockout.isLocked(`ip:${ip}`), lockout.isLocked('admin'));
      if (wait) { audit.record('login.locked', { ip }); throw Object.assign(new HttpError(429, 'Too many wrong passwords. Try again later.'), { retryAfter: wait }); }
      const body = must({ password: { type: 'password' } }, await readJson(req, { maxBytes: 2048 }));
      if (!adminHash) throw new HttpError(503, 'Admin sign-in is not set up on the server yet');
      const good = await verifyPassword(body.password, adminHash);
      if (!good) {
        lockout.fail(`ip:${ip}`); lockout.fail('admin');
        audit.record('login.failed', { ip });
        throw new HttpError(401, 'Wrong password');
      }
      lockout.success(`ip:${ip}`);
      const token = sessions.create('admin', 'admin', clock());
      audit.record('login.ok', ctx);
      return ok({ admin: true }, { headers: { 'Set-Cookie': sessionCookie(token) } });
    }
    if (p === '/api/admin/logout' && m === 'POST') {
      csrf(req);
      sessions.destroy(parseCookies(req.headers.cookie)[COOKIE]);
      audit.record('logout', ctx);
      return ok({ admin: false }, { headers: { 'Set-Cookie': clearCookie() } });
    }


    // ---------- accounts: request, sign in, sign out, me ----------
    if (p === '/api/account/request' && m === 'POST') {
      csrf(req);
      const rl = signupLimiter.check(ip);
      if (!rl.allowed) throw Object.assign(new HttpError(429, 'Too many requests. Try again later.'), { retryAfter: rl.retryAfter });
      const v = must({
        name: { type: 'string', min: 2, max: 60 },
        email: { type: 'email' },
        password: { type: 'password' },
        role: { type: 'enum', values: ['student', 'lecturer'] },
      }, await readJson(req, { maxBytes: 4096 }));
      const problems = checkPasswordPolicy(v.password, v.email);
      if (problems.length) throw new HttpError(400, 'Check the form', problems);
      if (store.countPending() >= 100) throw new HttpError(429, 'Too many waiting requests. Ask the class rep.');
      const id = store.createUser({ email: v.email, name: v.name, role: v.role, hash: await hashPassword(v.password) });
      audit.record(id ? 'account.request' : 'account.request.duplicate', { actor: id ? `user:${id}` : null, ip, detail: { role: v.role } });
      return ok({ ok: true });   // the same answer whether or not the address was already registered
    }
    if (p === '/api/login' && m === 'POST') {
      csrf(req);
      const rl = loginLimiter.check(ip);
      if (!rl.allowed) throw Object.assign(new HttpError(429, 'Too many attempts'), { retryAfter: rl.retryAfter });
      const v = must({ email: { type: 'email' }, password: { type: 'password' } }, await readJson(req, { maxBytes: 2048 }));
      const keys = [`ip:${ip}`, `acct:${v.email}`];
      const wait = Math.max(...keys.map((k) => lockout.isLocked(k)));
      if (wait) { audit.record('login.locked', { ip }); throw Object.assign(new HttpError(429, 'Too many wrong passwords. Try again later.'), { retryAfter: wait }); }
      const u = store.userByEmail(v.email);
      const good = await verifyPassword(v.password, u && u.hash);
      if (!good) { keys.forEach((k) => lockout.fail(k)); audit.record('login.failed', { ip }); throw new HttpError(401, 'Wrong e-mail or password'); }
      if (u.status === 'pending') { audit.record('login.pending', { actor: `user:${u.id}`, ip }); throw new HttpError(403, 'Your request is waiting for approval'); }
      if (u.status !== 'active') { audit.record('login.denied', { actor: `user:${u.id}`, ip, detail: { status: u.status } }); throw new HttpError(403, 'Access denied'); }
      keys.forEach((k) => lockout.success(k));
      const token = sessions.create(`u${u.id}`, u.role, clock());
      audit.record('login.ok', { actor: `user:${u.id}`, ip });
      return ok({ role: u.role, name: u.name }, { headers: { 'Set-Cookie': sessionCookie(token) } });
    }
    if (p === '/api/logout' && m === 'POST') {
      csrf(req);
      const w = whoIs(req);
      sessions.destroy(parseCookies(req.headers.cookie)[COOKIE]);
      if (w) audit.record('logout', { actor: w.actor, ip });
      return ok({ ok: true }, { headers: { 'Set-Cookie': clearCookie() } });
    }
    if (p === '/api/me' && m === 'GET') {
      const w = whoIs(req);
      if (!w) return ok({ role: null });
      return ok({ role: w.role, name: w.name || null, courses: w.courses || [], done: w.role === 'student' ? store.listDone(w.id) : [] });
    }
    if (p === '/api/me/done' && m === 'POST') {
      csrf(req);
      const w = require_(req, 'student', ip);
      const v = must({ assignmentId: { type: 'int', min: 1 }, done: { type: 'bool' } }, await readJson(req, { maxBytes: 512 }));
      if (!store.getAssignment(v.assignmentId)) throw new HttpError(404, 'Not found');
      store.setDone(w.id, v.assignmentId, v.done);
      return ok({ ok: true });
    }

    // ---------- lecturer: only their own courses (FR3.1, FR4.1) ----------
    if (p.startsWith('/api/lecturer/')) {
      const w = require_(req, 'lecturer', ip);
      const ownCourse = (c) => { if (!w.courses.includes(c)) { audit.record('access.denied', { actor: w.actor, ip, detail: { course: c, needs: 'own course' } }); throw new HttpError(403, 'That is not one of your courses'); } };
      if (p === '/api/lecturer/mine' && m === 'GET') {
        return ok({ name: w.name, courses: w.courses, assignments: store.listAssignments().filter((a) => w.courses.includes(a.course)), announcements: store.listAnnouncements(50).filter((a) => a.course && w.courses.includes(a.course)) });
      }
      if (p === '/api/lecturer/assignments' && m === 'POST') {
        csrf(req);
        const v = must({ course: { type: 'enum', values: courseNames }, title: { type: 'string', min: 1, max: 80 }, due: { type: 'date' }, note: { type: 'string', max: 200, required: false } }, await readJson(req));
        ownCourse(v.course);
        const id = store.addAssignment({ ...v, createdBy: w.id });
        audit.record('assignment.add', { actor: w.actor, ip, detail: { id, course: v.course, title: v.title, due: v.due } });
        return ok({ id });
      }
      if (p === '/api/lecturer/announcements' && m === 'POST') {
        csrf(req);
        const v = must({ course: { type: 'enum', values: courseNames }, title: { type: 'string', min: 1, max: 80 }, body: { type: 'string', min: 1, max: 500 } }, await readJson(req));
        ownCourse(v.course);
        const id = store.addAnnouncement({ ...v, author: w.name });
        audit.record('announcement.add', { actor: w.actor, ip, detail: { id, course: v.course, title: v.title } });
        return ok({ id });
      }
      const lm = /^\/api\/lecturer\/(assignments|announcements)\/(\d+)$/.exec(p);
      if (lm && m === 'DELETE') {
        csrf(req);
        if (!ID.test(lm[2])) throw new HttpError(400, 'Invalid id');
        const row = lm[1] === 'assignments' ? store.getAssignment(Number(lm[2])) : store.getAnnouncement(Number(lm[2]));
        if (!row) throw new HttpError(404, 'Not found');
        ownCourse(row.course);                      // 403 if it belongs to someone else's course (or has no course)
        (lm[1] === 'assignments' ? store.deleteAssignment : store.deleteAnnouncement)(row.id);
        audit.record(`${lm[1]}.delete`, { actor: w.actor, ip, detail: { id: row.id } });
        return ok({ ok: true });
      }
    }

    // ---------- admin: changes ----------
    if (p.startsWith('/api/admin/')) {
      adminOnly(req, ip);

      if (p === '/api/admin/changes' && m === 'GET') {
        const { date } = nowParts();
        return ok({
          exceptions: store.listExceptions().filter((e) => e.date >= date),
          assignments: store.listAssignments(),
          announcements: store.listAnnouncements(20),
          audit: audit.entries().slice(-15).reverse().map((e) => ({ time: e.time, event: e.event })),
        });
      }


      if (p === '/api/admin/data' && m === 'GET') {
        const { date, time } = nowParts(), users = store.listUsers();
        return ok({
          server: { now: `${date} ${time}`, tz: TZ, updated: store.updatedAt() },
          counts: { users: users.length, pending: users.filter((u) => u.status === 'pending').length, active: users.filter((u) => u.status === 'active').length, assignments: store.listAssignments().length, announcements: store.listAnnouncements(100).length, changes: store.listExceptions().length },
          today: tt.resolveDay(data(), date),
          users: users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, status: u.status, courses: u.courses, at: u.at })),
          assignments: store.listAssignments(),
          announcements: store.listAnnouncements(100),
          changes: store.listExceptions(),
          audit: audit.entries().slice(-30).reverse().map((e) => ({ time: e.time, event: e.event, actor: e.actor || null })),
        });
      }
      if (p === '/api/admin/users' && m === 'GET') return ok({ users: store.listUsers() });
      const um = /^\/api\/admin\/users\/(\d+)(?:\/(approve|reject|disable))?$/.exec(p);
      if (um) {
        const uid = Number(um[1]);
        if (m === 'POST' && um[2]) {
          csrf(req);
          const target = store.userById(uid);
          if (!target) throw new HttpError(404, 'Not found');
          if (um[2] === 'approve') {
            const v = must({ courses: { type: 'enumList', values: courseNames, required: false } }, await readJson(req));
            const courses = v.courses || [];
            if (target.role === 'lecturer' && !courses.length) throw new HttpError(400, 'Check the form', ['Choose at least one course for a lecturer']);
            store.setUserStatus(uid, 'active', target.role === 'lecturer' ? courses : []);
            audit.record('account.approve', { ...ctx, detail: { id: uid, role: target.role, courses } });
          } else {
            await readJson(req, { maxBytes: 64 });
            store.setUserStatus(uid, um[2] === 'reject' ? 'rejected' : 'disabled');
            sessions.destroyAllFor(`u${uid}`);
            audit.record(`account.${um[2]}`, { ...ctx, detail: { id: uid } });
          }
          return ok({ ok: true });
        }
        if (m === 'DELETE' && !um[2]) {
          csrf(req);
          if (!store.deleteUser(uid)) throw new HttpError(404, 'Not found');
          sessions.destroyAllFor(`u${uid}`);
          audit.record('account.delete', { ...ctx, detail: { id: uid } });
          return ok({ ok: true });
        }
      }

      if (p === '/api/admin/exceptions' && m === 'POST') {
        csrf(req);
        const v = must({
          templateId: { type: 'enum', values: templateIds },
          date: { type: 'date' },
          action: { type: 'enum', values: ['move', 'cancel'] },
          room: { type: 'string', max: 30, required: false },
          note: { type: 'string', min: 1, max: 120 },
        }, await readJson(req));
        const t = template.template.find((x) => x.id === v.templateId);
        if (tt.isoWeekday(v.date) !== t.day) throw new HttpError(400, 'Check the form', ['That lesson does not take place on that date']);
        if (v.action === 'move' && !v.room) throw new HttpError(400, 'Check the form', ['room is required for a room change']);
        if (v.action === 'cancel') v.room = null;
        const today = nowParts().date;
        if (v.date < tt.addDays(today, -7) || v.date > tt.addDays(today, 366)) throw new HttpError(400, 'Check the form', ['date is out of range']);
        const id = store.setException(v);
        audit.record('exception.set', { ...ctx, detail: { id, ...v } });
        return ok({ id });
      }
      let mm = /^\/api\/admin\/(exceptions|assignments|announcements)\/(\d+)$/.exec(p);
      if (mm && m === 'DELETE') {
        csrf(req);
        if (!ID.test(mm[2])) throw new HttpError(400, 'Invalid id');
        const kind = mm[1];
        const del = { exceptions: store.deleteException, assignments: store.deleteAssignment, announcements: store.deleteAnnouncement }[kind];
        if (!del(Number(mm[2]))) throw new HttpError(404, 'Not found');
        audit.record(`${kind}.delete`, { ...ctx, detail: { id: Number(mm[2]) } });
        return ok({ ok: true });
      }

      if (p === '/api/admin/assignments' && m === 'POST') {
        csrf(req);
        const v = must({
          course: { type: 'enum', values: courseNames },
          title: { type: 'string', min: 1, max: 80 },
          due: { type: 'date' },
          note: { type: 'string', max: 200, required: false },
        }, await readJson(req));
        const id = store.addAssignment(v);
        audit.record('assignment.add', { ...ctx, detail: { id, ...v } });
        return ok({ id });
      }

      if (p === '/api/admin/announcements' && m === 'POST') {
        csrf(req);
        const v = must({ title: { type: 'string', min: 1, max: 80 }, body: { type: 'string', min: 1, max: 500 } }, await readJson(req));
        const id = store.addAnnouncement(v);
        audit.record('announcement.add', { ...ctx, detail: { id, title: v.title } });
        return ok({ id });
      }
    }

    return null;
  }

  return { handle, HttpError };
}

module.exports = { createApi, HttpError };
