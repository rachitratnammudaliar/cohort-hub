// Live data view for the class rep: what the server holds right now. Admin only; nothing is shown before sign-in.
(function () {
  'use strict';
  var root = document.getElementById('app');
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = text; return n; }
  function add(p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; }
  function api(method, path, body) {
    var opt = { method: method, headers: { Accept: 'application/json' }, credentials: 'same-origin' };
    if (method !== 'GET') { opt.headers['Content-Type'] = 'application/json'; opt.body = JSON.stringify(body || {}); }
    return fetch(path, opt).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || 'Error'); e.status = r.status; throw e; } return j; }); });
  }

  function table(title, cols, rows) {
    var card = el('section', 'card'); add(card, el('h2', null, title + ' (' + rows.length + ')'));
    if (!rows.length) { add(card, el('p', 'empty', 'Nothing here yet.')); return card; }
    var wrap = el('div', 'tablewrap'), t = el('table', 'data'), head = el('tr');
    cols.forEach(function (c) { add(head, el('th', null, c[0])); }); add(t, add(el('thead'), head));
    var body = el('tbody');
    rows.forEach(function (r) { var tr = el('tr'); cols.forEach(function (c) { var v = r[c[1]]; add(tr, el('td', null, Array.isArray(v) ? v.join(', ') : (v === null || v === undefined ? '' : String(v)))); }); add(body, tr); });
    add(t, body); add(wrap, t); add(card, wrap); return card;
  }

  function showLogin() {
    root.textContent = '';
    var card = el('form', 'card'), msg = el('p', 'msg'), btn = el('button', 'btn', 'Sign in'), l = el('label', 'field'), pw = el('input');
    msg.setAttribute('role', 'status'); btn.type = 'submit'; pw.type = 'password'; pw.required = true; pw.maxLength = 128; pw.autocomplete = 'current-password';
    add(l, el('span', null, 'Admin password'), pw);
    add(card, el('h2', null, 'Data view'), el('p', 'sub', 'Admin only.'), l, btn, msg);
    card.addEventListener('submit', function (ev) {
      ev.preventDefault(); btn.disabled = true; msg.textContent = 'Checking…'; msg.className = 'msg is-ok';
      api('POST', '/api/admin/login', { password: pw.value }).then(function () { pw.value = ''; start(); })
        .catch(function (e) { msg.textContent = e.status === 429 ? 'Too many attempts. Wait a few minutes.' : 'Wrong password.'; msg.className = 'msg is-bad'; btn.disabled = false; });
    });
    add(root, card); pw.focus();
  }

  function show(d) {
    root.textContent = '';
    var top = el('header', 'top'), refresh = el('button', 'btn btn-small', 'Refresh'), home = el('a', 'textbtn', 'Site'), adm = el('a', 'textbtn', 'Admin');
    refresh.type = 'button'; refresh.addEventListener('click', start); home.href = '/'; adm.href = '/admin';
    add(top, el('h1', null, 'Data'), add(el('div', 'acts'), home, adm, refresh)); add(root, top);
    var c = d.counts, sum = el('section', 'card');
    add(sum, el('h2', null, 'Server'), el('p', 'sub', 'Time ' + d.server.now + ' (' + d.server.tz + ') · last change ' + (d.server.updated || 'none')));
    var stats = el('div', 'stats');
    [['Accounts', c.users], ['Waiting', c.pending], ['Active', c.active], ['Deadlines', c.assignments], ['News', c.announcements], ['Room changes', c.changes]].forEach(function (s) {
      add(stats, add(el('div', 'stat'), el('b', null, String(s[1])), el('span', null, s[0])));
    });
    add(sum, stats); add(root, sum);
    add(root,
      table('Today', [['Start', 'start'], ['End', 'end'], ['Course', 'course'], ['Room', 'room'], ['Status', 'status'], ['Note', 'note']], d.today),
      table('Accounts', [['Name', 'name'], ['E-mail', 'email'], ['Role', 'role'], ['Status', 'status'], ['Courses', 'courses'], ['Created', 'at']], d.users),
      table('Deadlines', [['Due', 'due'], ['Title', 'title'], ['Course', 'course'], ['Note', 'note']], d.assignments),
      table('Announcements', [['Title', 'title'], ['Course', 'course'], ['Message', 'body'], ['Author', 'author']], d.announcements),
      table('Room changes', [['Date', 'date'], ['Action', 'action'], ['Room', 'room'], ['Note', 'note']], d.changes),
      table('Recent activity', [['Time', 'time'], ['Event', 'event'], ['Who', 'actor']], d.audit));
  }

  function start() {
    api('GET', '/api/admin/data').then(show).catch(function (e) { if (e.status === 401 || e.status === 403) showLogin(); else { root.textContent = ''; add(root, el('p', 'empty', 'Could not load the data.')); } });
  }
  start();
})();
