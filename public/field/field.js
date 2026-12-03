/**
 * field.js — the field app's screens (login, home, new entry, waiting to send).
 *
 * How it works, simply:
 *  1. Everything a worker records is saved on the phone first (Outbox, IndexedDB).
 *  2. When there's signal, the outbox sends entries to the server one by one.
 *  3. Each entry has an ID made on the phone, so sending twice never makes duplicates.
 *  4. Photos are shrunk on the phone (about 150 KB) before they're saved or sent.
 */
(function () {
  'use strict';
  // Data the server put in the page (projects, businesses, entry types, metric types,
  // consent methods), so the app can build its dropdowns with no network request.
  var boot = JSON.parse(document.getElementById('boot').textContent);
  var USER_KEY = 'srca-field-user';
  var $ = function (id) { return document.getElementById(id); };

  // ---------- small helpers ----------
  // Read (one argument) or write (two arguments) a small JSON value in localStorage.
  // null deletes it. Wrapped in try/catch because private browsing can block storage.
  function store(key, val) {
    try {
      if (val === undefined) return JSON.parse(localStorage.getItem(key) || 'null');
      if (val === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { return null; }
  }
  // Create an element with an optional class and text (textContent, never innerHTML,
  // so names typed by staff can't inject HTML).
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  // Today's date as YYYY-MM-DD in the phone's own time zone (Solomon Islands time),
  // the format <input type="date"> and FIELDENTRY.EntryDate use.
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  // "5 min ago" style text for the last-sync labels.
  function ago(ts) {
    if (!ts) return 'never';
    var s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' hr ago';
    return new Date(ts).toLocaleDateString();
  }
  function kb(bytes) { return Math.round(bytes / 1024) + ' KB'; }
  // The project or business name for an entry, looked up from the boot data
  // (falls back to the name saved with the entry if it has since been removed).
  function targetName(e) {
    var list = e.projectId ? boot.projects : boot.businesses, id = e.projectId || e.businessId;
    var x = list.filter(function (t) { return t.id === id; })[0];
    return x ? x.name : (e.targetName || '');
  }
  var toastTimer;
  // Short message at the bottom of the screen that hides itself after 2.6 seconds.
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }

  // ---------- screens ----------
  var current = null;
  // Switch screens: all four live in one page and only one is visible at a time.
  // Also hides the tab bar on the login screen and marks the current tab for screen readers.
  function show(name) {
    current = name;
    ['login', 'home', 'new', 'queue'].forEach(function (v) { $('view-' + v).hidden = v !== name; });
    $('tabbar').hidden = name === 'login';
    $('field-sign-out').hidden = name === 'login';
    document.querySelectorAll('#tabbar [data-go]').forEach(function (b) {
      if (b.dataset.go === name) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    window.scrollTo(0, 0);
    if (name === 'home') renderHome();
    if (name === 'queue') renderQueue();
  }
  document.querySelectorAll('#tabbar [data-go]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (b.dataset.go === 'new') return startEntry();
      show(b.dataset.go);
    });
  });

  // ---------- signal badge ----------
  // Online / Offline badge in the top bar. Going online also triggers a sync.
  function updateNet() {
    var on = navigator.onLine;
    $('net').textContent = on ? 'Online' : 'Offline';
    $('net').classList.toggle('online', on);
    if (current === 'login') $('login-offline').hidden = on;
  }
  window.addEventListener('online', function () { updateNet(); syncNow(); });
  window.addEventListener('offline', updateNet);

  // ---------- Screen 13: login ----------
  // Real staff sign-in: email + password + 6-digit code from the authenticator app,
  // checked by the server (POST /api/field/login), which sets the session cookie.
  // The first sign-in needs signal; after that the app opens offline, and entries
  // sync while the 14-day session lasts. Entries are never lost if it expires.
  $('login-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var email = $('login-email').value.trim(), pw = $('login-password').value, code = $('login-code').value.trim();
    var err = $('login-error'), btn = ev.submitter || $('login-form').querySelector('button');
    function showErr(msg) { err.textContent = msg; err.hidden = false; }
    if (!navigator.onLine) return showErr('No signal. Sign in once with signal, then the app works offline.');
    if (!/^[^@\s]+@[^@\s]+$/.test(email) || !pw) return showErr('Enter your email and password.');
    if (!/^\d{6}$/.test(code.replace(/\s/g, ''))) return showErr('Enter the 6-digit code from your authenticator app.');
    err.hidden = true;
    btn.disabled = true;
    fetch('/api/field/login', {
      method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: email, password: pw, code: code }),
    }).then(function (r) {
      return r.json().catch(function () { return {}; }).then(function (data) {
        if (!r.ok) throw new Error(data.error || 'Couldn’t sign in. Please try again.');
        store(USER_KEY, { name: data.name, email: data.email });
        Outbox.authRequired = false;
        $('login-password').value = ''; $('login-code').value = '';
        show('home'); syncNow();
      });
    }).catch(function (e) {
      showErr(navigator.onLine ? e.message : 'No signal. Sign in once with signal, then the app works offline.');
    }).finally(function () { btn.disabled = false; });
  });
  /** Saved session expired or account switched off: keep entries, ask to sign in again. */
  function signInAgain() {
    store(USER_KEY, null);
    show('login');
    $('login-error').textContent = 'Please sign in again to send your entries. They’re safe on this phone.';
    $('login-error').hidden = false;
  }
  // The signed-in worker's name and email, saved at sign-in so the app opens offline.
  function user() { return store(USER_KEY); }

  // ---------- Screen 14: home ----------
  // Fill the home screen: greeting, number waiting to send, today's count and the 3 latest entries.
  function renderHome() {
    var u = user();
    $('user-name').textContent = u ? u.name.split(' ')[0] : 'there';
    Outbox.all().then(function (list) {
      var waiting = list.filter(function (e) { return e.status !== 'sent'; }).length;
      var todayCount = list.filter(function (e) { return e.entryDate === today(); }).length;
      $('pending-count').textContent = waiting;
      $('tab-count').textContent = waiting;
      $('home-summary').textContent = todayCount ? todayCount + ' recorded today. Nice work.' : 'Nothing recorded today yet.';
      var ul = $('recent-list'); ul.textContent = '';
      if (!list.length) ul.appendChild(el('li', 'empty', 'Your entries will show here.'));
      list.slice(0, 3).forEach(function (e) { ul.appendChild(itemRow(e, false)); });
    });
    Outbox.getMeta('lastSync').then(function (ts) { $('last-sync').textContent = 'Last sync: ' + ago(ts); });
  }
  document.querySelectorAll('[data-new]').forEach(function (b) {
    b.addEventListener('click', function () { startEntry(b.dataset.new); });
  });
  $('sync-btn').addEventListener('click', function () { syncNow(true); });
  // Sign out needs signal so the server can end the session; entries in the outbox are kept.
  $('field-sign-out').addEventListener('click', function () {
    var button = this;
    if (!navigator.onLine) {
      toast('Connect to the internet to sign out.');
      return;
    }
    button.disabled = true;
    fetch('/api/field/logout', { method: 'POST', credentials: 'same-origin' })
      .then(function (response) {
        if (!response.ok) throw new Error('Sign-out failed');
        store(USER_KEY, null);
        Outbox.authRequired = true;
        $('login-form').reset();
        $('login-error').hidden = true;
        show('login');
        updateNet();
        $('login-email').focus();
        toast('Signed out');
      }).catch(function () {
        toast('Couldn’t sign out. Check your connection and try again.');
      }).finally(function () {
        button.disabled = false;
      });
  });

  // One row in the Recent / Waiting lists.
  var BADGES = { waiting: ['b-waiting', 'Waiting'], sending: ['b-sending', 'Sending…'], sent: ['b-sent', 'Sent ✓'], failed: ['b-failed', 'Will retry'] };
  function itemRow(e, withActions) {
    var li = el('li', 'item');
    var top = el('div', 'item-title');
    top.appendChild(el('span', null, e.entryType + ' · ' + targetName(e)));
    var photoPending = e.serverStatus === 'saved' && e.photo && !e.photoSent;
    var b = BADGES[e.status] || BADGES.waiting;
    top.appendChild(el('span', 'badge ' + b[0], b[1]));
    li.appendChild(top);
    var meta = e.entryDate + (e.metrics && e.metrics.length ? ' · ' + e.metrics.length + ' number' + (e.metrics.length > 1 ? 's' : '') : '') + (e.photo ? ' · photo ' + kb(e.photo.size) : '');
    li.appendChild(el('div', 'item-meta', meta));
    if (photoPending) {
      li.appendChild(el('div', 'item-meta', e.status === 'sending' ? 'Entry received. Sending photo…' : 'Entry received. Photo still waiting.'));
    }
    if (withActions && e.status === 'failed' && e.error) li.appendChild(el('div', 'item-meta', 'Reason: ' + e.error));
    if (e.conflict) li.appendChild(el('p', 'conflict', 'This entry was changed in the office too. Staff will pick which version to keep.'));
    if (withActions && e.status !== 'sent' && e.status !== 'sending') {
      var edit = el('button', 'btn btn-outline btn-small', 'Edit');
      edit.type = 'button';
      edit.setAttribute('aria-label', 'Edit ' + e.entryType + ' entry from ' + e.entryDate);
      edit.addEventListener('click', function () { startEntry(null, e); });
      li.appendChild(edit);
    }
    return li;
  }

  // ---------- Screen 16: waiting to send ----------
  // Everything not yet sent, with Edit buttons and the reason for any failure.
  function renderQueue() {
    Outbox.all().then(function (list) {
      var todo = list.filter(function (e) { return e.status !== 'sent'; });
      var ul = $('queue-list'); ul.textContent = '';
      if (!todo.length) ul.appendChild(el('li', 'empty', 'All caught up. Everything has been sent.'));
      todo.forEach(function (e) { ul.appendChild(itemRow(e, true)); });
      $('tab-count').textContent = todo.length;
      $('retry-btn').hidden = !todo.length;
    });
    Outbox.getMeta('lastSync').then(function (ts) { $('queue-sync').textContent = 'Last successful sync: ' + ago(ts); });
  }
  $('retry-btn').addEventListener('click', function () { syncNow(true); });

  // ---------- syncing ----------
  // Redraw whichever list screen is showing after the outbox changes.
  function refresh() { if (current === 'home') renderHome(); if (current === 'queue') renderQueue(); }
  // Send the outbox now. manual = the worker tapped a button, so show a result message.
  // Does nothing while signed out or offline (entries stay safe on the phone).
  function syncNow(manual) {
    if (!user() || $('field-sign-out').disabled) return Promise.resolve();
    if (!navigator.onLine) { if (manual) toast('No signal. Entries are safe on this phone.'); refresh(); return Promise.resolve(); }
    refresh();
    return Outbox.sync().then(function () {
      if (Outbox.authRequired) { signInAgain(); return; }
      return Outbox.all().then(function (list) {
        var left = list.filter(function (e) { return e.status !== 'sent'; }).length;
        if (manual) toast(left ? left + ' still waiting. Will retry.' : 'All sent ✓');
        refresh();
      });
    });
  }
  // Ask the phone to send in the background when signal returns, even if the app is closed (Android Chrome).
  function askBackgroundSync() {
    if (!('serviceWorker' in navigator)) return;
    navigator.serviceWorker.ready.then(function (reg) {
      if (reg.sync) return reg.sync.register('send-outbox');
    }).catch(function () {});
  }

  // ---------- Screen 15: new entry ----------
  var step = 1, editing = null, photoBlob = null, coords = null;
  var form = $('entry-form');

  // Project or business picker: one dropdown, two groups. The value says which
  // FIELDENTRY column it fills ("project:1" -> ProjectID 1, "business:2" -> BusinessID 2).
  (function fillPicker() {
    var sel = $('f-project');
    sel.appendChild(Object.assign(el('option', null, 'Choose…'), { value: '' }));
    [['Projects', 'project', boot.projects], ['Businesses', 'business', boot.businesses]].forEach(function (g) {
      var og = document.createElement('optgroup'); og.label = g[0];
      g[2].forEach(function (x) { var o = el('option', null, x.name); o.value = g[1] + ':' + x.id; og.appendChild(o); });
      sel.appendChild(og);
    });
    boot.entryTypes.forEach(function (t) { var o = el('option', null, t); o.value = t; $('f-type').appendChild(o); });
    boot.consentMethods.forEach(function (m) { var o = el('option', null, m); o.value = m; $('c-method').appendChild(o); });
  })();

  // Number boxes come from the METRICTYPE list, each labelled with its Unit.
  // Metrics suggested for the entry type show first; the rest sit under "Add another number".
  function metricBox(mt) {
    var wrap = el('div', 'metric');
    var id = 'm-' + mt.id;
    var label = el('label', null, mt.name + ' ');
    label.htmlFor = id;
    label.appendChild(el('span', 'muted', '(' + mt.unit + ')'));
    var input = document.createElement('input');
    input.id = id; input.type = 'number'; input.inputMode = 'decimal'; input.min = '0'; input.step = 'any';
    input.dataset.metric = mt.id;
    wrap.appendChild(label); wrap.appendChild(input);
    return wrap;
  }
  function buildMetrics(type, values) {
    var main = $('metric-boxes'), more = $('metric-more');
    main.textContent = ''; more.textContent = '';
    var extra = 0;
    boot.metricTypes.forEach(function (mt) {
      var box = metricBox(mt);
      var v = values && values[mt.id];
      if (v != null) box.querySelector('input').value = v;
      if (mt.showFor.indexOf(type) > -1) main.appendChild(box);
      else { more.appendChild(box); extra++; if (v != null) $('more-metrics').open = true; }
    });
    $('more-metrics').hidden = !extra;
  }

  // Consent: one row per person pictured (PHOTOCONSENT).
  var personCount = 0;
  // Add one "person in the photo" box (name, child checkbox, guardian names).
  // Guardian fields only appear for children, matching PHOTOCONSENT.IsMinor.
  function addPerson(p) {
    p = p || {};
    var n = ++personCount;
    var box = el('fieldset', 'person');
    box.appendChild(el('legend', null, 'Person ' + n));
    function field(key, text, val) {
      var id = 'p' + n + '-' + key;
      var l = el('label', null, text); l.htmlFor = id;
      var i = document.createElement('input'); i.id = id; i.maxLength = 50; i.dataset.key = key; i.value = val || '';
      box.appendChild(l); box.appendChild(i);
    }
    field('consentFirst', 'First name', p.consentFirst);
    field('consentLast', 'Last name', p.consentLast);
    var minor = el('label', 'check');
    var cb = document.createElement('input'); cb.type = 'checkbox'; cb.dataset.key = 'isMinor'; cb.checked = !!p.isMinor;
    minor.appendChild(cb); minor.appendChild(document.createTextNode(' This person is a child (under 18)'));
    box.appendChild(minor);
    var g = el('div', 'guardian'); g.hidden = !p.isMinor;
    var before = box.children.length;
    field('guardianFirst', 'Parent or guardian first name', p.guardianFirst);
    field('guardianLast', 'Parent or guardian last name', p.guardianLast);
    while (box.children.length > before) g.appendChild(box.children[before]);
    box.appendChild(g);
    cb.addEventListener('change', function () { g.hidden = !cb.checked; });
    if (n > 1) {
      var rm = el('button', 'btn btn-outline btn-small', 'Remove person ' + n);
      rm.type = 'button';
      rm.addEventListener('click', function () { box.remove(); });
      box.appendChild(rm);
    }
    $('people').appendChild(box);
  }
  $('add-person').addEventListener('click', function () { addPerson(); $('people').lastChild.querySelector('input').focus(); });
  // Turn the person boxes back into PHOTOCONSENT-shaped objects for saving.
  function readPeople() {
    return Array.prototype.map.call($('people').querySelectorAll('.person'), function (box) {
      var p = {};
      box.querySelectorAll('[data-key]').forEach(function (i) { p[i.dataset.key] = i.type === 'checkbox' ? i.checked : i.value.trim(); });
      if (!p.isMinor) { p.guardianFirst = null; p.guardianLast = null; }
      return p;
    });
  }

  // Open the New entry screen, either blank (with the last project used preselected)
  // or filled with an existing entry from the outbox for editing before it is sent.
  function startEntry(type, existing) {
    form.reset();
    editing = existing || null; photoBlob = null; coords = null;
    var target = existing ? (existing.projectId ? 'project:' + existing.projectId : 'business:' + existing.businessId) : (store('srca-last-target') || '');
    $('f-project').value = target;
    $('f-type').value = existing ? existing.entryType : (type || 'Visit');
    $('f-date').value = existing ? existing.entryDate : today();
    $('f-date').max = today();
    $('loc-text').textContent = 'Not captured yet';
    var values = {};
    if (existing) {
      (existing.metrics || []).forEach(function (m) { values[m.metricTypeId] = m.value; });
      $('f-note').value = existing.note || '';
      if (existing.latitude != null) { coords = { lat: existing.latitude, lng: existing.longitude }; $('loc-text').textContent = coords.lat + ', ' + coords.lng; }
      photoBlob = existing.photo || null;
      $('f-caption').value = existing.photoCaption || '';
      $('c-method').value = (existing.consents && existing.consents[0] && existing.consents[0].consentMethod) || boot.consentMethods[0];
      $('c-recorded').checked = !!(existing.consents && existing.consents.length);
    }
    buildMetrics($('f-type').value, values);
    $('people').textContent = ''; personCount = 0;
    ((existing && existing.consents && existing.consents.length) ? existing.consents : [null]).forEach(addPerson);
    showPhoto();
    goStep(1);
    show('new');
  }
  // Changing the entry type reorders the number boxes but keeps anything already typed.
  $('f-type').addEventListener('change', function () {
    var values = {};
    form.querySelectorAll('[data-metric]').forEach(function (i) { if (i.value !== '') values[i.dataset.metric] = i.value; });
    buildMetrics(this.value, values);
  });

  // Show step n of 3 and update the dots, labels and button text.
  function goStep(n) {
    step = n;
    form.querySelectorAll('[data-step]').forEach(function (f) { f.hidden = Number(f.dataset.step) !== n; });
    form.querySelectorAll('[data-dot]').forEach(function (d) { d.classList.toggle('on', Number(d.dataset.dot) <= n); });
    $('step-label').textContent = 'Step ' + n + ' of 3';
    $('back-btn').textContent = n === 1 ? 'Cancel' : 'Back';
    $('next-btn').textContent = n === 3 ? (editing ? 'Save changes' : 'Save entry') : 'Next';
    $('form-error').hidden = true;
    if (n === 2) $('note-label').textContent = $('f-type').value === 'Story' ? 'The story (required)' : 'Short note (optional)';
    if (n === 3) updateConsent();
  }

  // Show a form error and move focus to the field that needs fixing (accessibility).
  function fail(msg, focusEl) {
    $('form-error').textContent = msg; $('form-error').hidden = false;
    if (focusEl) (typeof focusEl === 'string' ? $(focusEl) : focusEl).focus();
    return false;
  }
  // Check the current step before moving on. Mirrors the server's checks so workers
  // get instant feedback offline; the server still validates everything again.
  function validStep(n) {
    if (n === 1) {
      if (!$('f-project').value) return fail('Choose a project or business.', 'f-project');
      if (!$('f-date').value) return fail('Pick the date.', 'f-date');
      if ($('f-date').value > today()) return fail('The date can’t be in the future.', 'f-date');
    }
    if (n === 2) {
      var bad = Array.prototype.filter.call(form.querySelectorAll('[data-metric]'), function (i) { return i.value !== '' && !(Number(i.value) >= 0); })[0];
      if (bad) return fail('Numbers must be 0 or more.', bad);
      if ($('f-type').value === 'Story' && $('f-note').value.trim().length < 10) return fail('Write a few words about the story.', 'f-note');
    }
    if (n === 3 && photoBlob) {
      if (!$('f-caption').value.trim()) return fail('Describe the photo in a few words.', 'f-caption');
      var people = readPeople();
      var boxes = $('people').querySelectorAll('.person');
      for (var i = 0; i < people.length; i++) {
        var p = people[i], box = boxes[i];
        if (!p.consentFirst) return fail('Enter the first name of person ' + (i + 1) + '.', box.querySelector('[data-key="consentFirst"]'));
        if (!p.consentLast) return fail('Enter the last name of person ' + (i + 1) + '.', box.querySelector('[data-key="consentLast"]'));
        if (p.isMinor && (!p.guardianFirst || !p.guardianLast)) return fail('A parent or guardian must give consent for a child. Enter their name.', box.querySelector('[data-key="guardianFirst"]'));
      }
      if (!$('c-recorded').checked) return fail('Confirm that everyone agreed, or remove the photo.', 'c-recorded');
    }
    return true;
  }
  // Consent and caption fields only matter when there is a photo.
  function updateConsent() {
    $('consent-box').hidden = !photoBlob;
    $('photo-extra').hidden = !photoBlob;
  }

  $('back-btn').addEventListener('click', function () {
    if (step === 1) show('home'); else goStep(step - 1);
  });
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!validStep(step)) return;
    if (step < 3) return goStep(step + 1);
    saveEntry();
  });

  // GPS: optional (FIELDENTRY.Latitude / Longitude). Without it, the project's location is used.
  $('loc-btn').addEventListener('click', function () {
    if (!navigator.geolocation) return noGps('GPS not available on this phone');
    $('loc-text').textContent = 'Finding you…';
    navigator.geolocation.getCurrentPosition(function (pos) {
      coords = { lat: +pos.coords.latitude.toFixed(6), lng: +pos.coords.longitude.toFixed(6) };
      $('loc-text').textContent = coords.lat + ', ' + coords.lng + ' (±' + Math.round(pos.coords.accuracy) + ' m)';
    }, function () { noGps('Couldn’t get GPS'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 300000 });
  });
  function noGps(why) {
    coords = null;
    $('loc-text').textContent = why + '. That’s OK: we’ll use the project’s location.';
  }

  // Photo: shrink on the phone so it's cheap to send on slow, costly data.
  $('f-photo').addEventListener('change', function () {
    var file = this.files && this.files[0];
    if (!file) return;
    $('photo-size').textContent = 'Shrinking photo…';
    shrink(file).then(function (blob) {
      photoBlob = blob; showPhoto();
      $('photo-size').textContent = 'Photo ready: ' + kb(file.size) + ' → ' + kb(blob.size);
      updateConsent();
    }).catch(function () { $('photo-size').textContent = 'That photo couldn’t be read. Try another.'; });
  });
  // Preview the chosen photo. Old preview URLs are released so memory doesn't build up.
  function showPhoto() {
    var img = $('photo-preview');
    if (img.src && img.src.indexOf('blob:') === 0) URL.revokeObjectURL(img.src);
    if (photoBlob) { img.src = URL.createObjectURL(photoBlob); img.hidden = false; $('photo-label').textContent = 'Change photo'; }
    else { img.removeAttribute('src'); img.hidden = true; $('photo-label').textContent = '＋ Add a photo (optional)'; $('photo-size').textContent = ''; }
    updateConsent();
  }
  // Resize to at most 1024 px on the longest side and re-encode as JPEG, lowering the
  // quality step by step until it is under about 180 KB (or quality reaches 0.4).
  function shrink(file) {
    var MAX = 1024, TARGET = 180 * 1024;
    return new Promise(function (resolve, reject) {
      var img = new Image(), url = URL.createObjectURL(file);
      img.onload = function () {
        URL.revokeObjectURL(url);
        var scale = Math.min(1, MAX / Math.max(img.naturalWidth, img.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
        (function attempt(q) {
          c.toBlob(function (b) {
            if (!b) return reject(new Error('encode'));
            if (b.size > TARGET && q > 0.4) return attempt(q - 0.1);
            resolve(b);
          }, 'image/jpeg', q);
        })(0.72);
      };
      img.onerror = function () { URL.revokeObjectURL(url); reject(new Error('read')); };
      img.src = url;
    });
  }

  // Build the entry in the same shape the sync API expects (named after FIELDENTRY,
  // ENTRYMETRIC and PHOTOCONSENT columns), save it to the outbox, then try to send it.
  function saveEntry() {
    var u = user() || {};
    var target = $('f-project').value.split(':');
    // ENTRYMETRIC rows: one per number filled in.
    var metrics = [];
    form.querySelectorAll('[data-metric]').forEach(function (i) {
      if (i.value !== '') metrics.push({ metricTypeId: Number(i.dataset.metric), value: Number(i.value) });
    });
    var method = $('c-method').value;
    var consents = photoBlob ? readPeople().map(function (p) {
      return Object.assign(p, { consentDate: today(), consentMethod: method });
    }) : [];
    var base = editing || { deviceEntryId: Outbox.newId(), version: 0, createdAt: Date.now() };
    var photoChanged = !editing || editing.photo !== photoBlob;
    var entry = Object.assign({}, base, {
      // An edit bumps Version. If the server already has this entry, it compares
      // baseVersion with its own Version to spot changes made in the office meanwhile.
      version: base.version + 1,
      baseVersion: editing && editing.serverStatus === 'saved' ? editing.version : 1,
      serverStatus: null,
      createdOnDevice: base.createdOnDevice || new Date(base.createdAt).toISOString(),
      entryDate: $('f-date').value, recordedBy: u.name || 'Field staff',
      projectId: target[0] === 'project' ? Number(target[1]) : null,
      businessId: target[0] === 'business' ? Number(target[1]) : null,
      targetName: $('f-project').selectedOptions[0].textContent,
      entryType: $('f-type').value,
      metrics: metrics, note: $('f-note').value.trim(),
      latitude: coords ? coords.lat : null, longitude: coords ? coords.lng : null,
      photo: photoBlob, photoCaption: photoBlob ? $('f-caption').value.trim() : '',
      photoSent: photoChanged ? false : !!(editing && editing.photoSent),
      consents: consents, status: 'waiting', error: null, conflict: false,
    });
    store('srca-last-target', $('f-project').value);
    Outbox.put(entry).then(function () {
      toast(editing ? 'Changes saved on phone' : 'Saved on phone ✓');
      editing = null;
      askBackgroundSync();
      show('home');
      syncNow();
    }).catch(function () { fail('Couldn’t save on this phone. Is storage full?'); });
  }

  // ---------- start up ----------
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/field/sw.js', { scope: '/field' }).catch(function () {});
    navigator.serviceWorker.addEventListener('message', function (ev) {
      if (ev.data === 'outbox-updated') refresh();
    });
  }
  updateNet();
  // Offline start: open home if someone signed in before on this phone, else login.
  function openSavedView() {
    show(user() ? 'home' : 'login');
    updateNet();
  }

  if (navigator.onLine) {
    // The portal and field app share a session. Keep the cached app shell free
    // of staff data and check the live session before showing the field home.
    var sessionCheck = new AbortController();
    var sessionTimeout = setTimeout(function () { sessionCheck.abort(); }, 5000);
    fetch('/api/field/me', {
      credentials: 'same-origin', cache: 'no-store', signal: sessionCheck.signal,
    }).then(function (response) {
      if (response.status === 401 || response.status === 403) {
        if (user()) signInAgain(); else openSavedView();
        return;
      }
      if (!response.ok) throw new Error('Couldn’t check the staff session');
      return response.json().then(function (staff) {
        store(USER_KEY, { name: staff.name, email: staff.email });
        Outbox.authRequired = false;
        show('home');
        syncNow();
      });
    }).catch(openSavedView).finally(function () { clearTimeout(sessionTimeout); });
  } else {
    openSavedView();
  }
  // Keep trying every 30 seconds while the app is open, in case signal comes and goes.
  setInterval(function () { if (navigator.onLine) syncNow(); }, 30000);
})();
