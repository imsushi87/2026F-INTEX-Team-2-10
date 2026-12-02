/**
 * site.js — small progressive enhancements for the public site.
 * Every feature here is optional: pages work fully without JavaScript.
 *   1. Mobile menu toggle
 *   2. Cookie banner without a page reload
 *   3. Inquiry form: show only the fields that apply to the chosen type
 *   4. Path cards pre-select the inquiry type without reloading
 *   5. Focus the error summary after a failed submit
 */
(function () {
  // 1. Mobile menu ----------------------------------------------------------
  var toggle = document.querySelector('.nav-toggle');
  var nav = document.getElementById('primary-nav');
  if (toggle && nav) {
    var setOpen = function (open) {
      toggle.setAttribute('aria-expanded', String(open));
      nav.classList.toggle('is-open', open);
    };
    toggle.addEventListener('click', function () {
      setOpen(toggle.getAttribute('aria-expanded') !== 'true');
    });
    // Escape closes the menu and returns focus to the button (keyboard users).
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && nav.classList.contains('is-open')) { setOpen(false); toggle.focus(); }
    });
  }

  // 2. Cookie banner ---------------------------------------------------------
  var banner = document.querySelector('.cookie-banner form');
  if (banner && window.fetch) {
    banner.addEventListener('submit', function (e) {
      e.preventDefault();
      var choice = (e.submitter && e.submitter.value) || 'essential';
      fetch('/cookie-consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: 'choice=' + encodeURIComponent(choice),
      }).finally(function () { banner.parentNode.remove(); });
    });
  }

  // 3. Conditional inquiry fields --------------------------------------------
  var typeSelect = document.getElementById('type');
  var conditional = document.querySelectorAll('[data-show-for]');
  function syncFields() {
    var type = typeSelect.value;
    conditional.forEach(function (el) {
      var show = !type || el.dataset.showFor.split(',').indexOf(type) > -1;
      // Fields marked data-needs-type (e.g. university program) wait until a type is chosen.
      if (!type && el.hasAttribute('data-needs-type')) show = false;
      el.hidden = !show;
      // Disabled fields aren't submitted, so hidden answers never reach the server.
      el.querySelectorAll('input, select, textarea').forEach(function (i) { i.disabled = !show; });
    });
    document.querySelectorAll('.path-card').forEach(function (card) {
      var link = card.querySelector('[data-pick-type]');
      card.classList.toggle('is-selected', !!link && link.dataset.pickType === type);
    });
  }
  if (typeSelect && conditional.length) {
    typeSelect.addEventListener('change', syncFields);
    syncFields();
  }

  // US state only shows when the country is United States (INQUIRY.StateID).
  var country = document.getElementById('country');
  var byCountry = document.querySelectorAll('[data-show-country]');
  function syncCountry() {
    byCountry.forEach(function (el) {
      var show = country.value === el.dataset.showCountry;
      el.hidden = !show;
      el.querySelectorAll('input, select').forEach(function (i) { i.disabled = !show; });
    });
  }
  if (country && byCountry.length) {
    country.addEventListener('change', syncCountry);
    syncCountry();
  }

  // 4. Path cards: choose a type and jump to the form -------------------------
  document.querySelectorAll('[data-pick-type]').forEach(function (link) {
    link.addEventListener('click', function (e) {
      if (!typeSelect) return;
      e.preventDefault();
      typeSelect.value = link.dataset.pickType;
      syncFields();
      document.getElementById('inquiry').scrollIntoView({ behavior: 'smooth' });
      document.getElementById('contactFirst').focus({ preventScroll: true });
      history.replaceState(null, '', '?type=' + link.dataset.pickType + '#inquiry');
    });
  });

  // 5. Error summary --------------------------------------------------------
  var summary = document.getElementById('error-summary');
  if (summary) summary.focus();
})();
