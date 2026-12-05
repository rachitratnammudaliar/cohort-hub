// Download page: highlight the visitor's own device (Android, Windows or Mac). Mac is the default when unknown.
(function () {
  'use strict';
  var ua = navigator.userAgent || '';
  var p = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || ua;
  var id = /android/i.test(ua) || /android/i.test(p) ? 'android' : /win/i.test(p) ? 'windows' : 'mac';
  var card = document.getElementById(id);
  if (card) card.classList.add('is-yours');
})();
