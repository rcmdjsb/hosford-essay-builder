/* Sets app mode before first paint so Student View has zero flash of teacher UI */
(function () {
  'use strict';
  var params = new URLSearchParams(window.location.search);
  document.documentElement.setAttribute(
    'data-app-mode',
    params.get('mode') === 'student' ? 'student' : 'teacher'
  );
})();
