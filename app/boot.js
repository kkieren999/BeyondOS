// An ES5 startup reporter works before the main launcher code is evaluated.
(function () {
  'use strict';
  function status(message) {
    var panel = document.getElementById('startup');
    var label = document.getElementById('startup-status');
    if (panel && !panel.hidden && label) label.textContent = message;
  }
  window.addEventListener('error', function (event) {
    if (event.message) status('Startup error: ' + String(event.message).slice(0, 220));
  });
  window.setTimeout(function () {
    var label = document.getElementById('startup-status');
    if (label && label.textContent.indexOf('Starting launcher') === 0)
      status('Launcher 0.2.1 could not start. Please report this screen.');
  }, 8000);
})();
