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
  var boot = JSON.parse(document.getElementById('boot').textContent);
  var USER_KEY = 'srca-field-user';
  var $ = function (id) { return document.getElementById(id); };

  // ---------- small helpers ----------
  function store(key, val) {
    try {
      if (val === undefined) return JSON.parse(localStorage.getItem(key) || 'null');
      if (val === null) localStorage.removeItem(key); else localStorage.setItem(key, JSON.stringify(val));
    } catch (e) { return null; }
  }
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }
  function today() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function ago(ts) {
    if (!ts) return 'never';
    var s = Math.round((Date.now() - ts) / 1000);
    if (s < 60) return 'just now';
    if (s < 3600) return Math.round(s / 60) + ' min ago';
    if (s < 86400) return Math.round(s / 3600) + ' hr ago';
    return new Date(ts).toLocaleDateString();
  }
  function kb(bytes) { return Math.round(bytes / 1024) + ' KB'; }
  function projectName(id) {
    var p = boot.projects.filter(function (x) { return x.id === id; })[0];
    return p ? p.name : id;
  }
  var toastTimer;
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }

  // ---------- screens ----------
  var current = null;
  function show(name) {
    current = name;
    ['login', 'home', 'new', 'queue'].forEach(function (v) { $('view-' + v).hidden = v !== name; });
    $('tabbar').hidden = name === 'login';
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
  function updateNet() {
    var on = navigator.onLine;
    $('net').textContent = on ? 'Online' : 'Offline';
    $('net').classList.toggle('online', on);
    if (current === 'login') $('login-offline').hidden = on;
  }
  window.addEventListener('online', function () { updateNet(); syncNow(); });
  window.addEventListener('offline', updateNet);

  // ---------- Screen 13: login ----------
  // Preview only: real staff sign-in (with MFA) plugs in here. The first sign-in
  // needs signal; after that the saved session lets the app open offline.
  $('login-form').addEventListener('submit', function (ev) {
    ev.preventDefault();
    var email = $('login-email').value.trim(), pw = $('login-password').value;
    var err = $('login-error');
    if (!navigator.onLine) { err.textContent = 'No signal. Sign in once with signal, then the app works offline.'; err.hidden = false; return; }
    if (!/^[^@\s]+@[^@\s]+$/.test(email) || !pw) { err.textContent = 'Enter your email and password.'; err.hidden = false; return; }
    err.hidden = true;
    var local = email.split('@')[0].replace(/[._-]+/g, ' ');
    var name = local.replace(/\b\w/g, function (c) { return c.toUpperCase(); });
    store(USER_KEY, { name: name, email: email, signedInAt: Date.now() });
    $('login-password').value = '';
    show('home');
  });
  function user() { return store(USER_KEY); }

  // ---------- Screen 14: home ----------
  function renderHome() {
    var u = user();
    $('user-name').textContent = u ? u.name.split(' ')[0] : 'there';
    Outbox.all().then(function (list) {
      var waiting = list.filter(function (e) { return e.status !== 'sent'; }).length;
      var todayCount = list.filter(function (e) { return e.date === today(); }).length;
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

  // One row in the Recent / Waiting lists.
  var BADGES = { waiting: ['b-waiting', 'Waiting'], sending: ['b-sending', 'Sending…'], sent: ['b-sent', 'Sent ✓'], failed: ['b-failed', 'Will retry'] };
  function itemRow(e, withActions) {
    var li = el('li', 'item');
    var top = el('div', 'item-title');
    top.appendChild(el('span', null, e.type + ' · ' + projectName(e.projectId)));
    var b = BADGES[e.status] || BADGES.waiting;
    top.appendChild(el('span', 'badge ' + b[0], b[1]));
    li.appendChild(top);
    var meta = e.date + (e.photo ? ' · photo ' + kb(e.photo.size) : '') + (e.locationText ? ' · ' + e.locationText : '');
    li.appendChild(el('div', 'item-meta', meta));
    if (withActions && e.status === 'failed' && e.error) li.appendChild(el('div', 'item-meta', 'Reason: ' + e.error));
    if (e.conflict) li.appendChild(el('p', 'conflict', 'This entry was changed in the office too. Staff will pick which version to keep.'));
    if (withActions && e.status !== 'sent' && e.status !== 'sending') {
      var edit = el('button', 'btn btn-outline btn-small', 'Edit');
      edit.type = 'button';
      edit.setAttribute('aria-label', 'Edit ' + e.type + ' entry from ' + e.date);
      edit.addEventListener('click', function () { startEntry(null, e); });
      li.appendChild(edit);
    }
    return li;
  }

  // ---------- Screen 16: waiting to send ----------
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
  function refresh() { if (current === 'home') renderHome(); if (current === 'queue') renderQueue(); }
  function syncNow(manual) {
    if (!navigator.onLine) { if (manual) toast('No signal. Entries are safe on this phone.'); refresh(); return Promise.resolve(); }
    refresh();
    return Outbox.sync().then(function () {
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

  // Fill the dropdowns once from the data embedded in the page (works offline).
  boot.projects.forEach(function (p) {
    var o = el('option', null, p.name); o.value = p.id; $('f-project').appendChild(o);
  });
  boot.entryTypes.forEach(function (t) {
    var o = el('option', null, t); o.value = t; $('f-type').appendChild(o);
  });
  $('f-project').insertBefore(Object.assign(el('option', null, 'Choose…'), { value: '' }), $('f-project').firstChild);

  function startEntry(type, existing) {
    form.reset();
    editing = existing || null; photoBlob = null; coords = null;
    $('f-project').value = existing ? existing.projectId : (store('srca-last-project') || '');
    $('f-type').value = existing ? existing.type : (type || 'Visit');
    $('f-date').value = existing ? existing.date : today();
    $('f-date').max = today();
    $('loc-text').textContent = 'Not captured yet';
    $('loc-manual').hidden = true;
    if (existing) {
      var m = existing.metrics || {};
      $('m-people').value = m.peopleServed != null ? m.peopleServed : '';
      $('m-employees').value = m.employees != null ? m.employees : '';
      $('m-hours').value = m.hours != null ? m.hours : '';
      $('m-revenue').value = m.revenue != null ? m.revenue : '';
      $('f-note').value = existing.note || '';
      coords = existing.location || null;
      if (existing.locationText) $('loc-text').textContent = existing.locationText;
      if (!coords && existing.locationText) { $('loc-manual').hidden = false; $('f-place').value = existing.locationText; }
      photoBlob = existing.photo || null;
      var c = existing.consent || {};
      $('c-recorded').checked = !!c.recorded; $('c-by').value = c.by || '';
      $('c-child').checked = !!c.guardian; $('c-guardian').value = c.guardian || '';
    }
    showPhoto();
    goStep(1);
    show('new');
  }

  function goStep(n) {
    step = n;
    form.querySelectorAll('[data-step]').forEach(function (f) { f.hidden = Number(f.dataset.step) !== n; });
    form.querySelectorAll('[data-dot]').forEach(function (d) { d.classList.toggle('on', Number(d.dataset.dot) <= n); });
    $('step-label').textContent = 'Step ' + n + ' of 3';
    $('back-btn').textContent = n === 1 ? 'Cancel' : 'Back';
    $('next-btn').textContent = n === 3 ? (editing ? 'Save changes' : 'Save entry') : 'Next';
    $('form-error').hidden = true;
    if (n === 2) applyType();
    if (n === 3) updateConsent();
  }

  // Show only the number boxes that fit the entry type.
  function applyType() {
    var t = $('f-type').value;
    form.querySelectorAll('[data-for]').forEach(function (d) {
      d.hidden = d.dataset.for.split(',').indexOf(t) === -1;
    });
    $('note-label').textContent = t === 'Story' ? 'The story (required)' : 'Short note (optional)';
  }

  function fail(msg, focusId) {
    $('form-error').textContent = msg; $('form-error').hidden = false;
    if (focusId) $(focusId).focus();
    return false;
  }
  function validStep(n) {
    if (n === 1) {
      if (!$('f-project').value) return fail('Choose a project or business.', 'f-project');
      if (!$('f-date').value) return fail('Pick the date.', 'f-date');
      if ($('f-date').value > today()) return fail('The date can’t be in the future.', 'f-date');
    }
    if (n === 2) {
      var bad = ['m-people', 'm-employees', 'm-hours', 'm-revenue'].filter(function (id) {
        var v = $(id).value; return !$(id).parentNode.hidden && v !== '' && !(Number(v) >= 0);
      })[0];
      if (bad) return fail('Numbers must be 0 or more.', bad);
      if ($('f-type').value === 'Story' && $('f-note').value.trim().length < 10) return fail('Write a few words about the story.', 'f-note');
    }
    if (n === 3 && needsConsent()) {
      if (!$('c-recorded').checked) return fail('Confirm that consent was given, or remove the photo.', 'c-recorded');
      if (!$('c-by').value.trim()) return fail('Write the name of the person who gave consent.', 'c-by');
      if ($('c-child').checked && !$('c-guardian').value.trim()) return fail('A parent or guardian must give consent for a child.', 'c-guardian');
    }
    return true;
  }
  function needsConsent() { return !!photoBlob || $('f-type').value === 'Story'; }
  function updateConsent() {
    $('consent-box').hidden = !needsConsent();
    $('guardian-box').hidden = !$('c-child').checked;
  }
  $('c-child').addEventListener('change', updateConsent);

  $('back-btn').addEventListener('click', function () {
    if (step === 1) show('home'); else goStep(step - 1);
  });
  form.addEventListener('submit', function (ev) {
    ev.preventDefault();
    if (!validStep(step)) return;
    if (step < 3) return goStep(step + 1);
    saveEntry();
  });

  // GPS: optional. If it's refused or slow, let the worker type a place name.
  $('loc-btn').addEventListener('click', function () {
    if (!navigator.geolocation) return manualLoc('GPS not available');
    $('loc-text').textContent = 'Finding you…';
    navigator.geolocation.getCurrentPosition(function (pos) {
      coords = { lat: +pos.coords.latitude.toFixed(5), lng: +pos.coords.longitude.toFixed(5) };
      $('loc-text').textContent = coords.lat + ', ' + coords.lng + ' (±' + Math.round(pos.coords.accuracy) + ' m)';
      $('loc-manual').hidden = true;
    }, function () { manualLoc('Couldn’t get GPS'); }, { enableHighAccuracy: true, timeout: 15000, maximumAge: 300000 });
  });
  function manualLoc(why) {
    coords = null;
    $('loc-text').textContent = why + '. Type the place instead.';
    $('loc-manual').hidden = false;
    $('f-place').focus();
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
  function showPhoto() {
    var img = $('photo-preview');
    if (img.src && img.src.indexOf('blob:') === 0) URL.revokeObjectURL(img.src);
    if (photoBlob) { img.src = URL.createObjectURL(photoBlob); img.hidden = false; $('photo-label').textContent = 'Change photo'; }
    else { img.removeAttribute('src'); img.hidden = true; $('photo-label').textContent = '＋ Add a photo (optional)'; $('photo-size').textContent = ''; }
  }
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

  function numberOrNull(id) {
    var box = $(id);
    if (box.parentNode.hidden || box.value === '') return null;
    return Number(box.value);
  }
  function saveEntry() {
    var u = user() || {};
    var type = $('f-type').value;
    var metrics = {};
    [['peopleServed', 'm-people'], ['employees', 'm-employees'], ['hours', 'm-hours'], ['revenue', 'm-revenue']].forEach(function (p) {
      var v = numberOrNull(p[1]); if (v !== null) metrics[p[0]] = v;
    });
    var place = $('f-place').value.trim();
    var consent = needsConsent()
      ? { recorded: true, by: $('c-by').value.trim(), guardian: $('c-child').checked ? $('c-guardian').value.trim() : null, at: new Date().toISOString() }
      : { recorded: false };
    var base = editing || { clientId: Outbox.newId(), version: 0, createdAt: Date.now() };
    var photoChanged = !editing || editing.photo !== photoBlob;
    var entry = Object.assign({}, base, {
      // An edit bumps the version. If the server already has this entry, it
      // checks baseVersion to spot changes made in the office meanwhile.
      version: base.version + 1,
      baseVersion: editing && editing.serverStatus === 'saved' ? editing.version : base.version + 1,
      serverStatus: null,
      date: $('f-date').value, worker: u.name || 'Field worker', projectId: $('f-project').value, type: type,
      metrics: metrics, note: $('f-note').value.trim(),
      location: coords, locationText: coords ? $('loc-text').textContent : place,
      photo: photoBlob, photoSent: photoChanged ? false : !!(editing && editing.photoSent),
      consent: consent, status: 'waiting', error: null, conflict: false,
    });
    if (!editing) entry.baseVersion = 1;
    store('srca-last-project', entry.projectId);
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
  if (user()) { show('home'); syncNow(); }
  else { show('login'); updateNet(); }
  setInterval(function () { if (navigator.onLine) syncNow(); }, 30000);
})();
