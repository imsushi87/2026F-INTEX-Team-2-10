/**
 * outbox.js — the phone's "outbox" for field entries (IndexedDB) + sync.
 *
 * Used by BOTH the page (field.js) and the service worker (sw.js), so it only
 * uses things available in both: indexedDB, fetch, Blob. No DOM.
 *
 * Entry states:  waiting -> sending -> sent   (or failed -> retried later)
 * An entry with a photo is 'sent' only after BOTH the record and the photo
 * reach the server. If the photo upload drops, only the photo is retried.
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
    if (self.crypto && crypto.randomUUID) return crypto.randomUUID();
    return 'id-' + Date.now().toString(36) + '-' + Math.random().toString(36).slice(2, 10);
  }

  var api = {
    newId: newId,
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

    /**
     * Send every entry that isn't fully sent. Safe to call any time, as often
     * as you like (on app open, when signal returns, on the Sync button, from
     * the service worker's background sync). A simple lock stops overlaps.
     */
    sync: function () {
      if (api._syncing) return api._syncing;
      api._syncing = api.all().then(function (list) {
        var todo = list.filter(function (e) { return e.status !== 'sent'; });
        if (!todo.length) return;
        return todo.reduce(function (p, e) {
          return p.then(function () { return sendOne(e); });
        }, Promise.resolve()).then(function () {
          return api.all();
        }).then(function (updated) {
          if (updated.every(function (e) { return e.status === 'sent'; })) return api.setMeta('lastSync', Date.now());
        });
      }).finally(function () { api._syncing = null; });
      return api._syncing;
    },
  };

  // 401 = the phone's sign-in has expired (or the account was switched off). Entries
  // stay queued; field.js sees authRequired and asks the person to sign in again.
  function checkAuth(r) {
    if (r.status === 401 || r.status === 403) { api.authRequired = true; throw new Error('Sign in again to send'); }
  }

  // Send one entry: first the record (JSON), then its photo (raw JPEG). Each part is
  // marked done as it succeeds, so an interrupted upload resumes where it stopped.
  function sendOne(e) {
    if (api.authRequired) return Promise.resolve(); // don't hammer the server until they sign in
    e.status = 'sending'; e.error = null;
    return api.put(e).then(function () {
      if (e.serverStatus === 'saved') return; // record already on server; maybe only the photo is left
      return fetch('/api/field/entries', {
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
      }).then(function (r) {
        checkAuth(r);
        if (!r.ok) throw new Error('Server said ' + r.status);
        return r.json();
      }).then(function (data) {
        e.serverStatus = 'saved'; e.serverId = data.id;
        if (data.status === 'conflict') e.conflict = true; // staff will choose a version in the admin
      });
    }).then(function () {
      if (!e.photo || e.photoSent) return;
      return fetch('/api/field/entries/' + encodeURIComponent(e.deviceEntryId) + '/photo', {
        method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'image/jpeg' }, body: e.photo,
      }).then(function (r) { checkAuth(r); if (!r.ok) throw new Error('Photo upload failed (' + r.status + ')'); e.photoSent = true; });
    }).then(function () {
      e.status = 'sent'; e.sentAt = Date.now();
      return api.put(e);
    }).catch(function (err) {
      // No signal or server error: leave it in the outbox for next time.
      e.status = 'failed'; e.error = navigator.onLine === false ? 'No signal' : String(err.message || err);
      e.attempts = (e.attempts || 0) + 1;
      return api.put(e);
    });
  }

  return api;
})();
