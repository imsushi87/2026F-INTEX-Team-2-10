/**
 * site.js — small progressive enhancements for the public site.
 * Every feature here is optional: pages work fully without JavaScript.
 *   1. Mobile menu toggle
 *   2. Cookie banner without a page reload
 *   3. Inquiry form: show only the fields that apply to the chosen type
 *   4. Path cards pre-select the inquiry type without reloading
 *   5. Focus the error summary after a failed submit
 *
 * Decisions:
 * - Plain ES5 style (var, function) with no build step or library, so older phones
 *   run it and there is nothing extra to download.
 * - Wrapped in an IIFE so nothing leaks into the global scope.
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
      // Fall back to 'essential' (the privacy-safe choice) if the browser can't say which button was pressed.
      var choice = (e.submitter && e.submitter.value) || 'essential';
      fetch('/cookie-consent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Accept: 'application/json' },
        body: 'choice=' + encodeURIComponent(choice),
      // Hide the banner even if the request fails; it reappears next visit, which is better than blocking the page.
      }).finally(function () { banner.parentNode.remove(); });
    });
  }

  // 3. Conditional inquiry fields --------------------------------------------
  var typeSelect = document.getElementById('type');
  var conditional = document.querySelectorAll('[data-show-for]');
  function syncFields() {
    var type = typeSelect.value;
    conditional.forEach(function (el) {
      // With no type chosen yet, show everything rather than hide fields people might need.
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
      // replaceState keeps the URL shareable and the Back button sane without adding a history entry.
      history.replaceState(null, '', '?type=' + link.dataset.pickType + '#inquiry');
    });
  });

  // Keep the current form in place when a response is lost.
  // A normal form post on a dropped mobile connection leaves a blank error page and the
  // visitor's answers are gone. Sending with fetch lets us keep the page and say what
  // happened. Only used when the browser has every API we need; otherwise the form posts normally.
  var inquiryForm = document.getElementById('inquiry-form');
  if (inquiryForm && window.fetch && window.URLSearchParams && window.AbortController) {
    inquiryForm.addEventListener('submit', function (event) {
      event.preventDefault();
      var button = inquiryForm.querySelector('button[type="submit"]');
      // Disable the button while sending so a double tap cannot send two inquiries.
      if (button.disabled) return;
      button.disabled = true;
      // Clear errors from the last attempt (summary and inline messages, plus their aria links)
      // so screen readers never announce a problem that is already fixed.
      var previous = document.getElementById('error-summary');
      if (previous) previous.remove();
      inquiryForm.querySelectorAll('.field-error').forEach(function (error) {
        var input = document.getElementById(error.id.replace(/-error$/, ''));
        if (input) {
          input.removeAttribute('aria-invalid');
          var description = (input.getAttribute('aria-describedby') || '').split(' ').filter(function (id) {
            return id && id !== error.id;
          }).join(' ');
          if (description) input.setAttribute('aria-describedby', description);
          else input.removeAttribute('aria-describedby');
        }
        error.remove();
      });
      var request = new AbortController();
      // Give up after 20 seconds instead of leaving the visitor waiting on a stalled connection.
      var timeout = setTimeout(function () { request.abort(); }, 20000);
      var answers = new URLSearchParams(new FormData(inquiryForm));
      // Rebuilds the same error summary the server renders (role="alert", focused, links to
      // each field). Uses textContent, never innerHTML, so server messages cannot inject markup.
      function showErrors(errors, email) {
        var alert = document.createElement('div');
        alert.id = 'error-summary';
        alert.className = 'alert alert-error';
        alert.setAttribute('role', 'alert');
        alert.tabIndex = -1;
        if (errors.form) {
          alert.textContent = errors.form;
          if (email) {
            var contact = document.createElement('a');
            contact.href = 'mailto:' + email;
            contact.textContent = 'Email us';
            alert.append(' ', contact, '.');
          }
        } else {
          var list = document.createElement('ul');
          Object.keys(errors).forEach(function (field) {
            var item = document.createElement('li');
            var target = document.getElementById(field);
            if (target) {
              var link = document.createElement('a');
              link.href = '#' + field;
              link.textContent = errors[field];
              link.addEventListener('click', function (event) {
                event.preventDefault();
                target.focus();
              });
              item.appendChild(link);
              var container = target.closest('.field');
              if (container) {
                var inline = document.createElement('p');
                inline.className = 'field-error';
                inline.id = field + '-error';
                inline.textContent = errors[field];
                target.setAttribute('aria-invalid', 'true');
                var description = target.getAttribute('aria-describedby');
                target.setAttribute('aria-describedby', description ? description + ' ' + inline.id : inline.id);
                container.appendChild(inline);
              }
            } else {
              item.textContent = errors[field];
            }
            list.appendChild(item);
          });
          alert.append('Please check your answers:', list);
        }
        inquiryForm.before(alert);
        alert.focus();
      }
      fetch('/get-involved', {
        method: 'POST', headers: { Accept: 'application/json' },
        body: answers, signal: request.signal,
      }).then(function (response) {
        return response.json().then(function (data) {
          if (response.ok && data.next === '/get-involved/thanks') {
            window.location.assign(data.next);
            return;
          }
          if (!data.errors) throw new Error('Missing inquiry response');
          showErrors(data.errors, data.contactEmail);
        });
      }).catch(function () {
        // We can't tell if the server saved it. With a submission token a retry is safe (the server
        // drops duplicates); without one we suggest email so the inquiry isn't sent twice.
        var canRetry = answers.has('submissionToken');
        showErrors({ form: 'We couldn’t confirm whether your inquiry arrived. Your answers are still here. ' +
          (canRetry ? 'Choose Send inquiry again when you have a connection.' : 'Email us to check before sending it again.') },
        canRetry ? null : inquiryForm.dataset.contactEmail);
      }).finally(function () {
        clearTimeout(timeout);
        button.disabled = false;
      });
    });
  }

  // 5. Error summary --------------------------------------------------------
  // After a server-rendered failed submit, move focus to the summary so it is announced first.
  var summary = document.getElementById('error-summary');
  if (summary) summary.focus();
})();
