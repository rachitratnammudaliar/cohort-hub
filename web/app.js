// Student page (design option 1: bento tiles). Everything from the server goes in with textContent, never as HTML.
(function () {
  'use strict';
  var TZ = 'Europe/Vilnius', I = window.I18N, lang = 'en';
  var state = { data: null, week: null, offset: 0, revealed: false };
  var root = document.getElementById('app');
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  try { var saved = localStorage.getItem('lang'); if (I.langs.indexOf(saved) >= 0) lang = saved; else if ((navigator.language || '').slice(0, 2) === 'lt') lang = 'lt'; } catch (e) { /* storage blocked */ }

  function t(k, v) { return I.t(lang, k, v); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = text; return n; }
  function add(p) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) p.appendChild(arguments[i]); return p; }

  // ----- time (Vilnius time from the server clock, so a wrong phone clock does not matter) -----
  function nowMs() { return Date.now() + state.offset; }
  function vilnius(ms) {
    var p = {}; new Intl.DateTimeFormat('en-CA', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
    return { date: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute };
  }
  function mins(h) { return Number(h.slice(0, 2)) * 60 + Number(h.slice(3)); }
  function dayNo(d) { return Math.round(Date.parse(d + 'T00:00:00Z') / 86400000); }
  function loc() { return lang === 'lt' ? 'lt-LT' : 'en-GB'; }
  function fmt(d, o) { o.timeZone = 'UTC'; return new Intl.DateTimeFormat(loc(), o).format(new Date(d + 'T00:00:00Z')); }
  function span(m) { var h = Math.floor(m / 60), r = m % 60; return ((h ? h + ' ' + t('hr') + ' ' : '') + (r || !h ? r + ' ' + t('min') : '')).trim(); }
  function cap(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ----- tile helpers -----
  function tile(cls, kids, tag) { var n = el(tag || 'div', 't ' + cls); if (!state.revealed) n.setAttribute('data-r', ''); kids.forEach(function (k) { add(n, k); }); return n; }
  function rowOf(o) {
    var r = el('div', 'row' + (o.status === 'cancelled' ? ' is-cancelled' : '') + (o.status === 'changed' ? ' is-changed' : ''));
    var end = o.status === 'cancelled' ? t('cancelled') : (o.room || (o.online ? t('online') : '–'));
    return add(r, el('i', null, o.start), el('span', null, o.course), el('em', null, end));
  }
  function statusTag(o) {
    if (o.status === 'cancelled') return el('span', 'tag tag-cancel', t('cancelled') + (o.note ? ' · ' + o.note : ''));
    if (o.status === 'changed') return el('span', 'tag tag-change', t('changed') + (o.note ? ' · ' + o.note : ''));
    if (o.status === 'extra') return el('span', 'tag', t('extra') + (o.note ? ' · ' + o.note : ''));
    return null;
  }

  function build() {
    var d = state.data, now = vilnius(nowMs()), today = now.date;
    var f = d.focus, items = d.today;
    var live = items.filter(function (o) { return o.status !== 'cancelled'; });
    var changed = items.filter(function (o) { return o.status === 'changed' || o.status === 'cancelled'; });
    var rest = items.filter(function (o) { return !f || o.id !== f.item.id; }).slice(0, 5);
    var due = d.assignments, an = d.announcements[0];
    var grid = el('div', 'bento');
    // The page only shows what has something to say: empty tiles are left out and the grid closes the gaps.
    var small = [], wide = [];

    small.push(tile('A', [el('p', 'num', String(Number(today.slice(8)))), el('small', null, cap(fmt(today, { weekday: 'long' })) + ' · ' + fmt(today, { month: 'long' }))]));

    var b = null;
    if (f && f.kind === 'now') b = [el('p', 'big', span(mins(f.item.end) - mins(now.time))), el('small', null, cap(t('endsIn', { t: '' }).trim()))];
    else if (f && f.item.date === today) b = [el('p', 'big', span(mins(f.item.start) - mins(now.time))), el('small', null, cap(t('startsIn', { t: '' }).trim()))];
    else if (f) b = [el('p', 'big', dayNo(f.item.date) - dayNo(today) === 1 ? cap(t('tomorrow')) : cap(fmt(f.item.date, { weekday: 'short' }))), el('small', null, t('next'))];
    if (b) small.push(tile('dark', b));

    if (live.length) small.push(tile('', [el('p', 'num', String(live.length)), el('small', null, t('classesToday'))]));
    if (due.length) small.push(tile('scene', [el('p', 'big clip', due[0].title), el('small', null, due[0].course + ' · ' + dueLabel(due[0], today))]));
    if (changed.length) small.push(tile('warn', [el('p', 'num', String(changed.length)), el('small', null, t('roomChanges'))]));

    if (rest.length) {
      var rows = el('div', 'rows'); rest.forEach(function (o) { add(rows, rowOf(o)); });
      wide.push(tile('w2 left', [el('small', null, t('later')), rows]));
    }
    if (due.length) {
      var dues = el('div', 'rows dues');
      due.slice(0, 4).forEach(function (x) { add(dues, add(el('div', 'row' + (dayNo(x.due) - dayNo(today) <= 1 ? ' soon' : '')), el('span', null, x.title + ' · ' + x.course), el('em', null, dueLabel(x, today)))); });
      wide.push(tile('w2 left', [el('small', null, t('dueSoonTile')), dues]));
    }
    if (an) wide.push(tile('w2 gr', [el('small', null, t('latest')), el('p', 'big clip', an.title), el('small', 'clip', an.body)]));

    // hero: the lesson to go to
    var hero;
    if (!f) hero = [el('p', 'kick', t('today')), el('p', 'course', t('noClasses'))];
    else {
      var o = f.item, kick;
      if (f.kind === 'now') kick = t('now') + ' · ' + t('endsIn', { t: span(mins(o.end) - mins(now.time)) });
      else if (o.date === today) kick = t('next') + ' · ' + t('startsIn', { t: span(mins(o.start) - mins(now.time)) });
      else kick = t('next') + ' · ' + cap(fmt(o.date, { weekday: 'long', day: 'numeric', month: 'long' }));
      var chip = el('div', 'roomchip');
      add(chip, el('b', null, o.room || (o.online ? t('online') : '–')));
      if (o.status === 'changed' && o.was && o.was.room && o.was.room !== o.room) add(chip, el('s', null, t('was') + ' ' + o.was.room));
      hero = [el('p', 'kick', kick), el('p', 'time', o.start + '–' + o.end), el('p', 'course', o.course), o.lecturer ? el('p', 'lect', o.lecturer) : null, statusTag(o), chip];
      if (o.online && /^https:\/\/meet\.google\.com\/[a-z0-9-]+$/i.test(o.online)) { var a = el('a', 'link', t('online')); a.href = o.online; a.target = '_blank'; a.rel = 'noopener noreferrer'; hero.splice(5, 0, a); }
    }
    // the hero is as tall as the tiles beside it
    if (small.length % 2 === 1 && small.length > 1) small[small.length - 1].classList.add('w2');
    if (wide.length >= 3 && wide.length % 2 === 1) wide[wide.length - 1].classList.replace('w2', 'w4');
    var sideRows = Math.ceil(small.length / 2) + wide.length;
    add(grid, tile('hero rows' + Math.min(3, Math.max(2, sideRows)), hero));
    small.concat(wide).forEach(function (n) { add(grid, n); });

    var foot = el('footer', 'credits');
    var upd = d.updated ? vilnius(Date.parse(d.updated)).time : now.time;
    var by = el('a', null, t('studentLine')); by.href = 'https://rachitratnammudaliar.github.io'; by.target = '_blank'; by.rel = 'noopener noreferrer';
    add(foot, el('p', 'credits-name', t('projectName')), el('p', null, t('projectLine')), el('p', null, t('lecturerLine') + ' · ' + t('schoolLine')), by, el('p', 'upd', t('updatedShort', { d: upd })));
    return [grid, foot];
  }
  function dueLabel(a, today) { var n = dayNo(a.due) - dayNo(today); return n === 0 ? t('dueToday') : n === 1 ? t('dueTomorrow') : t('dueIn', { n: n }); }

  // ----- week dialog -----
  var dlg = el('dialog'); dlg.setAttribute('aria-label', 'Week');
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  function openWeek() {
    dlg.textContent = '';
    var box = el('div', 'dlg'), head = el('div', 'dlg-head'), x = el('button', 'x', '×'); x.type = 'button'; x.setAttribute('aria-label', t('close')); x.addEventListener('click', function () { dlg.close(); });
    add(head, el('h2', null, t('week')), x); add(box, head);
    var today = vilnius(nowMs()).date;
    if (!state.week) add(box, el('p', 'empty', t('loadError')));
    else state.week.days.forEach(function (day) {
      if (day.weekday > 5 && !day.items.length) return;
      var sec = el('div', day.date === today ? 'today' : ''); add(sec, el('h3', null, cap(fmt(day.date, { weekday: 'long', day: 'numeric', month: 'long' }))));
      if (!day.items.length) add(sec, el('p', 'empty', t('weekFree'))); else { var rows = el('div', 'rows'); day.items.forEach(function (o) { add(rows, rowOf(o)); }); add(sec, rows); }
      add(box, sec);
    });
    add(dlg, box); if (!dlg.open) dlg.showModal();
  }

  // ----- top bar: language, week, sign in -----
  var login = el('dialog'); login.setAttribute('aria-label', 'Sign in');
  login.addEventListener('click', function (e) { if (e.target === login) login.close(); });
  function openLogin() {
    login.textContent = '';
    var box = el('div', 'dlg'), head = el('div', 'dlg-head'), x = el('button', 'x', '×'); x.type = 'button'; x.setAttribute('aria-label', t('close')); x.addEventListener('click', function () { login.close(); });
    add(head, el('h2', null, t('signInAs')), x); add(box, head);
    var list = el('div', 'roles');
    [['roleAdmin', '/admin', true], ['roleLecturer', null, false], ['roleStudent', null, false]].forEach(function (r) {
      var n = r[2] ? el('a', 'role') : el('div', 'role is-off');
      if (r[2]) n.href = r[1];
      add(n, el('b', null, t(r[0])), el('span', null, r[2] ? '' : t('soon')));
      add(list, n);
    });
    add(box, list); add(login, box); if (!login.open) login.showModal();
  }
  function bar() {
    var b = document.getElementById('bar'); b.textContent = '';
    var left = el('div', 'bar-l'), right = el('div', 'bar-r');
    add(left, el('span', 'brand', 'Cohort Hub'), el('span', 'grp', 'PSe-6'));
    var p = el('div', 'langpill'); p.setAttribute('role', 'group'); p.setAttribute('aria-label', 'Language / Kalba');
    I.langs.forEach(function (c) { var k = el('button', c === lang ? 'is-on' : '', c.toUpperCase()); k.type = 'button'; k.lang = c; k.setAttribute('aria-pressed', c === lang ? 'true' : 'false'); k.addEventListener('click', function () { setLang(c); }); add(p, k); });
    var w = el('button', 'barbtn', t('weekShort')); w.type = 'button'; w.addEventListener('click', openWeek);
    var s = el('button', 'barbtn main', t('signIn')); s.type = 'button'; s.addEventListener('click', openLogin);
    add(left, p); add(right, w, s); add(b, left, right);
  }
  function setLang(c) {
    lang = c; try { localStorage.setItem('lang', c); } catch (e) { /* ignore */ }
    document.documentElement.lang = c; var m = document.querySelector('meta[name=description]'); if (m) m.setAttribute('content', t('desc'));
    render();
  }

  function render() {
    bar(); root.textContent = '';
    if (!state.data) { add(root, el('p', 'empty', t('loadError'))); return; }
    build().forEach(function (n) { add(root, n); }); add(root, dlg); add(root, login);
    if (!state.revealed) {
      var els = [].slice.call(root.querySelectorAll('[data-r]'));
      els.forEach(function (e, i) { e.style.setProperty('--d', Math.min(i, 8) * 60 + 'ms'); });
      state.revealed = true;
      if (reduce) els.forEach(function (e) { e.classList.add('in'); });
      else requestAnimationFrame(function () { requestAnimationFrame(function () { els.forEach(function (e) { e.classList.add('in'); }); }); });
    }
  }

  function get(path) { return fetch(path, { headers: { Accept: 'application/json' } }).then(function (r) { if (!r.ok) throw new Error('bad'); return r.json(); }); }
  function load() {
    return get('/api/overview').then(function (d) {
      state.data = d; state.offset = d.now.ms - Date.now();
      return get('/api/week?date=' + d.now.date).catch(function () { return null; });
    }).then(function (w) { state.week = w; render(); })
      .catch(function () {
        if (state.data) return;
        root.textContent = ''; var b = el('button', 'btn', t('retry')); b.type = 'button'; b.addEventListener('click', load);
        add(root, add(el('div', 'errbox'), el('p', 'empty', t('loadError')), b));
      });
  }

  document.documentElement.lang = lang;
  load();
  setInterval(function () { if (state.data && !dlg.open && !login.open) render(); }, 60000);
  setInterval(load, 5 * 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
})();
