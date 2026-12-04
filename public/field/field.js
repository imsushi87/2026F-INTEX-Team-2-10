/**
 * field.js — the field app's screens (login, home, choose, new entry, saved, not sent yet).
 *
 * How it works, simply:
 *  1. Everything a worker records is saved on the phone first (Outbox, IndexedDB).
 *  2. When there's signal, the outbox sends entries to the server one by one.
 *  3. Each entry has an ID made on the phone, so sending twice never makes duplicates.
 *  4. Photos are shrunk on the phone (about 150 KB) before they're saved or sent.
 *
 * The four Home tiles (and "+ New", via a chooser) open the SAME 3-step form with the
 * entry type already chosen. A coloured banner shows that type on every step, and the
 * form adapts to it (which targets can be picked, which numbers show, what's required).
 */
(function () {
  'use strict';
  // Data the server put in the page (projects, businesses, entry types, metric types,
  // consent methods), so the app can build its dropdowns with no network request.
  var boot = JSON.parse(document.getElementById('boot').textContent);
  var USER_KEY = 'srca-field-user';
  var $ = function (id) { return document.getElementById(id); };

  // What each kind of entry looks like and needs. The server checks the same rules (routes/field.js).
  var TYPES = {
    Visit: { icon: '🏠', tone: 't-blue', step2: 'What happened on the visit?' },
    'People served': { icon: '👥', tone: 't-green', step2: 'How many people?', needsNumber: true },
    'Business metrics': { icon: '📈', tone: 't-yellow', step2: 'The business’s numbers', needsNumber: true, businessOnly: true },
    Story: { icon: '💬', tone: 't-black', step2: 'Tell the story', needsStory: true },
  };
  function typeInfo(t) { return TYPES[t] || { icon: '📝', tone: 't-blue', step2: 'What happened?' }; }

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
  function niceDate(iso) {
    var d = new Date(iso + 'T00:00:00');
    return isNaN(d) ? iso : d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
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
  function plural(n, one, many) { return n + ' ' + (n === 1 ? one : many); }
  /** "project:1" / "business:2" -> the project or business it names (with its pillar). */
  function findTarget(value) {
    var parts = String(value || '').split(':');
    var list = parts[0] === 'project' ? boot.projects : parts[0] === 'business' ? boot.businesses : [];
    return list.filter(function (t) { return t.id === Number(parts[1]); })[0] || null;
  }
  // The project or business name for an entry, looked up from the boot data
  // (falls back to the name saved with the entry if it has since been removed).
  function targetName(e) {
    var x = findTarget(e.projectId ? 'project:' + e.projectId : 'business:' + e.businessId);
    return x ? x.name : (e.targetName || '');
  }
  function pillarName(slug) {
    var p = (boot.pillars || []).filter(function (x) { return x.slug === slug; })[0];
    return p ? p.name : '';
  }
  var toastTimer;
  // Short message at the bottom of the screen that hides itself after 2.6 seconds.
  function toast(msg) {
    var t = $('toast');
    t.textContent = msg; t.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.hidden = true; }, 2600);
  }
  // The signed-in worker's name and email, saved at sign-in so the app opens offline.
  function user() { return store(USER_KEY); }
  function myEmail() { var u = user(); return u ? u.email : null; }

  // ---------- screens ----------
  // Android's back button: every screen except Home/sign-in adds one history step, so
  // back goes to the previous form step (or Home) instead of closing the app and the entry.
  var current = null, ignorePop = false;
  var VIEWS = ['login', 'home', 'choose', 'new', 'saved', 'queue', 'storage'];
  // Switch screens: every screen lives in this one page and only one is visible at a time.
  function show(name) {
    current = name;
    VIEWS.forEach(function (v) { $('view-' + v).hidden = v !== name; });
    $('tabbar').hidden = name === 'login' || name === 'storage';
    $('field-sign-out').hidden = name === 'login' || name === 'storage';
    var tab = name === 'choose' || name === 'saved' ? 'new' : name;
    document.querySelectorAll('#tabbar [data-go]').forEach(function (b) {
      if (b.dataset.go === tab) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    var inApp = history.state && history.state.fieldApp;
    if (name === 'home' || name === 'login' || name === 'storage') {
      if (inApp) { ignorePop = true; history.back(); }
    } else if (!inApp) {
      history.pushState({ fieldApp: true }, '');
    }
    window.scrollTo(0, 0);
    if (name !== 'storage') updateTabCount();
    if (name === 'home') renderHome();
    if (name === 'queue') renderQueue();
    if (name === 'saved') renderSaved();
  }
  window.addEventListener('popstate', function () {
    if (ignorePop) { ignorePop = false; return; }
    if (current === 'choose' && chooseMode === 'change') { show('new'); history.pushState({ fieldApp: true }, ''); return; }
    if (current === 'new' && step > 1) { goStep(step - 1); history.pushState({ fieldApp: true }, ''); return; }
    if (current === 'new' && !confirmLeave()) { history.pushState({ fieldApp: true }, ''); return; }
    if (current !== 'home' && current !== 'login' && current !== 'storage') show('home');
  });

  // Leaving a half-filled entry asks first, so a stray tap doesn't throw away work.
  var dirty = false;
  function inForm() { return current === 'new' || (current === 'choose' && chooseMode === 'change'); }
  function confirmLeave() {
    if (!inForm() || !dirty) return true;
    if (!window.confirm('Discard this entry? It hasn’t been saved.')) return false;
    dirty = false;
    return true;
  }
  document.querySelectorAll('#tabbar [data-go]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (!confirmLeave()) return;
      if (b.dataset.go === 'new') return openChooser('new');
      show(b.dataset.go);
    });
  });
  $('needs-fix').addEventListener('click', function () { show('queue'); });

  // ---------- connection badge ----------
  // "Online" only once the office server has actually answered. A phone can have a
  // network (weak 2G, Wi-Fi without internet) and still be unable to send anything.
  function updateNet() {
    var net = $('net'), on = navigator.onLine;
    var weak = on && Outbox.lastUnreachable > Outbox.lastReached;
    net.textContent = !on ? 'Offline' : weak ? 'Weak signal' : 'Online';
    net.classList.toggle('online', on && !weak);
    net.title = !on ? 'No signal. Entries are saved on this phone.' : weak ? 'The office can’t be reached right now. Entries are saved on this phone.' : 'Connected to the office.';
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
        Outbox.lastReached = Date.now();
        $('login-password').value = ''; $('login-code').value = '';
        return Outbox.setOwner(data.email).then(function () { show('home'); syncNow(); });
      });
    }).catch(function (e) {
      showErr(navigator.onLine ? e.message : 'No signal. Sign in once with signal, then the app works offline.');
    }).finally(function () { btn.disabled = false; });
  });
  /** Saved session expired or account switched off: keep entries, ask to sign in again. */
  function signInAgain() {
    store(USER_KEY, null);
    Outbox.setOwner(null);
    show('login');
    $('login-error').textContent = 'Please sign in again to send your entries. They’re safe on this phone.';
    $('login-error').hidden = false;
  }

  // Sign out needs signal so the server can end the session; entries in the outbox are kept.
  $('field-sign-out').addEventListener('click', function () {
    var button = this;
    if (!navigator.onLine) {
      toast('Connect to the internet to sign out.');
      return;
    }
    if (!confirmLeave()) return;
    var me = myEmail();
    Outbox.all().then(function (list) {
      var unsent = list.filter(function (e) { return e.status !== 'sent' && e.ownerEmail === me; }).length;
      // Unsent entries stay on the phone and send the next time this person signs in here.
      if (unsent && !window.confirm(plural(unsent, 'entry hasn’t', 'entries haven’t') + ' been sent yet. ' +
        'They’ll stay on this phone and send the next time you sign in here. Sign out anyway?')) return;
      button.disabled = true;
      return fetch('/api/field/logout', { method: 'POST', credentials: 'same-origin' })
        .then(function (response) {
          if (!response.ok) throw new Error('Sign-out failed');
          store(USER_KEY, null);
          Outbox.authRequired = true;
          return Outbox.setOwner(null);
        }).then(function () {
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
  });

  // ---------- Screen 14: home ----------
  function counts(list) {
    var me = myEmail();
    var mine = list.filter(function (e) { return Outbox.mine(e, me); });
    var notSent = mine.filter(function (e) { return e.status !== 'sent'; });
    return {
      mine: mine,
      notSent: notSent,
      needsFix: notSent.filter(function (e) { return e.status === 'rejected'; }),
      sendable: notSent.filter(function (e) { return e.status !== 'rejected'; }),
      allUnsent: list.filter(function (e) { return e.status !== 'sent'; }),
    };
  }
  // Fill the home screen: greeting, today's count and what is still waiting to send.
  function renderHome() {
    var u = user();
    $('user-name').textContent = u ? u.name.split(' ')[0] : 'there';
    Promise.all([Outbox.all(), Outbox.getMeta('lastSync')]).then(function (r) {
      var list = r[0], last = r[1], c = counts(list);
      var todayCount = c.mine.filter(function (e) { return e.entryDate === today(); }).length;
      $('home-summary').textContent = todayCount ? todayCount + ' recorded today. Nice work.' : 'Nothing recorded today yet.';
      $('tab-count').textContent = c.allUnsent.length;

      $('sync-headline').textContent = c.notSent.length ? plural(c.notSent.length, 'entry', 'entries') + ' not sent yet'
        : c.mine.length ? 'All sent to the office ✓' : 'Nothing recorded yet';
      var when = last ? 'Last sent to the office ' + ago(last) + '.' : 'Nothing sent to the office yet.';
      $('last-sync').textContent = (c.sendable.length && !navigator.onLine ? 'Saved on this phone. They’ll send by themselves when there’s signal. ' : '') + when;
      $('needs-fix').hidden = !c.needsFix.length;
      $('needs-fix').textContent = c.needsFix.length ? plural(c.needsFix.length, 'entry needs', 'entries need') + ' fixing. Open' : '';
      $('sync-btn').hidden = !c.sendable.length;

      var ul = $('recent-list'); ul.textContent = '';
      if (!list.length) ul.appendChild(el('li', 'empty', 'Your entries will show here.'));
      list.slice(0, 3).forEach(function (e) { ul.appendChild(itemRow(e, false)); });
    });
  }
  document.querySelectorAll('[data-new]').forEach(function (b) {
    b.addEventListener('click', function () {
      if (current === 'choose' && chooseMode === 'change') {
        var was = step;
        setType(b.dataset.new); dirty = true; show('new'); goStep(1);
        if (was > 1 && !$('f-project').value) toast('Check the project or business for ' + b.dataset.new + '.');
        return;
      }
      startEntry(b.dataset.new);
    });
  });
  $('sync-btn').addEventListener('click', function () { syncNow(true); });

  // ---------- "+ New": choose the type first (no silent default) ----------
  var chooseMode = 'new';
  function openChooser(mode) {
    chooseMode = mode;
    $('choose-cancel').textContent = mode === 'change' ? 'Keep ' + entryType : 'Cancel';
    show('choose');
  }
  $('choose-cancel').addEventListener('click', function () {
    if (chooseMode === 'change') show('new'); else show('home');
  });

  // One row in the Recent / Not sent lists.
  var BADGES = {
    waiting: ['b-waiting', 'Not sent yet'], sending: ['b-sending', 'Sending…'], sent: ['b-sent', 'Sent ✓'],
    failed: ['b-waiting', 'Will retry'], rejected: ['b-failed', 'Needs fixing'],
  };
  function itemRow(e, withActions) {
    var li = el('li', 'item');
    var top = el('div', 'item-title');
    var mine = Outbox.mine(e, myEmail());
    top.appendChild(el('span', null, e.entryType + ' · ' + targetName(e)));
    var photoPending = e.serverStatus === 'saved' && e.photo && !e.photoSent;
    var b = !mine && e.status !== 'sent' ? ['b-waiting', 'Another person’s'] : (BADGES[e.status] || BADGES.waiting);
    top.appendChild(el('span', 'badge ' + b[0], b[1]));
    li.appendChild(top);
    var meta = e.entryDate + (e.metrics && e.metrics.length ? ' · ' + plural(e.metrics.length, 'number', 'numbers') : '') + (e.photo ? ' · photo ' + kb(e.photo.size) : '');
    li.appendChild(el('div', 'item-meta', meta));
    if (!mine && e.status !== 'sent') {
      li.appendChild(el('div', 'item-meta', 'Recorded by ' + (e.recordedBy || 'someone else') + '. It sends when they sign in on this phone.'));
    }
    if (photoPending) {
      li.appendChild(el('div', 'item-meta', e.status === 'sending' ? 'Entry received. Sending photo…' : 'Entry received. Photo still waiting.'));
    }
    if (withActions && mine && (e.status === 'failed' || e.status === 'rejected') && e.error) {
      li.appendChild(el('div', 'item-meta' + (e.status === 'rejected' ? ' item-problem' : ''), e.error));
    }
    if (e.conflict) li.appendChild(el('p', 'conflict', 'This entry was changed in the office too. Staff will pick which version to keep.'));
    if (withActions && mine && e.status !== 'sent' && e.status !== 'sending') {
      var edit = el('button', 'btn btn-outline btn-small', e.status === 'rejected' ? 'Fix' : 'Edit');
      edit.type = 'button';
      edit.setAttribute('aria-label', (e.status === 'rejected' ? 'Fix ' : 'Edit ') + e.entryType + ' entry from ' + e.entryDate);
      edit.addEventListener('click', function () { startEntry(null, e); });
      li.appendChild(edit);
    }
    return li;
  }

  // ---------- Screen 16: not sent yet ----------
  // Everything not yet sent, with Edit buttons and the reason for any failure.
  function renderQueue() {
    Promise.all([Outbox.all(), Outbox.getMeta('lastSync')]).then(function (r) {
      var c = counts(r[0]);
      var rank = function (e) { return !Outbox.mine(e, myEmail()) ? 2 : e.status === 'rejected' ? 0 : 1; };
      var todo = c.allUnsent.slice().sort(function (a, b) { return rank(a) - rank(b); });
      var ul = $('queue-list'); ul.textContent = '';
      if (!todo.length) ul.appendChild(el('li', 'empty', 'All caught up. The office has everything.'));
      todo.forEach(function (e) { ul.appendChild(itemRow(e, true)); });
      $('tab-count').textContent = todo.length;
      $('retry-btn').hidden = !c.sendable.length;
      $('queue-sync').textContent = (r[1] ? 'Last sent to the office ' + ago(r[1]) + '.' : 'Nothing sent to the office yet.') +
        (c.sendable.length && !navigator.onLine ? ' These will send by themselves when there’s signal.' : '');
    });
  }
  $('retry-btn').addEventListener('click', function () { syncNow(true); });

  // ---------- syncing ----------
  /** "Not sent (n)" in the bottom bar: everything on this phone the office doesn't have yet. */
  function updateTabCount() {
    Outbox.all().then(function (list) { $('tab-count').textContent = counts(list).allUnsent.length; }).catch(function () {});
  }
  // Redraw whichever list screen is showing after the outbox changes.
  function refresh() {
    updateNet();
    updateTabCount();
    if (current === 'home') renderHome();
    if (current === 'queue') renderQueue();
    if (current === 'saved') renderSaved();
  }
  // Send the outbox now. manual = the worker tapped a button, so show a result message.
  // Does nothing while signed out or offline (entries stay safe on the phone).
  function syncNow(manual) {
    if (!user() || current === 'storage' || $('field-sign-out').disabled) return Promise.resolve();
    if (!navigator.onLine) { if (manual) toast('No signal. Entries are safe on this phone.'); refresh(); return Promise.resolve(); }
    refresh();
    return Outbox.sync().then(function () {
      if (Outbox.authRequired) { signInAgain(); return; }
      return Outbox.all().then(function (list) {
        var c = counts(list);
        if (manual) {
          toast(c.sendable.length ? plural(c.sendable.length, 'entry', 'entries') + ' not sent yet. Will try again.'
            : c.needsFix.length ? plural(c.needsFix.length, 'entry needs', 'entries need') + ' fixing before it can send.' : 'All sent ✓');
        }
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
  var step = 1, editing = null, photoBlob = null, coords = null, entryType = 'Visit';
  var form = $('entry-form');
  form.addEventListener('input', function () { dirty = true; });
  form.addEventListener('change', function () { dirty = true; });

  boot.consentMethods.forEach(function (m) { var o = el('option', null, m); o.value = m; $('c-method').appendChild(o); });

  // Project or business picker: one dropdown. The value says which FIELDENTRY column
  // it fills ("project:1" -> ProjectID 1, "business:2" -> BusinessID 2).
  // Business metrics list businesses only; everything else lists projects, then businesses.
  function fillTargets(type, wanted) {
    var sel = $('f-project'), info = typeInfo(type);
    sel.textContent = '';
    sel.appendChild(Object.assign(el('option', null, info.businessOnly ? 'Choose the business…' : 'Choose…'), { value: '' }));
    var groups = info.businessOnly ? [['Businesses', 'business', boot.businesses]]
      : [['Projects', 'project', boot.projects], ['Businesses', 'business', boot.businesses]];
    groups.forEach(function (g) {
      var og = document.createElement('optgroup'); og.label = g[0];
      g[2].forEach(function (x) { var o = el('option', null, x.name); o.value = g[1] + ':' + x.id; og.appendChild(o); });
      sel.appendChild(og);
    });
    $('f-project-label').textContent = info.businessOnly ? 'Which business?' : 'Which project or business?';
    sel.value = wanted || '';
    if (sel.value !== (wanted || '')) sel.value = ''; // not allowed for this type (or no longer active)
    showTargetInfo(wanted && !sel.value && info.businessOnly ? 'Business metrics are for a business. Choose one.' : '');
  }
  /** Under the picker: which pillar this counts toward, and where it is. */
  function showTargetInfo(note) {
    var t = findTarget($('f-project').value);
    var text = note || (t ? 'Pillar: ' + (pillarName(t.pillar) || '—') + (t.place ? ' · ' + t.place : '') : '');
    $('f-project-info').textContent = text;
    $('f-project-info').hidden = !text;
  }
  $('f-project').addEventListener('change', function () { showTargetInfo(); });

  /** Show the chosen type everywhere it matters; keeps what's already been typed.
   *  wanted = the project/business to pick (if this type allows it). */
  function setType(type, values, wanted) {
    entryType = type;
    var info = typeInfo(type);
    $('type-banner').className = 'type-banner ' + info.tone;
    $('type-icon').textContent = info.icon;
    $('type-name').textContent = type;
    $('step2-title').textContent = info.step2;
    $('metric-rule').hidden = !info.needsNumber;
    if (!values) {
      values = {};
      form.querySelectorAll('[data-metric]').forEach(function (i) { if (i.value !== '') values[i.dataset.metric] = i.value; });
    }
    fillTargets(type, wanted === undefined ? $('f-project').value : wanted);
    buildMetrics(type, values);
  }
  $('type-change').addEventListener('click', function () { openChooser('change'); });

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
    $('more-metrics').open = false;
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
      rm.addEventListener('click', function () { box.remove(); renderSummary(); });
      box.appendChild(rm);
    }
    $('people').appendChild(box);
  }
  $('add-person').addEventListener('click', function () { addPerson(); $('people').lastChild.querySelector('input').focus(); renderSummary(); });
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
    var wanted = existing ? (existing.projectId ? 'project:' + existing.projectId : 'business:' + existing.businessId) : store('srca-last-target');
    setType(existing ? existing.entryType : (type || 'Visit'), values, wanted || '');
    $('people').textContent = ''; personCount = 0;
    ((existing && existing.consents && existing.consents.length) ? existing.consents : [null]).forEach(addPerson);
    showPhoto();
    dirty = false;
    show('new');
    goStep(1);
    // Fixing an entry the office couldn't accept: say what to change, right at the top.
    if (existing && existing.status === 'rejected' && existing.error) {
      $('form-error').textContent = 'Needs fixing: ' + existing.error;
      $('form-error').hidden = false;
    }
  }

  // Show step n of 3 and update the dots, labels and button text.
  function goStep(n) {
    step = n;
    form.querySelectorAll('[data-step]').forEach(function (f) { f.hidden = Number(f.dataset.step) !== n; });
    form.querySelectorAll('[data-dot]').forEach(function (d) { d.classList.toggle('on', Number(d.dataset.dot) <= n); });
    $('step-label').textContent = 'Step ' + n + ' of 3';
    $('back-btn').textContent = n === 1 ? 'Cancel' : 'Back';
    $('next-btn').textContent = n === 3 ? (editing ? 'Save changes on phone' : 'Save on phone') : 'Next';
    $('form-error').hidden = true;
    if (n === 2) $('note-label').textContent = typeInfo(entryType).needsStory ? 'The story (required)' : 'Short note (optional)';
    if (n === 3) { updateConsent(); renderSummary(); }
    window.scrollTo(0, 0);
    form.querySelector('[data-step="' + n + '"] h1').focus({ preventScroll: true });
  }

  // Show a form error and move focus to the field that needs fixing (accessibility).
  function fail(msg, focusEl) {
    $('form-error').textContent = msg; $('form-error').hidden = false;
    if (focusEl) (typeof focusEl === 'string' ? $(focusEl) : focusEl).focus();
    return false;
  }
  function metricInputs() { return Array.prototype.slice.call(form.querySelectorAll('[data-metric]')); }
  // Check the current step before moving on. Mirrors the server's checks so workers
  // get instant feedback offline; the server still validates everything again.
  function validStep(n) {
    var info = typeInfo(entryType);
    if (n === 1) {
      if (!$('f-project').value) return fail(info.businessOnly ? 'Choose the business.' : 'Choose a project or business.', 'f-project');
      if (info.businessOnly && $('f-project').value.indexOf('business:') !== 0) return fail('Business metrics are for a business. Choose one.', 'f-project');
      if (!$('f-date').value) return fail('Pick the date.', 'f-date');
      if ($('f-date').value > today()) return fail('The date can’t be in the future.', 'f-date');
    }
    if (n === 2) {
      var inputs = metricInputs();
      var bad = inputs.filter(function (i) { return i.value !== '' && !(Number(i.value) >= 0); })[0];
      if (bad) return fail('Numbers must be 0 or more.', bad);
      if (info.needsNumber && !inputs.some(function (i) { return i.value !== ''; })) {
        return fail('Fill in at least one number.', $('metric-boxes').querySelector('input') || inputs[0]);
      }
      if (info.needsStory && $('f-note').value.trim().length < 10) return fail('Write a few words about the story.', 'f-note');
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

  /** "Check before saving": everything that will be saved, in plain words. */
  function renderSummary() {
    var dl = $('summary'); dl.textContent = '';
    var t = findTarget($('f-project').value);
    var numbers = metricInputs().filter(function (i) { return i.value !== ''; }).map(function (i) {
      var mt = boot.metricTypes.filter(function (m) { return String(m.id) === i.dataset.metric; })[0];
      return mt ? mt.name + ': ' + i.value + ' ' + mt.unit : i.value;
    });
    var note = $('f-note').value.trim();
    var place = t && t.pillar === 'jobs' && $('f-project').value.indexOf('business:') === 0 ? 'the business’s location' : 'the project’s location';
    [
      ['What', entryType],
      ['For', t ? t.name + (pillarName(t.pillar) ? ' (' + pillarName(t.pillar) + ')' : '') : '—'],
      ['Date', niceDate($('f-date').value)],
      ['Location', coords ? 'GPS captured' : 'No GPS: uses ' + place],
      ['Numbers', numbers.length ? numbers.join(', ') : 'None'],
      [typeInfo(entryType).needsStory ? 'Story' : 'Note', note ? (note.length > 80 ? note.slice(0, 80) + '…' : note) : 'None'],
      ['Photo', photoBlob ? 'Yes, ' + plural(readPeople().length, 'person', 'people') + ' named' : 'No photo'],
    ].forEach(function (row) {
      dl.appendChild(el('dt', null, row[0]));
      dl.appendChild(el('dd', null, row[1]));
    });
  }

  $('back-btn').addEventListener('click', function () {
    if (step > 1) return goStep(step - 1);
    if (confirmLeave()) show('home');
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
      dirty = true;
      $('loc-text').textContent = 'Captured ✓ (within ' + Math.round(pos.coords.accuracy) + ' m)';
    // High accuracy for a useful map pin, but give up after 15 s (GPS can hang under cover) and
    // accept a fix up to 5 minutes old so a second entry at the same site is instant.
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
      photoBlob = blob; dirty = true; showPhoto();
      $('photo-size').textContent = 'Photo ready: ' + kb(file.size) + ' → ' + kb(blob.size);
      updateConsent(); renderSummary();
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

  var savedId = null, savedEdit = false;
  // Build the entry in the same shape the sync API expects (named after FIELDENTRY,
  // ENTRYMETRIC and PHOTOCONSENT columns), save it to the outbox, then try to send it.
  function saveEntry() {
    var u = user() || {};
    var target = $('f-project').value.split(':');
    // ENTRYMETRIC rows: one per number filled in.
    var metrics = [];
    metricInputs().forEach(function (i) {
      if (i.value !== '') metrics.push({ metricTypeId: Number(i.dataset.metric), value: Number(i.value) });
    });
    var method = $('c-method').value;
    var consents = photoBlob ? readPeople().map(function (p) {
      // Consent is given on the spot when the photo is taken, so today's date is the consent date.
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
      ownerEmail: base.ownerEmail || u.email || null, // only this person's sign-in sends it
      projectId: target[0] === 'project' ? Number(target[1]) : null,
      businessId: target[0] === 'business' ? Number(target[1]) : null,
      targetName: $('f-project').selectedOptions[0].textContent,
      entryType: entryType,
      metrics: metrics, note: $('f-note').value.trim(),
      latitude: coords ? coords.lat : null, longitude: coords ? coords.lng : null,
      photo: photoBlob, photoCaption: photoBlob ? $('f-caption').value.trim() : '',
      photoSent: photoChanged ? false : !!(editing && editing.photoSent),
      consents: consents, status: 'waiting', error: null, conflict: false,
    });
    // Remember the project: workers usually record several entries at the same site in a row.
    store('srca-last-target', $('f-project').value);
    Outbox.put(entry).then(function () {
      savedId = entry.deviceEntryId; savedEdit = !!editing;
      editing = null; dirty = false;
      askBackgroundSync();
      show('saved');
      $('saved-title').focus();
      syncNow();
    }).catch(function () { fail('Couldn’t save on this phone. Is storage full?'); });
  }

  // ---------- Saved: stays on screen and follows the entry until it reaches the office ----------
  function renderSaved() {
    if (!savedId) return;
    Outbox.get(savedId).then(function (e) {
      if (!e) return;
      $('saved-title').textContent = savedEdit ? 'Changes saved on this phone' : 'Saved on this phone';
      $('saved-what').textContent = e.entryType + ' · ' + targetName(e) + ' · ' + niceDate(e.entryDate);
      var s = $('saved-status');
      s.className = 'saved-status s-' + e.status;
      s.textContent = e.status === 'sent' ? '✓ Sent. The office has it.'
        : e.status === 'sending' ? 'Sending to the office…'
        : e.status === 'rejected' ? 'Needs fixing before it can send: ' + e.error
        : e.status === 'failed' ? 'Not sent yet. ' + e.error + ' It’s safe on this phone.'
        : !navigator.onLine ? 'Not sent yet. It will send by itself when there’s signal.' : 'Sending soon…';
      $('saved-again').textContent = 'Record another ' + (e.entryType === 'Business metrics' ? 'business metrics entry' : e.entryType.toLowerCase());
      $('saved-again').dataset.type = e.entryType;
    });
  }
  $('saved-again').addEventListener('click', function () { startEntry(this.dataset.type); });
  $('saved-home').addEventListener('click', function () { show('home'); });

  // ---------- start up ----------
  var offlineTimer;
  function offlineReady() {
    clearTimeout(offlineTimer);
    $('offline-status').textContent = '';
    $('offline-retry').hidden = true;
  }
  function offlineUnavailable() {
    clearTimeout(offlineTimer);
    $('offline-status').textContent = 'Offline reopening isn’t ready. Stay connected and retry setup before going out of signal.';
    $('offline-retry').hidden = !('serviceWorker' in navigator);
  }
  // Tell the worker plainly if offline reopening isn't ready yet, so they don't walk out of
  // signal with an app that won't open. 12 s is long enough for a slow first install.
  function prepareOffline() {
    if (!('serviceWorker' in navigator)) { offlineUnavailable(); return; }
    if (navigator.serviceWorker.controller) { offlineReady(); return; }
    $('offline-status').textContent = 'Preparing offline access…';
    $('offline-retry').hidden = true;
    clearTimeout(offlineTimer);
    offlineTimer = setTimeout(offlineUnavailable, 12000);
    navigator.serviceWorker.register('/field/sw.js', { scope: '/field' }).catch(offlineUnavailable);
  }
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.addEventListener('controllerchange', function () {
      if (navigator.serviceWorker.controller) offlineReady();
    });
    navigator.serviceWorker.addEventListener('message', function (ev) {
      if (ev.data === 'outbox-updated') refresh();
    });
  }
  $('offline-retry').addEventListener('click', prepareOffline);
  prepareOffline();

  function showStorageError() {
    show('storage');
    $('storage-title').focus();
  }
  updateNet();
  // Offline start: open home if someone signed in before on this phone, else login.
  function openSavedView() {
    var u = user();
    return (u ? Outbox.setOwner(u.email) : Promise.resolve()).then(function () {
      show(u ? 'home' : 'login');
      updateNet();
    }).catch(showStorageError);
  }

  function startField() {
    return Outbox.all().then(openFieldSession).catch(showStorageError);
  }

  function openFieldSession() {
    if (navigator.onLine) {
      // The portal and field app share a session. Keep the cached app shell free
      // of staff data and check the live session before showing the field home.
      var sessionCheck = new AbortController();
      // Only 5 s: on a weak signal it is better to open the saved home screen than to wait.
      var sessionTimeout = setTimeout(function () { sessionCheck.abort(); }, 5000);
      return fetch('/api/field/me', {
        credentials: 'same-origin', cache: 'no-store', signal: sessionCheck.signal,
      }).then(function (response) {
        Outbox.lastReached = Date.now();
        if (response.status === 401 || response.status === 403) {
          if (user()) signInAgain(); else return openSavedView();
          return;
        }
        if (!response.ok) throw new Error('Couldn’t check the staff session');
        return response.json().then(function (staff) {
          store(USER_KEY, { name: staff.name, email: staff.email });
          Outbox.authRequired = false;
          return Outbox.setOwner(staff.email);
        }).then(function () {
          show('home');
          syncNow();
        });
      }).catch(function () {
        Outbox.lastUnreachable = Date.now();
        return openSavedView();
      }).finally(function () { clearTimeout(sessionTimeout); });
    }
    return openSavedView();
  }
  $('storage-retry').addEventListener('click', startField);
  startField();
  // Keep trying every 30 seconds while the app is open, in case signal comes and goes.
  setInterval(function () { if (navigator.onLine) syncNow(); }, 30000);
})();
