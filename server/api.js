'use strict';
// The /api routes. Reading is public (the timetable is class information, not personal data).
// Changing anything needs the admin session, a matching Origin, a JSON body and a valid schema.
const tt = require('../src/core/timetable');
const { localParts } = require('../src/core/ics');
const { slotOf } = tt;
const { validate } = require('./security/validate');
const { readJson } = require('./security/body');
const { checkCsrf } = require('./security/csrf');
const { verifyPassword } = require('./security/passwords');
const { parseCookies, sessionCookie, clearCookie, COOKIE } = require('./security/sessions');

const TZ = 'Europe/Vilnius';
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ID = /^\d{1,9}$/;

class HttpError extends Error {
  constructor(status, message, details) { super(message); this.status = status; this.details = details; }
}

function createApi({ store, template, adminHash, sessions, audit, loginLimiter, lockout, isAllowedOrigin, clock = Date.now }) {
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
  const adminOnly = (req) => {
    const token = parseCookies(req.headers.cookie)[COOKIE];
    const s = sessions.get(token, clock());
    if (!s || s.role !== 'admin') throw new HttpError(401, 'Sign in required');
    return s;
  };
  const csrf = (req) => {
    const c = checkCsrf(req, { includes: (o) => isAllowedOrigin(o) });
    if (!c.ok) throw new HttpError(403, 'Request refused');
  };

  async function handle(req, url, ip) {
    const p = url.pathname;
    const m = req.method;
    const ctx = { actor: 'admin', ip };

    // ---------- public reads ----------
    if (m === 'GET' && p === '/api/overview') {
      const { date, time } = nowParts();
      const d = data();
      const items = tt.resolveDay(d, date);
      const current = items.find((o) => o.status !== 'cancelled' && o.start <= time && time < o.end);
      const focus = current ? { kind: 'now', item: current } : (() => { const n = tt.nextUp(d, date, time); return n ? { kind: 'next', item: n } : null; })();
      return ok({
        now: { date, time, ms: clock(), tz: TZ },
        today: items,
        focus,
        assignments: store.listAssignments().filter((a) => a.due >= date).slice(0, 30),
        announcements: store.listAnnouncements(5),
        updated: store.updatedAt(),
      }, { cache: true });
    }
    if (m === 'GET' && p === '/api/day') return ok({ date: dateParam(url), items: tt.resolveDay(data(), dateParam(url)) }, { cache: true });
    if (m === 'GET' && p === '/api/week') return ok(tt.resolveWeek(data(), dateParam(url)), { cache: true });
    if (m === 'GET' && p === '/api/lessons') return ok({ lessons, courses: courseNames }, { cache: true });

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

    // ---------- admin: changes ----------
    if (p.startsWith('/api/admin/')) {
      adminOnly(req);

      if (p === '/api/admin/changes' && m === 'GET') {
        const { date } = nowParts();
        return ok({
          exceptions: store.listExceptions().filter((e) => e.date >= date),
          assignments: store.listAssignments(),
          announcements: store.listAnnouncements(20),
          audit: audit.entries().slice(-15).reverse().map((e) => ({ time: e.time, event: e.event })),
        });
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
