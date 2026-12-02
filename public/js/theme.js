/**
 * theme.js — light/dark theme switch for the public site and admin portal.
 * The inline script in partials/brand-head.ejs sets data-theme before first paint;
 * this file wires up the toggle button(s) and remembers the visitor's choice.
 * Until someone presses the toggle, the site keeps following the device setting.
 */
(function () {
  var root = document.documentElement;
  var KEY = 'srca-theme';
  var buttons = Array.prototype.slice.call(document.querySelectorAll('[data-theme-toggle]'));
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  function saved() {
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }

  function apply(theme) {
    root.setAttribute('data-theme', theme);
    var dark = theme === 'dark';
    buttons.forEach(function (b) {
      b.setAttribute('aria-pressed', String(dark));
      b.title = dark ? 'Switch to light theme' : 'Switch to dark theme';
    });
  }

  apply(root.getAttribute('data-theme') === 'dark' ? 'dark' : 'light');

  buttons.forEach(function (b) {
    b.addEventListener('click', function () {
      var next = root.getAttribute('data-theme') === 'dark' ? 'light' : 'dark';
      apply(next);
      try { localStorage.setItem(KEY, next); } catch (e) { /* private mode: choice lasts this page only */ }
    });
  });

  // Follow the device setting live, unless the visitor picked a theme themselves.
  if (media) {
    var onChange = function (e) {
      var s = saved();
      if (s !== 'light' && s !== 'dark') apply(e.matches ? 'dark' : 'light');
    };
    if (media.addEventListener) media.addEventListener('change', onChange);
    else if (media.addListener) media.addListener(onChange);
  }
})();
