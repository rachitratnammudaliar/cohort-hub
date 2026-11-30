// Admin page for the class representative. Same rule as the student page: server text goes in with textContent only.
(function () {
  'use strict';
  var root = document.getElementById('app');
  var lessons = null;

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = text; return n; }
  function add(p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; }

  function api(method, path, body) {
    var opt = { method: method, headers: { Accept: 'application/json' }, credentials: 'same-origin' };
    if (method !== 'GET') { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body || {}); }
    return fetch(path, opt).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (j) {
        if (!r.ok) { var e = new Error(j.error || 'Error'); e.status = r.status; e.details = j.details; throw e; }
        return j;
      });
    });
  }
  function problem(e) {
    if (e.status === 401) return 'Wrong password or your session ended. Sign in again.';
    if (e.status === 429) return 'Too many attempts. Wait a few minutes and try again.';
    if (e.details && e.details.length) return e.details.join('. ');
    return e.message || 'Something went wrong.';
  }
  function say(box, text, good) { box.textContent = text; box.className = 'msg ' + (good ? 'is-ok' : 'is-bad'); }

  function field(label, input) { var l = el('label', 'field'); add(l, el('span', null, label), input); return l; }
  function input(type, name, attrs) { var i = el('input'); i.type = type; i.name = name; Object.keys(attrs || {}).forEach(function (k) { i.setAttribute(k, attrs[k]); }); return i; }
  function select(name, options) { var s = el('select'); s.name = name; options.forEach(function (o) { var op = el('option', null, o.label); op.value = o.value; add(s, op); }); return s; }
  function today() { return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Vilnius' }).format(new Date()); }

  // ---------- sign in ----------
  function showLogin() {
    root.textContent = '';
    var bar = add(el('header', 'top'), el('h1', null, 'Admin'));
    var card = el('form', 'card'); card.setAttribute('autocomplete', 'on');
    var user = input('text', 'username', { autocomplete: 'username', value: 'admin', hidden: 'hidden' });
    var pw = input('password', 'password', { autocomplete: 'current-password', required: 'required', maxlength: '128' });
    var msg = el('p', 'msg'); msg.setAttribute('role', 'status');
    var btn = el('button', 'btn', 'Sign in'); btn.type = 'submit';
    add(card, el('h2', null, 'Sign in'), user, field('Password', pw), btn, msg);
    card.addEventListener('submit', function (ev) {
      ev.preventDefault(); btn.disabled = true; say(msg, 'Checking…', true);
      api('POST', '/api/admin/login', { password: pw.value }).then(function () { pw.value = ''; start(); })
        .catch(function (e) { say(msg, problem(e), false); btn.disabled = false; pw.select(); });
    });
    add(root, bar, card); pw.focus();
  }

  // ---------- panel ----------
  function removeRow(kind, id, after) {
    var b = el('button', 'btn btn-danger btn-small', 'Remove'); b.type = 'button';
    b.addEventListener('click', function () { b.disabled = true; api('DELETE', '/api/admin/' + kind + '/' + id).then(after).catch(function () { b.disabled = false; }); });
    return b;
  }

  function changeCard(refresh) {
    var card = el('form', 'card'); var msg = el('p', 'msg'); msg.setAttribute('role', 'status');
    var date = input('date', 'date', { required: 'required', value: today() });
    var lesson = select('templateId', []);
    var room = input('text', 'room', { maxlength: '30', autocomplete: 'off' });
    var note = input('text', 'note', { maxlength: '120', required: 'required', autocomplete: 'off' });
    var choice = el('div', 'choice'); choice.setAttribute('role', 'radiogroup');
    var rMove = input('radio', 'action', { value: 'move', checked: 'checked' }), rCancel = input('radio', 'action', { value: 'cancel' });
    add(choice, add(el('label'), rMove, el('span', null, 'Room changed')), add(el('label'), rCancel, el('span', null, 'Cancelled')));
    var roomField = field('New room', room);
    var btn = el('button', 'btn', 'Save change'); btn.type = 'submit';
    function loadDay() {
      lesson.textContent = '';
      if (!date.value) return;
      api('GET', '/api/day?date=' + encodeURIComponent(date.value)).then(function (d) {
        if (!d.items.length) { var o = el('option', null, 'No classes on this day'); o.value = ''; add(lesson, o); return; }
        d.items.forEach(function (it) { var o = el('option', null, it.start + ' ' + it.course + ' (' + (it.room || 'no room') + ')'); o.value = it.id.split('@')[0]; add(lesson, o); });
      }).catch(function () { /* the page shows errors when saving */ });
    }
    function sync() { roomField.hidden = rCancel.checked; room.required = !rCancel.checked; }
    date.addEventListener('change', loadDay); rMove.addEventListener('change', sync); rCancel.addEventListener('change', sync);
    card.addEventListener('submit', function (ev) {
      ev.preventDefault(); btn.disabled = true;
      var body = { templateId: lesson.value, date: date.value, action: rCancel.checked ? 'cancel' : 'move', note: note.value };
      if (!rCancel.checked) body.room = room.value;
      api('POST', '/api/admin/exceptions', body).then(function () { say(msg, 'Saved. Students see it now.', true); note.value = ''; room.value = ''; refresh(); })
        .catch(function (e) { say(msg, problem(e), false); }).then(function () { btn.disabled = false; });
    });
    add(card, el('h2', null, 'Room change or cancellation'), field('Date', date), field('Lesson', lesson), choice, roomField, field('Reason', note), btn, msg);
    loadDay(); sync(); return card;
  }

  function deadlineCard(refresh, courses) {
    var card = el('form', 'card'); var msg = el('p', 'msg'); msg.setAttribute('role', 'status');
    var course = select('course', courses.map(function (c) { return { value: c, label: c }; }));
    var title = input('text', 'title', { maxlength: '80', required: 'required', autocomplete: 'off' });
    var due = input('date', 'due', { required: 'required', value: today() });
    var note = input('text', 'note', { maxlength: '200', autocomplete: 'off' });
    var btn = el('button', 'btn', 'Add deadline'); btn.type = 'submit';
    card.addEventListener('submit', function (ev) {
      ev.preventDefault(); btn.disabled = true;
      var body = { course: course.value, title: title.value, due: due.value }; if (note.value) body.note = note.value;
      api('POST', '/api/admin/assignments', body).then(function () { say(msg, 'Deadline added.', true); title.value = ''; note.value = ''; refresh(); })
        .catch(function (e) { say(msg, problem(e), false); }).then(function () { btn.disabled = false; });
    });
    add(card, el('h2', null, 'Deadline'), field('Subject', course), field('What is due', title), field('Due date', due), field('Note (optional)', note), btn, msg);
    return card;
  }

  function newsCard(refresh) {
    var card = el('form', 'card'); var msg = el('p', 'msg'); msg.setAttribute('role', 'status');
    var title = input('text', 'title', { maxlength: '80', required: 'required', autocomplete: 'off' });
    var body = el('textarea'); body.name = 'body'; body.maxLength = 500; body.required = true;
    var btn = el('button', 'btn', 'Publish'); btn.type = 'submit';
    card.addEventListener('submit', function (ev) {
      ev.preventDefault(); btn.disabled = true;
      api('POST', '/api/admin/announcements', { title: title.value, body: body.value }).then(function () { say(msg, 'Published.', true); title.value = ''; body.value = ''; refresh(); })
        .catch(function (e) { say(msg, problem(e), false); }).then(function () { btn.disabled = false; });
    });
    add(card, el('h2', null, 'Announcement'), field('Title', title), field('Message', body), btn, msg);
    return card;
  }

  function listCard(ch, refresh) {
    var card = el('section', 'card'); add(card, el('h2', null, 'What students see now'));
    var any = false;
    function head(t) { add(card, el('p', 'sub', t)); }
    if (ch.exceptions.length) { any = true; head('Room changes and cancellations'); ch.exceptions.forEach(function (e) {
      var l = lessons.find(function (x) { return x.id === e.templateId; });
      add(card, add(el('div', 'rowline'), add(el('div'), el('p', null, e.date + ' · ' + (l ? l.course : e.templateId)), el('p', 'sub', (e.action === 'cancel' ? 'Cancelled' : 'Room ' + e.room) + ' · ' + e.note)), removeRow('exceptions', e.id, refresh))); }); }
    if (ch.assignments.length) { any = true; head('Deadlines'); ch.assignments.forEach(function (a) {
      add(card, add(el('div', 'rowline'), add(el('div'), el('p', null, a.title), el('p', 'sub', a.course + ' · due ' + a.due)), removeRow('assignments', a.id, refresh))); }); }
    if (ch.announcements.length) { any = true; head('Announcements'); ch.announcements.forEach(function (a) {
      add(card, add(el('div', 'rowline'), add(el('div'), el('p', null, a.title), el('p', 'sub', a.body.slice(0, 80))), removeRow('announcements', a.id, refresh))); }); }
    if (!any) add(card, el('p', 'empty', 'Nothing yet. Changes you save appear here.'));
    if (ch.audit.length) { add(card, el('p', 'sub', 'Recent activity')); ch.audit.slice(0, 5).forEach(function (a) { add(card, el('p', 'sub', a.time.replace('T', ' ').slice(0, 16) + ' · ' + a.event)); }); }
    return card;
  }

  function accountsCard(courses) {
    var card = el('section', 'card'); add(card, el('h2', null, 'Accounts'));
    var box = el('div'); add(card, box);
    function load() {
      api('GET', '/api/admin/users').then(function (r) {
        box.textContent = '';
        if (!r.users.length) { add(box, el('p', 'empty', 'No account requests yet.')); return; }
        r.users.forEach(function (u) {
          var row = el('div', 'rowline acc'), info = el('div');
          add(info, el('p', null, u.name + ' · ' + u.role), el('p', 'sub', u.email + ' · ' + u.status + (u.courses.length ? ' · ' + u.courses.join(', ') : '')));
          var acts = el('div', 'acts');
          function act(label, cls, fn) { var b = el('button', 'btn btn-small ' + cls, label); b.type = 'button'; b.addEventListener('click', function () { b.disabled = true; fn().then(load).catch(function (e) { b.disabled = false; info.appendChild(el('p', 'msg is-bad', problem(e))); }); }); add(acts, b); }
          if (u.status === 'pending') {
            var picks = [];
            if (u.role === 'lecturer') {
              var group = el('div', 'choice');
              courses.forEach(function (c) { var cb = input('checkbox', 'course', { value: c }); add(group, add(el('label'), cb, el('span', null, c))); picks.push(cb); });
              add(info, group);
            }
            act('Approve', '', function () { return api('POST', '/api/admin/users/' + u.id + '/approve', u.role === 'lecturer' ? { courses: picks.filter(function (p) { return p.checked; }).map(function (p) { return p.value; }) } : {}); });
            act('Reject', 'btn-danger', function () { return api('POST', '/api/admin/users/' + u.id + '/reject'); });
          } else {
            if (u.status === 'active') act('Disable', 'btn-ghost', function () { return api('POST', '/api/admin/users/' + u.id + '/disable'); });
            act('Delete', 'btn-danger', function () { return api('DELETE', '/api/admin/users/' + u.id); });
          }
          add(row, info, acts); add(box, row);
        });
      }).catch(function () { /* the rest of the page shows sign-in errors */ });
    }
    load(); return card;
  }

  function start() {
    api('GET', '/api/admin/session').then(function (s) {
      if (!s.admin) return showLogin();
      return api('GET', '/api/lessons').then(function (l) { lessons = l.lessons; return render(l.courses); });
    }).catch(function () { showLogin(); });
  }

  function render(courses) {
    var holder = el('div');
    function refresh() {
      api('GET', '/api/admin/changes').then(function (ch) { holder.textContent = ''; add(holder, listCard(ch, refresh)); }).catch(function () { showLogin(); });
    }
    root.textContent = '';
    var out = el('button', 'btn btn-ghost btn-small', 'Sign out'); out.type = 'button';
    out.addEventListener('click', function () { api('POST', '/api/admin/logout').then(showLogin); });
    var view = el('a', 'link back', 'View student page'); view.href = '/';
    add(root, add(el('header', 'top'), el('h1', null, 'Admin'), out),
      view, accountsCard(courses), changeCard(refresh), deadlineCard(refresh, courses), newsCard(refresh), holder);
    refresh();
  }

  start();
})();
