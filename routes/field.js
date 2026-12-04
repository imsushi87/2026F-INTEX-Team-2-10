/**
 * routes/field.js — the offline-first field app (PWA) and its sync API.
 *
 *   GET  /field                         app shell (all 4 screens, one small page)
 *   GET  /field/sw.js                   service worker (caches the shell for offline use)
 *   GET  /field/manifest.webmanifest    lets Android "Add to Home screen"
 *   POST /api/field/entries             save one entry (idempotent by DeviceEntryID)
 *   POST /api/field/entries/:deviceEntryId/photo   attach the entry's photo (sent separately)
 *
 * WHY separate photo upload: the small text part of an entry syncs first, so
 * the record reaches staff even on a weak signal; the photo follows and is
 * retried on its own if the connection drops.
 *
 * Auth (APP-07): /api/field/* needs the same staff session cookie as the admin
 * portal (sign-in: POST /api/field/login, routes/auth.js), and the account's
 * STAFFUSER.CanSubmitFieldEntries flag. Entries are credited to the signed-in
 * person, not to a name the phone sends. A 401 leaves entries queued on the phone.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const fieldEntries = require('../services/field-entries');
const catalog = require('../services/catalog');
const pillars = require('../data/pillars');
const options = require('../data/options');
const { requireAuth } = require('../middleware/auth');

const router = express.Router();
const api = express.Router();
const { UPLOAD_DIR } = fieldEntries;
fs.mkdirSync(UPLOAD_DIR, { recursive: true });
// Pass errors from async handlers to the error handler (Express 4 doesn't do this itself).
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Bump when field files change so phones download the new version.
const APP_VERSION = 'field-v14';

// ---- App shell -------------------------------------------------------------
router.get('/', wrap(async (req, res) => {
  const programs = await catalog.load();
  res.render('field/app', {
    appVersion: APP_VERSION,
    // Everything the forms need offline: PROJECT and BUSINESS pickers, ENTRYTYPE and
    // METRICTYPE (with units), and the consent methods.
    bootData: {
      // pillar (slug) lets the form show which pillar an entry counts toward; businesses are always Job creation.
      projects: programs.activeProjects().filter((p) => p.status !== 'Completed').map((p) => ({ id: p.id, name: p.name, place: programs.placeName(p.locationId), pillar: p.pillar })),
      businesses: programs.activeBusinesses().map((b) => ({ id: b.id, name: b.name, place: programs.placeName(b.locationId), pillar: 'jobs' })),
      pillars: pillars.map((p) => ({ slug: p.slug, name: p.name })),
      entryTypes: programs.entryTypes,
      metricTypes: programs.metricTypes,
      consentMethods: options.consentMethods,
    },
  });
}));

// The service worker must be served from /field/ so it can control /field pages.
router.get('/sw.js', (req, res) => {
  res.type('application/javascript').set({ 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/field' }); // lets the worker cover /field as well as /field/
  res.send(fs.readFileSync(path.join(__dirname, '..', 'views', 'field', 'sw.js'), 'utf8').replaceAll('__VERSION__', APP_VERSION));
});

// Web app manifest: lets Android "Add to Home screen" install the field app with its own icon.
router.get('/manifest.webmanifest', (req, res) => {
  res.type('application/manifest+json').json({
    name: 'SR&C Field',
    short_name: 'SR&C Field',
    start_url: '/field',
    scope: '/field',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#ffffff', // matches the light header; pages set black for dark mode via <meta name="theme-color">
    icons: [
      { src: '/field/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/field/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
    ],
  });
});

// ---- Sync API ----------------------------------------------------------------
// Payload fields are named after FIELDENTRY / ENTRYMETRIC / PHOTO / PHOTOCONSENT columns.
const DEVICE_ID = /^[a-zA-Z0-9-]{8,50}$/; // FIELDENTRY.DeviceEntryID is VARCHAR(50)
// Trim text from the phone and cut it to the column length.
const txt = (v, n) => String(v ?? '').trim().slice(0, n);
// What each entry type needs (the field app checks the same rules before saving on the phone).
const BUSINESS_ONLY = ['Business metrics'];           // business numbers belong to a business, never a project
const NEEDS_A_NUMBER = ['People served', 'Business metrics'];
const STORY_MIN = 10;                                  // characters of story text
// Plain-language reasons the phone shows under "Needs fixing", so staff know what to change.
const PROBLEMS = {
  deviceEntryId: 'This entry has a broken ID. Copy the details into a new entry.',
  projectOrBusiness: 'Choose the project or business again (the one picked is no longer available).',
  businessOnly: 'Business metrics must be for a business, not a project. Edit it and choose the business.',
  entryType: 'Choose what kind of entry this is again.',
  entryDate: 'Check the date.',
  metrics: 'Add at least one number.',
  story: 'Write a few words about the story.',
  consents: 'Add the name of everyone in the photo (and a parent or guardian for a child), or remove the photo.',
};
// A valid latitude (|v| <= 90) or longitude (|v| <= 180) rounded to 6 decimals (about 10 cm), else null.
const coord = (v, lim) => (v === null || v === undefined || v === '' || !Number.isFinite(+v) || Math.abs(+v) > lim ? null : Math.round(+v * 1e6) / 1e6);

// Every sync call needs a signed-in staff member allowed to submit field entries.
api.use(requireAuth, (req, res, next) => (req.staff.canSubmitField
  ? next() : res.status(403).json({ ok: false, error: 'Your account can’t submit field entries.' })));
// Lets the app check, when it opens with signal, whether its saved session still works.
api.get('/me', (req, res) => res.json({ name: req.staff.name, email: req.staff.email }));

// Receive one entry from the phone's outbox. Everything is checked again here (the phone
// can't be trusted), then saved by services/field-entries.js saveFieldEntry.
api.post('/entries', express.json({ limit: '50kb' }), wrap(async (req, res) => {
  const b = req.body || {};
  const programs = await catalog.load();
  const errors = [];
  // Exactly one of ProjectID / BusinessID (database CHECK).
  const projectId = b.projectId != null && b.projectId !== '' ? Number(b.projectId) : null;
  const businessId = b.businessId != null && b.businessId !== '' ? Number(b.businessId) : null;
  if (!DEVICE_ID.test(b.deviceEntryId || '')) errors.push('deviceEntryId');
  if ((projectId === null) === (businessId === null)) errors.push('projectOrBusiness');
  else if (projectId !== null ? !programs.getProject(projectId) : !programs.getBusiness(businessId)) errors.push('projectOrBusiness');
  if (!programs.entryTypes.includes(b.entryType)) errors.push('entryType');
  else if (BUSINESS_ONLY.includes(b.entryType) && projectId !== null) errors.push('businessOnly');
  const entryDate = /^\d{4}-\d{2}-\d{2}/.test(String(b.entryDate || '')) && !isNaN(new Date(b.entryDate)) ? String(b.entryDate).slice(0, 10) : null;
  if (!entryDate) errors.push('entryDate');

  // ENTRYMETRIC rows: known METRICTYPE ids only, numbers >= 0.
  const metrics = (Array.isArray(b.metrics) ? b.metrics : [])
    .filter((m) => m && programs.getMetricType(m.metricTypeId) && m.value !== '' && m.value !== null && Number.isFinite(+m.value) && +m.value >= 0)
    .map((m) => ({ metricTypeId: Number(m.metricTypeId), value: Math.min(+m.value, 1e10) }));
  if (NEEDS_A_NUMBER.includes(b.entryType) && !metrics.length) errors.push('metrics');
  if (b.entryType === 'Story' && txt(b.note, 4000).length < STORY_MIN) errors.push('story');

  // PHOTOCONSENT rows: one per person pictured; a minor needs a guardian.
  const consents = (Array.isArray(b.consents) ? b.consents : []).slice(0, 20).map((c) => ({
    consentFirst: txt(c.consentFirst, 50), consentLast: txt(c.consentLast, 50), isMinor: !!c.isMinor,
    guardianFirst: c.isMinor ? txt(c.guardianFirst, 50) : null, guardianLast: c.isMinor ? txt(c.guardianLast, 50) : null,
    consentDate: (c.consentDate && !isNaN(new Date(c.consentDate)) ? new Date(c.consentDate) : new Date()).toISOString().slice(0, 10),
    consentMethod: options.consentMethods.includes(c.consentMethod) ? c.consentMethod : 'Verbal', withdrawn: false,
  }));
  if (consents.some((c) => !c.consentFirst || !c.consentLast || (c.isMinor && (!c.guardianFirst || !c.guardianLast)))) errors.push('consents');
  if (b.photo && !consents.length) errors.push('consents');
  if (errors.length) {
    const unique = [...new Set(errors)];
    return res.status(422).json({ ok: false, errors: unique, message: unique.map((e) => PROBLEMS[e]).join(' ') });
  }

  const created = b.createdOnDevice && !isNaN(new Date(b.createdOnDevice)) ? new Date(b.createdOnDevice) : new Date();
  const { entry, status } = await fieldEntries.saveFieldEntry({
    deviceEntryId: b.deviceEntryId, version: Math.max(1, Number(b.version) || 1), baseVersion: Number(b.baseVersion) || 1,
    entryDate, createdOnDevice: created > new Date() ? new Date() : created,
    projectId, businessId, entryType: b.entryType, metrics, note: txt(b.note, 4000),
    latitude: coord(b.latitude, 90), longitude: coord(b.longitude, 180),
    photo: b.photo ? { caption: txt(b.photo.caption, 100), altText: txt(b.photo.altText, 100) } : null,
    consents,
  }, req.staff.id); // credited to the signed-in person, never a name the phone sends
  if (status === 'forbidden') return res.status(409).json({ ok: false, error: 'That entry ID belongs to someone else.' }); // not 403: the phone treats 403 as "sign in again"
  res.status(status === 'created' ? 201 : 200).json({ ok: true, status, id: entry && entry.id, version: entry && entry.version });
}));

// Photo arrives as a JPEG body (already shrunk to ~150 KB on the phone).
// PHOTO.PhotoFile must be unique, so the file is named after the entry's DeviceEntryID.
api.post('/entries/:deviceEntryId/photo', express.raw({ type: 'image/jpeg', limit: '1mb' }), wrap(async (req, res) => {
  const { deviceEntryId } = req.params;
  if (!DEVICE_ID.test(deviceEntryId) || !(await fieldEntries.ownsDeviceEntry(deviceEntryId, req.staff.id))) return res.status(404).json({ ok: false });
  if (!Buffer.isBuffer(req.body) || req.body.length < 100 || req.body[0] !== 0xff || req.body[1] !== 0xd8) {
    return res.status(415).json({ ok: false, error: 'Expected a JPEG image' });
  }
  // TODO(AWS): store in S3 instead of local disk (Beanstalk disks are temporary) and make PhotoThumbnail.
  fs.writeFileSync(path.join(UPLOAD_DIR, fieldEntries.photoFileName(deviceEntryId)), req.body);
  await fieldEntries.attachFieldPhoto(deviceEntryId, req.staff.id);
  res.json({ ok: true });
}));

module.exports = { router, api };
