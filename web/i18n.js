// Texts in English and Lithuanian. Course names and room numbers come from the timetable and are not translated.
(function () {
  'use strict';
  var TEXT = {
    en: {
      today: 'Today', tomorrow: 'Tomorrow', now: 'Happening now', next: 'Next lesson',
      endsIn: 'ends in {t}', startsIn: 'starts in {t}', room: 'Room', was: 'was',
      later: 'Later today', noClasses: 'No classes today.', noMore: 'No more classes today.',
      due: 'Due soon', noDeadlines: 'No deadlines yet. New ones appear here.',
      dueToday: 'Due today', dueTomorrow: 'Due tomorrow', dueIn: 'In {n} days',
      news: 'Announcements', noNews: 'No announcements.',
      week: 'This week', weekFree: 'No classes',
      cancelled: 'Cancelled', changed: 'Room changed', extra: 'Extra session', online: 'Online',
      updated: 'Timetable updated {d}', loadError: 'The timetable could not be loaded. Check your connection.', retry: 'Try again',
      classesToday: 'Classes today', nextDeadline: 'Next deadline', none: 'None', latest: 'Latest announcement', noNewsShort: 'No announcements yet',
      weekBtn: 'Open week', weekOf: 'Week', roomChanges: 'Room changes today', asPlanned: 'All as planned', changesN: '{n} to check',
      dueSoonTile: 'Due soon', thisWeek: 'This week at a glance', privateT: 'Private by design', privateS: 'No ads, no tracking. Class information only.',
      lightDark: 'Light and dark mode', admin: 'Class rep sign-in', madeBy: 'Built by Rachit Mudaliar', group: 'Group PSe-6', updatedShort: 'Updated {d}',
      close: 'Close', weekShort: 'Week', prevWeek: 'Previous week', nextWeek: 'Next week', signIn: 'Sign in', signInAs: 'Sign in as', roleAdmin: 'Class rep / Admin', roleLecturer: 'Lecturer', roleStudent: 'Student', soon: 'Soon', showH: 'Your class, always up to date.', showP: 'Today\'s lessons, rooms, deadlines and changes on one page, in English and Lithuanian.',
      ctaH: 'Built for PSe-6.', ctaP: 'A student project from Kauno Kolegija, designed and built by Rachit Mudaliar.',
      projectName: 'PSe-6 Academic Information Integration and Cohort Hub', projectLine: 'Software Systems Engineering · first-semester project', lecturerLine: 'Lecturer: Dalė Lukšaitė', schoolLine: 'Kauno Kolegija Higher Education Institution', studentLine: 'Student: Rachit Mudaliar · Group PSe-6', ctaBtn: 'Visit my site', phone: 'Today\n{n} classes', mins: 'in {t}',
      days: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
      hr: 'h', min: 'min', langName: 'English', skip: 'Skip to content',
      desc: 'Timetable, deadlines and changes for PSe-6.'
    },
    lt: {
      today: 'Šiandien', tomorrow: 'Rytoj', now: 'Vyksta dabar', next: 'Kita paskaita',
      endsIn: 'baigiasi po {t}', startsIn: 'prasideda po {t}', room: 'Auditorija', was: 'buvo',
      later: 'Vėliau šiandien', noClasses: 'Šiandien paskaitų nėra.', noMore: 'Šiandien daugiau paskaitų nėra.',
      due: 'Artimiausi terminai', noDeadlines: 'Terminų dar nėra. Nauji atsiras čia.',
      dueToday: 'Terminas šiandien', dueTomorrow: 'Terminas rytoj', dueIn: 'Po {n} d.',
      news: 'Skelbimai', noNews: 'Skelbimų nėra.',
      week: 'Ši savaitė', weekFree: 'Paskaitų nėra',
      cancelled: 'Atšaukta', changed: 'Pakeista auditorija', extra: 'Papildoma paskaita', online: 'Nuotoliu',
      updated: 'Tvarkaraštis atnaujintas {d}', loadError: 'Nepavyko įkelti tvarkaraščio. Patikrinkite ryšį.', retry: 'Bandyti dar kartą',
      classesToday: 'Šiandienos paskaitos', nextDeadline: 'Artimiausias terminas', none: 'Nėra', latest: 'Naujausias skelbimas', noNewsShort: 'Skelbimų dar nėra',
      weekBtn: 'Atidaryti savaitę', weekOf: 'Savaitė', roomChanges: 'Auditorijų pakeitimai šiandien', asPlanned: 'Viskas pagal planą', changesN: 'Patikrinkite: {n}',
      dueSoonTile: 'Artimiausi terminai', thisWeek: 'Savaitė trumpai', privateT: 'Privatu', privateS: 'Jokios reklamos ar sekimo. Tik grupės informacija.',
      lightDark: 'Šviesus ir tamsus režimas', admin: 'Seniūno prisijungimas', madeBy: 'Sukūrė Rachit Mudaliar', group: 'Grupė PSe-6', updatedShort: 'Atnaujinta {d}',
      close: 'Uždaryti', weekShort: 'Savaitė', prevWeek: 'Ankstesnė savaitė', nextWeek: 'Kita savaitė', signIn: 'Prisijungti', signInAs: 'Prisijungti kaip', roleAdmin: 'Seniūnas / administratorius', roleLecturer: 'Dėstytojas', roleStudent: 'Studentas', soon: 'Netrukus', showH: 'Jūsų grupė, visada naujausia.', showP: 'Šiandienos paskaitos, auditorijos, terminai ir pakeitimai viename puslapyje, lietuvių ir anglų kalbomis.',
      ctaH: 'Sukurta PSe-6.', ctaP: 'Kauno kolegijos studento projektas. Sukūrė Rachit Mudaliar.',
      projectName: 'PSe-6 Academic Information Integration and Cohort Hub', projectLine: 'Software Systems Engineering · pirmo semestro projektas', lecturerLine: 'Dėstytoja: Dalė Lukšaitė', schoolLine: 'Kauno kolegija', studentLine: 'Studentas: Rachit Mudaliar · Grupė PSe-6', ctaBtn: 'Mano svetainė', phone: 'Šiandien\n{n} paskaitos', mins: 'po {t}',
      days: ['Pr', 'An', 'Tr', 'Kt', 'Pn'],
      hr: 'val.', min: 'min.', langName: 'Lietuvių', skip: 'Pereiti į turinį',
      desc: 'PSe-6 tvarkaraštis, terminai ir pakeitimai.'
    }
  };
  window.I18N = {
    langs: ['en', 'lt'],
    t: function (lang, key, vars) {
      var s = (TEXT[lang] && TEXT[lang][key]) || TEXT.en[key] || key;
      if (typeof s !== 'string') return s;
      if (vars) Object.keys(vars).forEach(function (k) { s = s.replace('{' + k + '}', vars[k]); });
      return s;
    }
  };
})();
