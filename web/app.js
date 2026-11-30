// Student page (design option 1: bento tiles). Everything from the server goes in with textContent, never as HTML.
(function () {
  'use strict';
  var TZ = 'Europe/Vilnius', I = window.I18N, lang = 'en';
  var state = { gate: false, data: null, week: null, offset: 0, revealed: false, me: { role: null }, done: [] };
  var root = document.getElementById('app');
  var reduce = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;

  try { var saved = localStorage.getItem('lang'); if (I.langs.indexOf(saved) >= 0) lang = saved; else if ((navigator.language || '').slice(0, 2) === 'lt') lang = 'lt'; } catch (e) { /* storage blocked */ }

  function send(method, path, body) {
    return fetch(path, { method: method, credentials: 'same-origin', headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.error || 'Error'); e.status = r.status; e.details = j.details; throw e; } return j; }); });
  }
  function errText(e) { return e.details && e.details.length ? e.details.join('. ') : (e.message || 'Error'); }
  function isDone(id) { return state.done.indexOf(id) >= 0; }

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
  function tile(cls, kids, tag) { var n = el(tag || 'div', 't ' + cls); n.setAttribute('data-r', ''); kids.forEach(function (k) { add(n, k); }); return n; }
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

  // light / dark: follows the device until the visitor taps the tile; the choice is kept on this device
  var rootEl = document.documentElement;
  function systemDark() { return !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches); }
  function setTheme(v) {
    if (v) rootEl.setAttribute('data-theme', v); else rootEl.removeAttribute('data-theme');
    var m = document.querySelector('meta[name=theme-color]'); if (m) m.setAttribute('content', (v || (systemDark() ? 'dark' : 'light')) === 'dark' ? '#000000' : '#e6e6ea');
  }
  function toggleTheme() {
    var now = rootEl.getAttribute('data-theme') || (systemDark() ? 'dark' : 'light'), next = now === 'dark' ? 'light' : 'dark';
    setTheme(next); try { localStorage.setItem('theme', next); } catch (e) { /* storage blocked */ }
  }
  try { var th = localStorage.getItem('theme'); if (th === 'dark' || th === 'light') setTheme(th); } catch (e) { /* storage blocked */ }

  function tap(n, fn) { var b = el('button', n.className + ' tap'); while (n.firstChild) b.appendChild(n.firstChild); if (n.hasAttribute('data-r')) b.setAttribute('data-r', ''); b.type = 'button'; b.addEventListener('click', fn); return b; }

  function build() {
    var d = state.data, now = vilnius(nowMs()), today = now.date;
    var f = d.focus, items = d.today;
    var live = items.filter(function (o) { return o.status !== 'cancelled'; });
    var changed = items.filter(function (o) { return o.status === 'changed' || o.status === 'cancelled'; });
    var rest = items.filter(function (o) { return !f || o.id !== f.item.id; });
    var due = d.assignments.filter(function (a) { return !isDone(a.id); }), an = d.announcements[0];
    var grid = el('div', 'bento'), upd = d.updated ? vilnius(Date.parse(d.updated)).time : now.time;
    var week = state.week ? state.week.days : [];
    var tomorrowDate = new Date((dayNo(today) + 1) * 86400000).toISOString().slice(0, 10);
    var tmr = week.filter(function (x) { return x.date === tomorrowDate; })[0];
    var tmrFirst = tmr ? tmr.items.filter(function (o) { return o.status !== 'cancelled'; })[0] : null;
    var weekCount = week.reduce(function (n, x) { return n + x.items.filter(function (o) { return o.status !== 'cancelled'; }).length; }, 0);

    // A date, B countdown, C classes today
    add(grid, tap(tile('A', [el('p', 'num', String(Number(today.slice(8)))), el('small', null, cap(fmt(today, { weekday: 'long' })) + ' · ' + fmt(today, { month: 'long' }))]), function () { openWeek(); }));
    var b;
    if (f && f.kind === 'now') b = [el('p', 'big', span(mins(f.item.end) - mins(now.time))), el('small', null, cap(t('endsIn', { t: '' }).trim()))];
    else if (f && f.item.date === today) b = [el('p', 'big', span(mins(f.item.start) - mins(now.time))), el('small', null, cap(t('startsIn', { t: '' }).trim()))];
    else if (f) b = [el('p', 'big', dayNo(f.item.date) - dayNo(today) === 1 ? cap(t('tomorrow')) : cap(fmt(f.item.date, { weekday: 'short' }))), el('small', null, t('next'))];
    else b = [el('p', 'big', '–'), el('small', null, t('next'))];
    add(grid, tile('B dark', b));
    add(grid, tap(tile('C', [el('p', 'num', String(live.length)), el('small', null, t('classesToday'))]), openToday));

    // D next deadline (or the week's class count when nothing is due)
    add(grid, due.length ? tap(tile('D scene', [el('p', 'big clip', due[0].title), el('small', null, dueLabel(due[0], today))]), openDue)
                         : tap(tile('D scene', [el('p', 'num', String(weekCount)), el('small', null, t('classesWeek'))]), function () { openWeek(); }));
    add(grid, tile('E', [el('p', 'num', upd), el('small', null, t('updatedShort', { d: '' }).trim())]));

    // F announcement (or tomorrow's first lesson)
    if (an) add(grid, tap(tile('F gr', [el('small', null, t('latest')), el('p', 'big clip', an.title), el('small', 'clip', an.body)]), openNews));
    else add(grid, tap(tile('F gr', tmrFirst ? [el('small', null, cap(t('tomorrow'))), el('p', 'big', tmrFirst.start + ' · ' + tmrFirst.course), el('small', null, tmrFirst.room || (tmrFirst.online ? t('online') : ''))]
                                             : [el('small', null, cap(t('tomorrow'))), el('p', 'big', t('weekFree')), el('small', null, '')]), openToday));

    // G later today
    var rows = el('div', 'rows');
    if (rest.length) rest.slice(0, 4).forEach(function (o) { add(rows, rowOf(o)); }); else add(rows, el('p', 'empty', items.length ? t('noMore') : t('noClasses')));
    add(grid, tap(tile('G left', [el('small', null, items.length ? t('later') : t('today')), rows]), openToday));

    // M hero: the lesson to go to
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
    add(grid, tile('M hero', hero));

    // R1 open week, R2 room changes
    add(grid, tap(tile('R1 blue', [el('p', 'big', t('weekBtn')), el('small', null, t('week'))]), function () { openWeek(); }));
    add(grid, tap(tile('R2 warn', changed.length ? [el('p', 'num', String(changed.length)), el('small', null, t('roomChanges'))] : [el('p', 'big', t('asPlanned')), el('small', null, t('roomChanges'))]), openToday));

    // H week at a glance
    var bars = el('div', 'bars'), labels = el('div', 'dayrow'), days5 = week.slice(0, 5);
    var totals = days5.map(function (dy) { return dy.items.reduce(function (s, o) { return o.status === 'cancelled' ? s : s + mins(o.end) - mins(o.start); }, 0); });
    var peak = Math.max.apply(null, totals.concat([1])), short = t('days');
    for (var i = 0; i < 5; i++) {
      var bb = el('b', days5[i] && days5[i].date === today ? 'today' : ''); bb.style.setProperty('--h', String(totals[i] ? Math.round(totals[i] / peak * 100) : 6)); add(bars, bb);
      add(labels, el('span', null, short[i]));
    }
    add(grid, tap(tile('H', [bars, labels, el('small', null, t('thisWeek'))]), function () { openWeek(); }));

    // S due soon
    var dues = el('div', 'rows dues');
    if (due.length) due.slice(0, 2).forEach(function (x) { add(dues, add(el('div', 'row' + (dayNo(x.due) - dayNo(today) <= 1 ? ' soon' : '')), el('span', null, x.title + ' · ' + x.course), el('em', null, dueLabel(x, today)))); });
    else add(dues, el('p', 'empty', t('noDeadlines')));
    add(grid, tap(tile('S left blue', [el('small', null, t('dueSoonTile')), dues]), openDue));

    // bottom row: private, group, light/dark, sign in, RM
    var three = el('div', 'three'); add(three, el('i', 'l'), el('i', 'tb'), el('i', 'p'));
    add(grid, tile('V ti', [el('p', 'big', t('privateT')), three, el('small', null, t('privateS'))]));
    var tok = el('div', 'tok'); ['#0a84ff', '#bf5af2', '#ff375f', '#ff9f0a', '#30d158', '#f5f5f7'].forEach(function (c) { var i = el('i'); i.style.setProperty('--c', c); add(tok, i); });
    add(grid, tile('T dark', [el('p', 'big', 'PSe-6'), tok, el('small', null, t('group'))]));
    add(grid, tap(tile('L', [add(el('div', 'lm'), el('i'), el('i')), el('small', null, t('lightDark'))]), toggleTheme));
    var me = state.me, signed = !!me.role, isDemo = me.role === 'demo';
    add(grid, tap(tile('K blue', [el('p', 'big', isDemo ? t('exitTest') : signed ? (me.name ? me.name.split(' ')[0] : t('account')) : t('signIn')), el('small', null, isDemo ? t('testMode') : signed ? t('account') : t('admin'))]), function () { if (state.me.role === 'demo') exitDemo(); else if (state.me.role) openAccount(); else openLogin(); }));
    var o2 = tile('O', [el('p', 'big', 'RM'), el('small', null, t('madeBy'))], 'a'); o2.href = 'https://rachitratnammudaliar.github.io'; o2.target = '_blank'; o2.rel = 'noopener noreferrer'; add(grid, o2);

    var s1 = el('section'); s1.id = 's1'; add(s1, grid);
    // showcase and call to action (the lively part of the design)
    var s2 = el('section'); s2.id = 's2';
    var site = el('div', 'site'), left = el('div', 'sitel'); add(left, el('h4', null, 'PSe-6 · ' + t('today')));
    items.slice(0, 3).forEach(function (x) { add(left, rowOf(x)); });
    if (!items.length) add(left, el('p', 'empty', t('noClasses')));
    add(site, left, el('div', 'blob'));
    var lap = add(el('div', 'lap'), site), ph = el('div', 'ph', t('phone', { n: String(live.length) }));
    var show = add(el('div', 'show'), el('h2', null, t('showH')), el('p', null, t('showP')), add(el('div', 'rig'), lap, ph)); show.setAttribute('data-r', ''); add(s2, show);
    var s3 = el('section'); s3.id = 's3';
    var cta = el('a', 'cta2', t('ctaBtn')); cta.href = 'https://rachitratnammudaliar.github.io'; cta.target = '_blank'; cta.rel = 'noopener noreferrer';
    var show3 = add(el('div', 'show slim'), el('h2', null, t('ctaH')), el('p', null, t('ctaP')), cta); show3.setAttribute('data-r', ''); add(s3, show3);

    var foot = el('footer', 'credits');
    var by = el('a', null, t('studentLine')); by.href = 'https://rachitratnammudaliar.github.io'; by.target = '_blank'; by.rel = 'noopener noreferrer';
    var pv = el('a', null, t('privacy')); pv.href = '/privacy';
    add(foot, el('p', 'credits-name', t('projectName')), el('p', null, t('projectLine')), el('p', null, t('lecturerLine') + ' · ' + t('schoolLine')), by, pv);
    return [s1, s2, s3, foot];
  }
  function dueLabel(a, today) { var n = dayNo(a.due) - dayNo(today); return n === 0 ? t('dueToday') : n === 1 ? t('dueTomorrow') : t('dueIn', { n: n }); }

  // ----- pop-ups: week, today, deadlines, news (tap a tile to open) -----
  var dlg = el('dialog'); dlg.setAttribute('aria-label', 'Details');
  dlg.addEventListener('click', function (e) { if (e.target === dlg) dlg.close(); });
  dlg.addEventListener('close', function () { if (state.data) render(); else if (state.gate) renderGate(); });
  function popup(title, fill) {
    dlg.textContent = '';
    var box = el('div', 'dlg'), head = el('div', 'dlg-head'), x = el('button', 'x', '×'); x.type = 'button'; x.setAttribute('aria-label', t('close')); x.addEventListener('click', function () { dlg.close(); });
    add(head, el('h2', null, title), x); add(box, head);
    var body = el('div', 'dlg-body'); add(box, body); fill(body);
    add(dlg, box); if (!dlg.open) dlg.showModal();
    return body;
  }
  function lessonRow(o) {
    var r = el('div', 'lrow' + (o.status === 'cancelled' ? ' is-cancelled' : '') + (o.status === 'changed' ? ' is-changed' : ''));
    var mid = el('div', 'lmid'); add(mid, el('b', null, o.course), o.lecturer ? el('small', null, o.lecturer) : null, statusTag(o));
    add(r, el('i', null, o.start + '–' + o.end), mid, el('em', null, o.status === 'cancelled' ? t('cancelled') : (o.room || (o.online ? t('online') : '–'))));
    return r;
  }
  function dayBlock(date, items, isToday, label) {
    var sec = el('div', 'dayblock' + (isToday ? ' today' : ''));
    add(sec, el('h3', null, (label ? label + ' · ' : '') + cap(fmt(date, { weekday: 'long', day: 'numeric', month: 'long' }))));
    if (!items.length) add(sec, el('p', 'empty', t('weekFree'))); else items.forEach(function (o) { add(sec, lessonRow(o)); });
    return sec;
  }
  function mondayOf(d) { var wd = (dayNo(d) + 3) % 7; return new Date((dayNo(d) - wd) * 86400000).toISOString().slice(0, 10); } // 1970-01-01 was a Thursday
  function openWeek(date) {
    var today = vilnius(nowMs()).date, shown = typeof date === 'string' ? date : today;
    popup(t('week'), function (body) {
      function show(w, anchor) {
        body.textContent = '';
        var nav = el('div', 'wknav'), prev = el('button', 'barbtn', '‹'), next = el('button', 'barbtn', '›'), cur = el('span', null, fmt(w.days[0].date, { day: 'numeric', month: 'short' }) + ' – ' + fmt(w.days[6].date, { day: 'numeric', month: 'short' }));
        prev.type = next.type = 'button'; prev.setAttribute('aria-label', t('prevWeek')); next.setAttribute('aria-label', t('nextWeek'));
        function go(delta) { get('/api/week?date=' + new Date((dayNo(w.days[0].date) + delta) * 86400000).toISOString().slice(0, 10)).then(function (nw) { show(nw, false); }).catch(function () { body.appendChild(el('p', 'empty', t('loadError'))); }); }
        prev.addEventListener('click', function () { go(-7); }); next.addEventListener('click', function () { go(7); });
        add(nav, prev, cur, next); add(body, nav);
        var target = null;
        w.days.forEach(function (day) {
          if (day.weekday > 5 && !day.items.length) return;
          var blk = dayBlock(day.date, day.items, day.date === today); add(body, blk);
          if (day.date === today) target = blk;
        });
        if (anchor && target) target.scrollIntoView({ block: 'nearest' });
      }
      if (shown === today && state.week) show(state.week, true);
      else get('/api/week?date=' + shown).then(function (w) { show(w, false); }).catch(function () { add(body, el('p', 'empty', t('loadError'))); });
    });
  }
  function openToday() {
    var d = state.data, today = vilnius(nowMs()).date;
    popup(t('today'), function (body) {
      add(body, dayBlock(today, d.today, true));
      var tomorrow = new Date((dayNo(today) + 1) * 86400000).toISOString().slice(0, 10);
      get('/api/day?date=' + tomorrow).then(function (r) { add(body, dayBlock(r.date, r.items, false, t('tomorrow'))); }).catch(function () { /* tomorrow is optional */ });
    });
  }
  function openDue() {
    var d = state.data, today = vilnius(nowMs()).date, student = state.me.role === 'student';
    popup(t('dueSoonTile'), function (body) {
      d.assignments.forEach(function (a) {
        var r = el('div', 'lrow' + (student ? ' withtick' : '') + (dayNo(a.due) - dayNo(today) <= 1 ? ' is-soon' : '') + (student && isDone(a.id) ? ' is-done' : '')), mid = el('div', 'lmid');
        add(mid, el('b', null, a.title), el('small', null, a.course + (a.note ? ' · ' + a.note : '')));
        if (student) {
          var box = inp('checkbox', 'done', { 'aria-label': t('markDone') + ': ' + a.title }); box.className = 'tick'; box.checked = isDone(a.id);
          box.addEventListener('change', function () {
            var want = box.checked; box.disabled = true;
            send('POST', '/api/me/done', { assignmentId: a.id, done: want }).then(function () {
              state.done = state.done.filter(function (x) { return x !== a.id; }); if (want) state.done.push(a.id);
              r.classList.toggle('is-done', want); box.disabled = false;
            }).catch(function () { box.checked = !want; box.disabled = false; });
          });
          add(r, box);
        }
        add(r, el('i', null, fmt(a.due, { day: 'numeric', month: 'short' })), mid, el('em', null, dueLabel(a, today))); add(body, r);
      });
    });
  }
  function openNews() {
    popup(t('news'), function (body) {
      state.data.announcements.forEach(function (a) {
        var r = el('div', 'news'); add(r, el('b', null, a.title), el('p', null, a.body), el('small', null, fmt(a.at.slice(0, 10), { day: 'numeric', month: 'long' }))); add(body, r);
      });
    });
  }

  // ----- top bar: language, week, sign in -----
  // ----- sign in, request an account, account menu, lecturer panel (all in the same pop-up style) -----
  function field(label, input) { var l = el('label', 'field'); add(l, el('span', null, label), input); return l; }
  function inp(type, name, attrs) { var i = el('input'); i.type = type; i.name = name; Object.keys(attrs || {}).forEach(function (k) { i.setAttribute(k, attrs[k]); }); return i; }
  function say(box, text, good) { box.textContent = text; box.className = 'msg ' + (good ? 'is-ok' : 'is-bad'); }
  function afterAuth() { return load(); }

  function openLogin(mode) {
    var req = mode === 'request';
    popup(req ? t('requestAccount') : t('signIn'), function (body) {
      var form = el('form', 'authform'), msg = el('p', 'msg'); msg.setAttribute('role', 'status');
      var name = req ? inp('text', 'name', { required: 'required', minlength: '2', maxlength: '60', autocomplete: 'name' }) : null;
      var email = inp('email', 'email', { required: 'required', maxlength: '254', autocomplete: req ? 'email' : 'username' });
      var pw = inp('password', 'password', { required: 'required', maxlength: '128', autocomplete: req ? 'new-password' : 'current-password' });
      var role = null, rs = null, rl = null;
      if (req) {
        role = el('div', 'choice'); role.setAttribute('role', 'radiogroup');
        rs = inp('radio', 'role', { value: 'student', checked: 'checked' }); rl = inp('radio', 'role', { value: 'lecturer' });
        add(role, add(el('label'), rs, el('span', null, t('roleStudent'))), add(el('label'), rl, el('span', null, t('roleLecturer'))));
      }
      var btn = el('button', 'btn', req ? t('sendRequest') : t('signIn')); btn.type = 'submit';
      var note = null; if (req) { note = el('p', 'sub'); var pl = el('a', 'link', t('privacy')); pl.href = '/privacy'; pl.target = '_blank'; pl.rel = 'noopener'; add(note, el('span', null, t('privacyNote') + ' '), pl); }
      add(form, name ? field(t('fullName'), name) : null, role, field(t('email'), email), field(t('password'), pw), note, btn, msg);
      form.addEventListener('submit', function (ev) {
        ev.preventDefault(); btn.disabled = true; say(msg, t('checking'), true);
        var p = req ? send('POST', '/api/account/request', { name: name.value, email: email.value, password: pw.value, role: rl.checked ? 'lecturer' : 'student' })
                    : send('POST', '/api/login', { email: email.value, password: pw.value });
        p.then(function (r) {
          pw.value = '';
          if (req) { form.textContent = ''; add(form, el('p', 'msg is-ok', t('requestSent'))); return; }
          return afterAuth().then(function () { if (r.role === 'lecturer') openLecturer(); else dlg.close(); });
        }).catch(function (e) { say(msg, errText(e), false); btn.disabled = false; });
      });
      add(body, form);
      var alt = el('div', 'altlinks');
      var sw = el('button', 'textbtn', req ? t('haveAccount') : t('requestAccount')); sw.type = 'button'; sw.addEventListener('click', function () { openLogin(req ? undefined : 'request'); });
      var ad = el('a', 'textbtn', t('roleAdmin')); ad.href = '/admin';
      add(alt, sw, ad); add(body, alt);
      (req ? name : email).focus();
    });
  }

  function openAccount() {
    var me = state.me;
    popup(me.name || t('account'), function (body) {
      add(body, el('p', 'sub', me.role === 'lecturer' ? t('roleLecturer') : me.role === 'student' ? t('roleStudent') : t('roleAdmin')));
      var list = el('div', 'roles');
      if (me.role === 'lecturer') { var m = el('button', 'role'); m.type = 'button'; add(m, el('b', null, t('myCourses'))); m.addEventListener('click', openLecturer); add(list, m); }
      if (me.role === 'admin') { var a = el('a', 'role'); a.href = '/admin'; add(a, el('b', null, t('roleAdmin'))); add(list, a); }
      var out = el('button', 'role is-plain'); out.type = 'button'; add(out, el('b', null, t('signOut')));
      out.addEventListener('click', function () { send('POST', '/api/logout').then(afterAuth).then(function () { dlg.close(); }); });
      add(list, out); add(body, list);
    });
  }

  function openLecturer() {
    popup(t('myCourses'), function (body) {
      function refresh() {
        fetch('/api/lecturer/mine', { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then(function (r) { if (!r.ok) throw new Error('x'); return r.json(); }).then(function (mine) {
          body.textContent = '';
          function courseSel() { var s = el('select'); s.name = 'course'; mine.courses.forEach(function (c) { var o = el('option', null, c); o.value = c; add(s, o); }); return s; }
          var dform = el('form', 'authform'), dmsg = el('p', 'msg'), dc = courseSel(), dt = inp('text', 'title', { required: 'required', maxlength: '80', autocomplete: 'off' }), dd = inp('date', 'due', { required: 'required', value: vilnius(nowMs()).date }), dn = inp('text', 'note', { maxlength: '200', autocomplete: 'off' }), db = el('button', 'btn', t('addDeadline')); db.type = 'submit';
          add(dform, el('h3', null, t('deadlines')), field(t('course'), dc), field(t('what'), dt), field(t('dueDate'), dd), field(t('note'), dn), db, dmsg);
          dform.addEventListener('submit', function (ev) { ev.preventDefault(); db.disabled = true; var b = { course: dc.value, title: dt.value, due: dd.value }; if (dn.value) b.note = dn.value;
            send('POST', '/api/lecturer/assignments', b).then(function () { return load().then(refresh); }).catch(function (e) { say(dmsg, errText(e), false); db.disabled = false; }); });
          var nform = el('form', 'authform'), nmsg = el('p', 'msg'), nc = courseSel(), nt = inp('text', 'title', { required: 'required', maxlength: '80', autocomplete: 'off' }), nb = el('textarea'), nbtn = el('button', 'btn', t('publish')); nb.maxLength = 500; nb.required = true; nbtn.type = 'submit';
          add(nform, el('h3', null, t('news')), field(t('course'), nc), field(t('title'), nt), field(t('message'), nb), nbtn, nmsg);
          nform.addEventListener('submit', function (ev) { ev.preventDefault(); nbtn.disabled = true;
            send('POST', '/api/lecturer/announcements', { course: nc.value, title: nt.value, body: nb.value }).then(function () { return load().then(refresh); }).catch(function (e) { say(nmsg, errText(e), false); nbtn.disabled = false; }); });
          add(body, dform, nform);
          function items(title, list, kind) {
            if (!list.length) return;
            add(body, el('h3', null, title));
            list.forEach(function (x) {
              var r = el('div', 'lrow lrow-rm'), mid = el('div', 'lmid'); add(mid, el('b', null, x.title), el('small', null, x.course + (x.due ? ' · ' + x.due : '')));
              var rm = el('button', 'x', '×'); rm.type = 'button'; rm.setAttribute('aria-label', t('remove'));
              rm.addEventListener('click', function () { rm.disabled = true; send('DELETE', '/api/lecturer/' + kind + '/' + x.id).then(function () { return load().then(refresh); }).catch(function () { rm.disabled = false; }); });
              add(r, mid, rm); add(body, r);
            });
          }
          items(t('deadlines'), mine.assignments, 'assignments'); items(t('news'), mine.announcements, 'announcements');
        }).catch(function () { body.textContent = ''; add(body, el('p', 'empty', t('loadError'))); });
      }
      refresh();
    });
  }
  function bar() {
    var b = document.getElementById('bar'); b.textContent = '';
    var left = el('div', 'bar-l'), right = el('div', 'bar-r');
    add(left, el('span', 'brand', 'Cohort Hub'), el('span', 'grp', state.me.role === 'demo' ? t('testMode') : 'PSe-6'));
    var p = el('div', 'langpill'); p.setAttribute('role', 'group'); p.setAttribute('aria-label', 'Language / Kalba');
    I.langs.forEach(function (c) { var k = el('button', c === lang ? 'is-on' : '', c.toUpperCase()); k.type = 'button'; k.lang = c; k.setAttribute('aria-pressed', c === lang ? 'true' : 'false'); k.addEventListener('click', function () { setLang(c); }); add(p, k); });
    var w = el('button', 'barbtn', t('weekShort')); w.type = 'button'; w.addEventListener('click', function () { openWeek(); });
    var me = state.me, demo = me.role === 'demo', s = el('button', 'barbtn main', demo ? t('exitTest') : me.role ? (me.name ? me.name.split(' ')[0] : t('account')) : t('signIn')); s.type = 'button'; s.addEventListener('click', function () { if (state.me.role === 'demo') exitDemo(); else if (state.me.role) openAccount(); else openLogin(); });
    add(left, p); if (state.data) add(right, w, s); add(b, left, right);
  }
  function setLang(c) {
    lang = c; try { localStorage.setItem('lang', c); } catch (e) { /* ignore */ }
    document.documentElement.lang = c; var m = document.querySelector('meta[name=description]'); if (m) m.setAttribute('content', t('desc'));
    render();
  }

  // ----- progress bar, section pill, reveal on scroll -----
  var prog = document.getElementById('prog'), pill = document.getElementById('pill'), lastN = 0, ticking = false;
  function onScroll() {
    var h = document.documentElement, sc = h.scrollTop / ((h.scrollHeight - innerHeight) || 1);
    prog.style.transform = 'scaleX(' + Math.min(Math.max(sc, 0), 1) + ')';
    var secs = [].slice.call(root.querySelectorAll('section')), cur = 1, mid = innerHeight * 0.45;
    secs.forEach(function (x, i) { if (x.getBoundingClientRect().top < mid) cur = i + 1; });
    if (secs.length && cur !== lastN) { pill.textContent = cur + '/' + secs.length; pill.classList.add('pop'); setTimeout(function () { pill.classList.remove('pop'); }, 260); lastN = cur; }
    ticking = false;
  }
  addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });
  var io = null;
  function reveal() {
    var els = [].slice.call(root.querySelectorAll('[data-r]'));
    els.forEach(function (e, i) { if (e.classList.contains('t')) e.style.setProperty('--d', Math.min(i, 9) * 70 + 'ms'); });
    if (state.revealed || reduce || !('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('in'); }); state.revealed = true; return; }
    state.revealed = true;
    io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { threshold: 0.12 });
    els.forEach(function (e) { io.observe(e); });
  }

  function startDemo() { return send('POST', '/api/demo/start').then(load).catch(function (e) { renderGate(errText(e)); }); }
  function exitDemo() { return send('POST', '/api/logout').then(load); }
  // not signed in: nothing from the server is shown, only the way in
  function renderGate(problem) {
    state.gate = true; bar(); root.textContent = '';
    var g = el('section', 'gate'), dots = el('div', 'dots');
    ['#0a84ff', '#bf5af2', '#ff375f', '#ff9f0a', '#30d158'].forEach(function (c) { var i = el('i'); i.style.setProperty('--c', c); add(dots, i); });
    var acts = el('div', 'acts'), a = el('button', 'gbtn', t('signIn')), b = el('button', 'gbtn ghost', t('requestAccount')), c = el('a', 'gbtn ghost', t('roleAdmin')), d = el('button', 'gbtn ghost', t('testBtn'));
    d.type = 'button'; d.addEventListener('click', startDemo);
    a.type = b.type = 'button'; a.addEventListener('click', function () { openLogin(); }); b.addEventListener('click', function () { openLogin('request'); }); c.href = '/admin';
    add(acts, a, b, c, d); add(g, dots, el('h1', null, t('gateTitle')), el('p', null, t('gateText')), acts, problem ? el('p', 'gerr', problem) : null);
    add(root, g, dlg);
  }
  function render() {
    bar(); root.textContent = '';
    if (!state.data && state.gate) { renderGate(); return; }
    if (!state.data) { add(root, el('p', 'empty', t('loadError'))); return; }
    build().forEach(function (n) { add(root, n); }); add(root, dlg);
    reveal(); lastN = 0; onScroll();
  }

  function get(path) { return fetch(path, { credentials: 'same-origin', headers: { Accept: 'application/json' } }).then(function (r) { if (!r.ok) { var e = new Error('bad'); e.status = r.status; throw e; } return r.json(); }); }
  function load() {
    return get('/api/overview').then(function (d) {
      state.data = d; state.offset = d.now.ms - Date.now();
      return Promise.all([get('/api/week?date=' + d.now.date).catch(function () { return null; }), get('/api/me').catch(function () { return { role: null }; })]);
    }).then(function (r) { state.gate = false; state.week = r[0]; state.me = r[1] || { role: null }; state.done = state.me.done || []; if (!dlg.open) render(); })
      .catch(function (e) {
        if (e && e.status === 401) { state.data = null; state.week = null; state.me = { role: null }; state.done = []; state.gate = true; if (location.pathname === '/test' && !state.triedDemo) { state.triedDemo = true; return startDemo(); } if (!dlg.open) renderGate(); return; }
        if (state.data) return;
        root.textContent = ''; var b = el('button', 'btn', t('retry')); b.type = 'button'; b.addEventListener('click', load);
        add(root, add(el('div', 'errbox'), el('p', 'empty', t('loadError')), b));
      });
  }

  document.documentElement.lang = lang;
  load();
  setInterval(function () { if (state.data && !dlg.open) render(); }, 60000);
  setInterval(load, 5 * 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
})();
