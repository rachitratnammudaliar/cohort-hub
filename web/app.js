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

  function build() {
    var d = state.data, now = vilnius(nowMs()), today = now.date;
    var f = d.focus, items = d.today;
    var live = items.filter(function (o) { return o.status !== 'cancelled'; });
    var changed = items.filter(function (o) { return o.status === 'changed' || o.status === 'cancelled'; });
    var grid = el('div', 'bento');

    // a: date
    add(grid, tile('A left', [el('p', 'num', String(Number(today.slice(8)))), el('small', null, cap(fmt(today, { weekday: 'long' })) + ' · ' + fmt(today, { month: 'long' }))]));

    // b: countdown
    var b;
    if (f && f.kind === 'now') b = [el('p', 'big', span(mins(f.item.end) - mins(now.time))), el('small', null, cap(t('endsIn', { t: '' }).trim()))];
    else if (f && f.item.date === today) b = [el('p', 'big', span(mins(f.item.start) - mins(now.time))), el('small', null, cap(t('startsIn', { t: '' }).trim()))];
    else if (f) b = [el('p', 'big', dayNo(f.item.date) - dayNo(today) === 1 ? cap(t('tomorrow')) : cap(fmt(f.item.date, { weekday: 'short' }))), el('small', null, t('next'))];
    else b = [el('p', 'big', '–'), el('small', null, t('next'))];
    add(grid, tile('B dark', b));

    // c: classes today
    add(grid, tile('C', [el('p', 'num', String(live.length)), el('small', null, t('classesToday'))]));

    // d: next deadline
    var nd = d.assignments[0];
    add(grid, tile('D scene', nd ? [el('p', 'big clip', nd.title), el('small', null, nd.course)] : [el('p', 'big', t('none')), el('small', null, t('nextDeadline'))]));

    // e: updated
    var upd = d.updated ? vilnius(Date.parse(d.updated)).time : now.time;
    add(grid, tile('E', [el('p', 'num', upd), el('small', null, t('updatedShort', { d: '' }).trim())]));

    // f: latest announcement
    var an = d.announcements[0];
    add(grid, tile('F gr', an ? [el('small', null, t('latest')), el('p', 'big clip', an.title), el('small', 'clip', an.body)] : [el('small', null, t('latest')), el('p', 'big', t('noNewsShort')), el('small', null, '')]));

    // g: later today
    var rest = items.filter(function (o) { return !f || o.id !== f.item.id; }).slice(0, 4);
    var rows = el('div', 'rows');
    if (rest.length) rest.forEach(function (o) { add(rows, rowOf(o)); }); else add(rows, el('p', 'empty', items.length ? t('noMore') : t('noClasses')));
    add(grid, tile('G left', [el('small', null, items.length ? t('later') : t('today')), rows]));

    // m: hero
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

    // r1: week button
    var wb = tile('R1 blue', [el('p', 'big', t('weekBtn')), el('small', null, t('week'))], 'button'); wb.type = 'button';
    wb.addEventListener('click', openWeek); add(grid, wb);

    // r2: room changes
    add(grid, tile('R2', changed.length ? [el('p', 'num', String(changed.length)), el('small', null, t('roomChanges'))] : [el('p', 'big', t('asPlanned')), el('small', null, t('roomChanges'))]));

    // h: week at a glance
    var bars = el('div', 'bars'), labels = el('div', 'dayrow');
    var days = state.week ? state.week.days.slice(0, 5) : [];
    var totals = days.map(function (dy) { return dy.items.reduce(function (s, o) { return o.status === 'cancelled' ? s : s + mins(o.end) - mins(o.start); }, 0); });
    var peak = Math.max.apply(null, totals.concat([1]));
    var short = t('days');
    for (var i = 0; i < 5; i++) {
      var bar = el('b', days[i] && days[i].date === today ? 'today' : ''); bar.style.setProperty('--h', String(totals[i] ? Math.round(totals[i] / peak * 100) : 6)); add(bars, bar);
      add(labels, el('span', null, short[i]));
    }
    add(grid, tile('H', [bars, labels, el('small', null, t('thisWeek'))]));

    // s: due soon
    var dues = el('div', 'rows dues');
    if (d.assignments.length) d.assignments.slice(0, 3).forEach(function (a) {
      var days_ = dayNo(a.due) - dayNo(today);
      var lbl = days_ === 0 ? t('dueToday') : days_ === 1 ? t('dueTomorrow') : t('dueIn', { n: days_ });
      add(dues, add(el('div', 'row' + (days_ <= 1 ? ' soon' : '')), el('span', null, a.title + ' · ' + a.course), el('em', null, lbl)));
    }); else add(dues, el('p', 'empty', t('noDeadlines')));
    add(grid, tile('S left', [el('small', null, t('dueSoonTile')), dues]));

    // bottom row
    add(grid, tile('V ti', [el('p', 'big', t('privateT')), el('small', null, t('privateS'))]));
    add(grid, tile('T dark', [el('p', 'big', 'PSe-6'), el('small', null, t('group'))]));
    add(grid, tile('L', [add(el('div', 'lm'), el('i'), el('i')), el('small', null, t('lightDark'))]));
    var k = tile('K blue', [el('p', 'big', 'Admin'), el('small', null, t('admin'))], 'a'); k.href = '/admin'; add(grid, k);
    var o2 = tile('O', [el('p', 'big', 'RM'), el('small', null, t('madeBy'))], 'a'); o2.href = 'https://rachitratnammudaliar.github.io'; o2.target = '_blank'; o2.rel = 'noopener noreferrer'; add(grid, o2);

    // sections
    var s1 = el('section'); s1.id = 's1'; add(s1, grid);
    var s2 = el('section'); s2.id = 's2';
    var site = el('div', 'site'); add(site, el('h4', null, 'PSe-6 · ' + t('today')));
    items.slice(0, 3).forEach(function (x) { add(site, rowOf(x)); });
    if (!items.length) add(site, el('p', 'empty', t('noClasses')));
    var lap = add(el('div', 'lap'), site);
    var ph = el('div', 'ph', t('phone', { n: String(live.length) }));
    add(s2, add(el('div', 'show'), el('h2', null, t('showH')), el('p', null, t('showP')), add(el('div', 'rig'), lap, ph)));
    s2.firstChild.setAttribute('data-r', '');
    var s3 = el('section'); s3.id = 's3';
    var cta = el('a', 'cta2', t('ctaBtn')); cta.href = 'https://rachitratnammudaliar.github.io'; cta.target = '_blank'; cta.rel = 'noopener noreferrer';
    var show3 = add(el('div', 'show slim'), el('h2', null, t('ctaH')), el('p', null, t('ctaP')), cta); show3.setAttribute('data-r', ''); add(s3, show3);
    var foot = el('footer', 'credits');
    add(foot, el('p', 'credits-name', t('projectName')), el('p', null, t('projectLine')), el('p', null, t('lecturerLine') + ' · ' + t('schoolLine')), el('p', null, t('studentLine')));
    return [s1, s2, s3, foot];
  }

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

  // ----- language switch, progress, section pill -----
  function langPill() {
    var p = document.getElementById('langpill'); p.textContent = '';
    I.langs.forEach(function (c) { var b = el('button', c === lang ? 'is-on' : '', c.toUpperCase()); b.type = 'button'; b.lang = c; b.setAttribute('aria-pressed', c === lang ? 'true' : 'false'); b.addEventListener('click', function () { setLang(c); }); add(p, b); });
  }
  function setLang(c) {
    lang = c; try { localStorage.setItem('lang', c); } catch (e) { /* ignore */ }
    document.documentElement.lang = c; var m = document.querySelector('meta[name=description]'); if (m) m.setAttribute('content', t('desc'));
    render();
  }
  var prog = document.getElementById('prog'), pill = document.getElementById('pill'), lastN = 0, ticking = false;
  function onScroll() {
    var h = document.documentElement, sc = h.scrollTop / ((h.scrollHeight - innerHeight) || 1);
    prog.style.transform = 'scaleX(' + Math.min(Math.max(sc, 0), 1) + ')';
    var secs = [].slice.call(root.querySelectorAll('section')), cur = 1, mid = innerHeight * 0.45;
    secs.forEach(function (s, i) { if (s.getBoundingClientRect().top < mid) cur = i + 1; });
    if (secs.length && cur !== lastN) { pill.textContent = cur + '/' + secs.length; pill.classList.add('pop'); setTimeout(function () { pill.classList.remove('pop'); }, 260); lastN = cur; }
    ticking = false;
  }
  addEventListener('scroll', function () { if (!ticking) { ticking = true; requestAnimationFrame(onScroll); } }, { passive: true });

  var io = null;
  function reveal() {
    var els = [].slice.call(root.querySelectorAll('[data-r]'));
    els.forEach(function (e, i) { if (e.classList.contains('t')) e.style.setProperty('--d', (i % 7) * 70 + 'ms'); });
    if (state.revealed || reduce || !('IntersectionObserver' in window)) { els.forEach(function (e) { e.classList.add('in'); }); return; }
    state.revealed = true;
    io = new IntersectionObserver(function (es) { es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }); }, { threshold: 0.12 });
    els.forEach(function (e) { io.observe(e); });
  }

  function render() {
    langPill(); root.textContent = '';
    if (!state.data) { add(root, el('p', 'empty', t('loadError'))); return; }
    build().forEach(function (s) { add(root, s); }); add(root, dlg);
    reveal(); lastN = 0; onScroll();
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
        add(root, add(el('section'), el('p', 'empty', t('loadError')), b));
      });
  }

  document.documentElement.lang = lang;
  load();
  setInterval(function () { if (state.data && !dlg.open) render(); }, 60000);
  setInterval(load, 5 * 60000);
  document.addEventListener('visibilitychange', function () { if (!document.hidden) load(); });
})();
