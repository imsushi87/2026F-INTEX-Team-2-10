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
  // matchMedia is checked because very old browsers lack it; they keep whatever theme the head script set.
  var media = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;

  // The theme the visitor chose before ('light' / 'dark'), or null if they never pressed the toggle.
  function saved() {
    // try/catch: localStorage throws in some private-browsing modes and when storage is blocked.
    try { return localStorage.getItem(KEY); } catch (e) { return null; }
  }

  // Switch the page theme (CSS uses [data-theme]) and keep each button's pressed state and tooltip in step.
  function apply(theme) {
    root.setAttribute('data-theme', theme);
    var dark = theme === 'dark';
    buttons.forEach(function (b) {
      b.setAttribute('aria-pressed', String(dark));
      b.title = dark ? 'Switch to light theme' : 'Switch to dark theme';
    });
  }

  // Sync the buttons with whatever the inline head script already chose.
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
    // addListener is the older Safari (before 14) spelling of the same API.
    if (media.addEventListener) media.addEventListener('change', onChange);
    else if (media.addListener) media.addListener(onChange);
  }
})();
