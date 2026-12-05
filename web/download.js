// Download page: highlight the visitor's own computer (Windows or Mac). Mac is the default when unknown.
(function () {
  'use strict';
  var p = (navigator.userAgentData && navigator.userAgentData.platform) || navigator.platform || navigator.userAgent || '';
  var card = document.getElementById(/win/i.test(p) ? 'windows' : 'mac');
  if (card) card.classList.add('is-yours');
})();
