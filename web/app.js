// Student page. Everything from the server is put on the page with textContent, never as HTML.
(function () {
  'use strict';
  var TZ = 'Europe/Vilnius';
  var I = window.I18N;
  var lang = 'en';
  var state = { data: null, week: null, offset: 0 };
  var root = document.getElementById('app');

  try { var saved = localStorage.getItem('lang'); if (I.langs.indexOf(saved) >= 0) lang = saved; else if ((navigator.language || '').slice(0, 2) === 'lt') lang = 'lt'; } catch (e) { /* storage blocked: keep default */ }

  function t(k, v) { return I.t(lang, k, v); }
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text !== undefined && text !== null) n.textContent = text; return n; }
  function add(parent) { for (var i = 1; i < arguments.length; i++) if (arguments[i]) parent.appendChild(arguments[i]); return parent; }

  // ----- time helpers (Vilnius time, taken from the server clock so a wrong phone clock does not matter) -----
  function nowMs() { return Date.now() + state.offset; }
  function vilnius(ms) {
    var p = {}; new Intl.DateTimeFormat('en-CA', { timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(ms)).forEach(function (x) { p[x.type] = x.value; });
    return { date: p.year + '-' + p.month + '-' + p.day, time: p.hour + ':' + p.minute };
  }
  function mins(hhmm) { return Number(hhmm.slice(0, 2)) * 60 + Number(hhmm.slice(3)); }
  function dayNumber(date) { return Math.round(Date.parse(date + 'T00:00:00Z') / 86400000); }
  function locale() { return lang === 'lt' ? 'lt-LT' : 'en-GB'; }
  function longDate(date) { return new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' }).format(new Date(date + 'T00:00:00Z')); }
  function shortDate(date) { return new Intl.DateTimeFormat(locale(), { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(date + 'T00:00:00Z')); }
  function span(totalMin) { var h = Math.floor(totalMin / 60), m = totalMin % 60; return (h ? h + ' ' + t('hr') + ' ' : '') + (m || !h ? m + ' ' + t('min') : '').trim(); }
  function capital(s) { return s.charAt(0).toUpperCase() + s.slice(1); }

  // ----- pieces -----
  function status(o) {
    if (o.status === 'cancelled') return add(el('p', 'tag tag-cancel'), el('strong', null, t('cancelled')), o.note ? el('span', null, ' · ' + o.note) : null);
    if (o.status === 'changed') return add(el('p', 'tag tag-change'), el('strong', null, t('changed')), o.note ? el('span', null, ' · ' + o.note) : null);
    if (o.status === 'extra') return add(el('p', 'tag tag-extra'), el('strong', null, t('extra')), o.note ? el('span', null, ' · ' + o.note) : null);
    return null;
  }
  function roomView(o, big) {
    var wrap = el('div', big ? 'room room-big' : 'room');
    if (!o.room) { add(wrap, el('span', 'room-no', o.online ? t('online') : '–')); return wrap; }
    add(wrap, el('span', 'room-no', o.room));
    if (o.status === 'changed' && o.was && o.was.room && o.was.room !== o.room) add(wrap, el('span', 'room-was', t('was') + ' ' + o.was.room));
    return wrap;
  }
  function onlineLink(o) {
    if (!o.online || !/^https:\/\/meet\.google\.com\/[a-z0-9-]+$/i.test(o.online)) return null;
    var a = el('a', 'link', t('online')); a.href = o.online; a.target = '_blank'; a.rel = 'noopener noreferrer'; return a;
  }

  function hero(d, today) {
    var f = d.focus;
    var sec = el('section', 'slab'); sec.setAttribute('aria-labelledby', 'slab-h');
    if (!f) { add(sec, el('h2', 'slab-kicker', t('today')), el('p', 'slab-empty', t('noClasses'))); sec.id = 'slab'; return sec; }
    var o = f.item, n = vilnius(nowMs());
    var kicker;
    if (f.kind === 'now') kicker = t('now') + ' · ' + t('endsIn', { t: span(mins(o.end) - mins(n.time)) });
    else if (o.date === today) kicker = t('next') + ' · ' + t('startsIn', { t: span(mins(o.start) - mins(n.time)) });
    else kicker = t('next') + ' · ' + (dayNumber(o.date) - dayNumber(today) === 1 ? capital(t('tomorrow')) + ', ' : '') + capital(longDate(o.date));
    var h = el('h2', 'slab-kicker', kicker); h.id = 'slab-h';
    add(sec, h,
      el('p', 'slab-time', o.start + '–' + o.end),
      el('p', 'slab-course', o.course),
      o.lecturer ? el('p', 'slab-lecturer', o.lecturer) : null,
      roomView(o, true), status(o), onlineLink(o));
    return sec;
  }

  function lessonRow(o) {
    var li = el('li', 'lesson' + (o.status === 'cancelled' ? ' is-cancelled' : '') + (o.status === 'changed' ? ' is-changed' : ''));
    var time = el('p', 'lesson-time'); add(time, el('span', null, o.start), el('span', 'lesson-end', o.end));
    var mid = add(el('div', 'lesson-main'), el('p', 'lesson-course', o.course), o.lecturer ? el('p', 'lesson-lecturer', o.lecturer) : null, status(o), onlineLink(o));
    return add(li, time, mid, roomView(o, false));
  }

  function later(d, today) {
    var f = d.focus && d.focus.item;
    var rest = d.today.filter(function (o) { return !f || o.id !== f.id; });
    var sec = el('section', 'block'); sec.setAttribute('aria-labelledby', 'later-h');
    var h = el('h2', 'block-h', d.today.length ? t('later') : t('today')); h.id = 'later-h'; add(sec, h);
    if (!rest.length) { add(sec, el('p', 'empty', d.today.length ? t('noMore') : t('noClasses'))); return sec; }
    var ul = el('ul', 'lessons'); rest.forEach(function (o) { add(ul, lessonRow(o)); }); return add(sec, ul);
  }

  function deadlines(d, today) {
    var sec = el('section', 'block'); sec.setAttribute('aria-labelledby', 'due-h');
    var h = el('h2', 'block-h', t('due')); h.id = 'due-h'; add(sec, h);
    if (!d.assignments.length) return add(sec, el('p', 'empty', t('noDeadlines')));
    var ul = el('ul', 'dues');
    d.assignments.forEach(function (a) {
      var days = dayNumber(a.due) - dayNumber(today);
      var label = days === 0 ? t('dueToday') : days === 1 ? t('dueTomorrow') : t('dueIn', { n: days });
      var li = el('li', 'due' + (days <= 1 ? ' is-soon' : ''));
      add(li, add(el('div', 'due-main'), el('p', 'due-title', a.title), el('p', 'due-course', a.course + (a.note ? ' · ' + a.note : ''))),
        add(el('div', 'due-when'), el('p', 'due-label', label), el('p', 'due-date', shortDate(a.due))));
      add(ul, li);
    });
    return add(sec, ul);
  }

  function news(d) {
    var sec = el('section', 'block'); sec.setAttribute('aria-labelledby', 'news-h');
    var h = el('h2', 'block-h', t('news')); h.id = 'news-h'; add(sec, h);
    if (!d.announcements.length) return add(sec, el('p', 'empty', t('noNews')));
    d.announcements.forEach(function (a) {
      var when = new Intl.DateTimeFormat(locale(), { timeZone: TZ, day: 'numeric', month: 'short' }).format(new Date(a.at));
      add(sec, add(el('article', 'note'), el('h3', 'note-title', a.title), el('p', 'note-body', a.body), el('p', 'note-date', when)));
    });
    return sec;
  }

  function weekView(today) {
    var det = el('details', 'week'); var sum = el('summary', 'week-sum', t('week')); add(det, sum);
    var box = el('div', 'week-body'); add(det, box);
    function fill() {
      box.textContent = '';
      if (!state.week) return;
      state.week.days.forEach(function (day) {
        if (day.weekday > 5 && !day.items.length) return;
        var s = el('section', 'week-day' + (day.date === today ? ' is-today' : ''));
        add(s, el('h3', 'week-h', capital(longDate(day.date))));
        if (!day.items.length) add(s, el('p', 'empty', t('weekFree')));
        else { var ul = el('ul', 'lessons'); day.items.forEach(function (o) { add(ul, lessonRow(o)); }); add(s, ul); }
        add(box, s);
      });
    }
    det.addEventListener('toggle', function () {
      if (!det.open) return;
      if (state.week) return fill();
      fetch('/api/week?date=' + today, { headers: { Accept: 'application/json' } }).then(function (r) { return r.json(); }).then(function (w) { state.week = w; fill(); }).catch(function () { box.textContent = t('loadError'); });
    });
    if (state.week) { fill(); }
    return det;
  }

  function header() {
    var bar = el('header', 'bar');
    add(bar, add(el('p', 'brand'), el('span', 'brand-mark', 'PSe-6'), el('span', 'brand-sub', 'Cohort Hub')));
    var sw = el('div', 'lang'); sw.setAttribute('role', 'group'); sw.setAttribute('aria-label', 'Language / Kalba');
    I.langs.forEach(function (code) {
      var b = el('button', 'lang-btn' + (code === lang ? ' is-on' : ''), code.toUpperCase()); b.type = 'button';
      b.setAttribute('aria-pressed', code === lang ? 'true' : 'false'); b.lang = code;
      b.addEventListener('click', function () { setLang(code); });
      add(sw, b);
    });
    return add(bar, sw);
  }

  function setLang(code) {
    lang = code; try { localStorage.setItem('lang', code); } catch (e) { /* ignore */ }
    document.documentElement.lang = code;
    var m = document.querySelector('meta[name=description]'); if (m) m.setAttribute('content', t('desc'));
    render();
  }

  function render() {
    root.textContent = '';
    add(root, header());
    var main = el('main'); main.id = 'main'; add(root, main);
    var d = state.data;
    if (!d) return add(main, el('p', 'empty', t('loadError')));
    var today = vilnius(nowMs()).date;
    add(main, el('p', 'datebar', capital(longDate(today))), hero(d, today), later(d, today), deadlines(d, today), news(d), weekView(today));
    if (d.updated) {
      var when = new Intl.DateTimeFormat(locale(), { timeZone: TZ, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(d.updated));
      add(main, el('p', 'stamp', t('updated', { d: when })));
    }
  }

  function load() {
    return fetch('/api/overview', { headers: { Accept: 'application/json' } }).then(function (r) { if (!r.ok) throw new Error('bad'); return r.json(); })
      .then(function (d) { state.data = d; state.offset = d.now.ms - Date.now(); state.week = null; render(); })
      .catch(function () {
        if (state.data) return;
        root.textContent = ''; add(root, header());
        var m = el('main'); add(m, el('p', 'empty', t('loadError')));
        var b = el('button', 'btn', t('retry')); b.type = 'button'; b.addEventListener('click', load); add(m, b); add(root, m);
      });
  }

  document.documentElement.lang = lang;
  load();
  setInterval(function () { if (state.data) render(); }, 60000);                       // countdown text
  setInterval(load, 5 * 60000);                                                          // new data
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
})();
