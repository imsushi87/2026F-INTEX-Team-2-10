/**
 * outbox.js — the phone's "outbox" for field entries (IndexedDB) + sync.
 *
 * Used by BOTH the page (field.js) and the service worker (sw.js), so it only
 * uses things available in both: indexedDB, fetch, Blob. No DOM.
 *
 * Entry states:
 *   waiting  -> sending -> sent
 *   failed   : couldn't reach the server (no signal, timeout, server error). Retried automatically.
 *   rejected : the server said the entry itself needs changing (e.g. a missing number).
 *              NOT retried until the person edits it, so it can't loop forever unseen.
 * An entry with a photo is 'sent' only after BOTH the record and the photo
 * reach the server. If the photo upload drops, only the photo is retried.
 *
 * Owner: each entry remembers who recorded it (ownerEmail). Only the signed-in
 * person's entries are sent, so after a sign-out another person's sign-in never
 * sends (and gets credited with) entries they didn't record. The signed-in email
 * is kept in the meta store ('owner') so the service worker knows it too.
 */
var Outbox = (function () {
  var DB_NAME = 'srca-field', STORE = 'entries', META = 'meta';

  // Open (or create) the phone's database. The browser keeps it across restarts.
  function open() {
    return new Promise(function (resolve, reject) {
      // v2: entries are keyed by deviceEntryId (FIELDENTRY.DeviceEntryID).
      var req = indexedDB.open(DB_NAME, 2);
      req.onupgradeneeded = function () {
        var db = req.result;
        if (db.objectStoreNames.contains(STORE)) db.deleteObjectStore(STORE); // preview data from v1
        db.createObjectStore(STORE, { keyPath: 'deviceEntryId' });
        if (!db.objectStoreNames.contains(META)) db.createObjectStore(META);
      };
      req.onsuccess = function () { resolve(req.result); };
      req.onerror = function () { reject(req.error); };
    });
  }
  // Run one IndexedDB request inside a transaction and resolve with its result once
  // the transaction has committed (so a resolved put() really is saved on the phone).
  function tx(storeName, mode, fn) {
    return open().then(function (db) {
      return new Promise(function (resolve, reject) {
        var t = db.transaction(storeName, mode);
        var result = fn(t.objectStore(storeName));
        t.oncomplete = function () { resolve(result instanceof IDBRequest ? result.result : result); };
        t.onerror = function () { reject(t.error); };
      });
    });
  }

  /** A unique ID made on the phone, so retries never create duplicates. */
  function newId() {
    // randomUUID needs a secure context and a newer browser; the fallback is unique enough per phone.
    if (self.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  /** Entries recorded before owners were tracked have no ownerEmail: anyone signed in may send them. */
  function mine(e, owner) { return !e.ownerEmail || (owner && e.ownerEmail === owner); }
  /** Still to send automatically: not sent, not waiting for the person to fix it. */
  function toSend(e) { return e.status !== 'sent' && e.status !== 'rejected'; }

  var api = {
    newId: newId,
    mine: mine,
    // Save or replace an entry (keyed by deviceEntryId).
    put: function (entry) { return tx(STORE, 'readwrite', function (s) { return s.put(entry); }); },
    get: function (id) { return tx(STORE, 'readonly', function (s) { return s.get(id); }); },
    // Every entry on the phone, newest first.
    all: function () {
      return tx(STORE, 'readonly', function (s) { return s.getAll(); }).then(function (list) {
        return (list || []).sort(function (a, b) { return b.createdAt - a.createdAt; });
      });
    },
    // Small extra values such as the time of the last successful sync.
    getMeta: function (key) { return tx(META, 'readonly', function (s) { return s.get(key); }); },
    setMeta: function (key, val) { return tx(META, 'readwrite', function (s) { return s.put(val, key); }); },
    /** Who is signed in on this phone (email), or null after signing out. */
    setOwner: function (email) { return api.setMeta('owner', email || null); },

    // Did the last attempt to reach the server work? field.js shows this as the
    // connection badge, because "the phone has a network" doesn't mean the server is reachable.
    lastReached: 0,
    lastUnreachable: 0,

    /**
     * Send every entry of the signed-in person that isn't fully sent. Safe to call
     * any time, as often as you like (on app open, when signal returns, on the Send
     * button, from the service worker's background sync). A simple lock stops overlaps.
     */
    sync: function () {
      if (api._syncing) return api._syncing;
      api._syncing = Promise.all([api.all(), api.getMeta('owner')]).then(function (r) {
        var owner = r[1];
        if (!owner) return; // nobody signed in: keep everything on the phone
        var todo = r[0].filter(function (e) { return toSend(e) && mine(e, owner); });
        // One entry at a time (not Promise.all): on a weak signal parallel uploads tend to all
        // time out together, and in order means the oldest entries reach the office first.
        return todo.reduce(function (p, e) { return p.then(function () { return sendOne(e); }); }, Promise.resolve());
      }).finally(function () { api._syncing = null; });
      return api._syncing;
    },
  };

  // 401/403 = the phone's sign-in has expired (or the account was switched off). Entries
  // stay queued; field.js sees authRequired and asks the person to sign in again.
  function AuthError() { this.message = 'Sign in again to send'; }
  // The server understood the request but says the entry itself must change (422, 409, 404, 413, 415...).
  function Rejected(message) { this.message = message; }

  function check(r, what) {
    api.lastReached = Date.now();
    if (r.status === 401 || r.status === 403) { api.authRequired = true; throw new AuthError(); }
    if (r.ok) return r;
    return r.json().catch(function () { return {}; }).then(function (data) {
      // 408 (timeout) and 429 (rate limited) are 4xx but temporary, so they are retried, not rejected.
      var permanent = r.status >= 400 && r.status < 500 && r.status !== 408 && r.status !== 429;
      if (permanent) throw new Rejected(data.message || data.error || ('The office couldn’t accept this ' + what + '. Edit it and check the details.'));
      throw new Error(r.status === 429 ? 'The office is busy. Will try again soon.' : 'The office server had a problem. Will try again.');
    });
  }
  function send(url, init, what) {
    return fetch(url, init).catch(function () {
      api.lastUnreachable = Date.now(); // no signal, weak signal or timed out
      throw new Error('Couldn’t reach the office (no signal or a weak one). Will try again.');
    }).then(function (r) { return check(r, what); });
  }

  // Send one entry: first the record (JSON), then its photo (raw JPEG). Each part is
  // marked done as it succeeds, so an interrupted upload resumes where it stopped.
  function sendOne(e) {
    if (api.authRequired) return Promise.resolve(); // don't hammer the server until they sign in
    e.status = 'sending'; e.error = null;
    return api.put(e).then(function () {
      if (e.serverStatus === 'saved') return; // record already on server; maybe only the photo is left
      return send('/api/field/entries', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        // Named after the FIELDENTRY / ENTRYMETRIC / PHOTO / PHOTOCONSENT columns.
        body: JSON.stringify({
          deviceEntryId: e.deviceEntryId, version: e.version, baseVersion: e.baseVersion,
          entryDate: e.entryDate, createdOnDevice: e.createdOnDevice, recordedBy: e.recordedBy,
          projectId: e.projectId, businessId: e.businessId, entryType: e.entryType,
          metrics: e.metrics, note: e.note, latitude: e.latitude, longitude: e.longitude,
          photo: e.photo ? { caption: e.photoCaption, altText: e.photoCaption } : null,
          consents: e.photo ? e.consents : [],
        }),
      }, 'entry').then(function (r) { return r.json(); }).then(function (data) {
        e.serverStatus = 'saved'; e.serverId = data.id;
        if (data.status === 'conflict') e.conflict = true; // staff will choose a version in the admin
      });
    }).then(function () {
      if (!e.photo || e.photoSent) return;
      return send('/api/field/entries/' + encodeURIComponent(e.deviceEntryId) + '/photo', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'image/jpeg' }, body: e.photo,
      }, 'photo').then(function () { e.photoSent = true; });
    }).then(function () {
      e.status = 'sent'; e.sentAt = Date.now();
      return api.put(e).then(function () { return api.setMeta('lastSync', e.sentAt); }); // last time something reached the office
    }).catch(function (err) {
      if (err instanceof AuthError) { e.status = 'waiting'; e.error = null; return api.put(e); }
      e.status = err instanceof Rejected ? 'rejected' : 'failed';
      e.error = String(err.message || err);
      e.attempts = (e.attempts || 0) + 1;
      return api.put(e);
    });
  }

  return api;
})();
