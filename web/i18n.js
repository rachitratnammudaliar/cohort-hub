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
      hr: 'val.', min: 'min.', langName: 'Lietuvių', skip: 'Pereiti į turinį',
      desc: 'PSe-6 tvarkaraštis, terminai ir pakeitimai.'
    }
  };
  window.I18N = {
    langs: ['en', 'lt'],
    t: function (lang, key, vars) {
      var s = (TEXT[lang] && TEXT[lang][key]) || TEXT.en[key] || key;
      if (vars) Object.keys(vars).forEach(function (k) { s = s.replace('{' + k + '}', vars[k]); });
      return s;
    }
  };
})();
