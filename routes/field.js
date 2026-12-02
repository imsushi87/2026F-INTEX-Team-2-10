/**
 * routes/field.js — the offline-first field app (PWA) and its sync API.
 *
 *   GET  /field                         app shell (all 4 screens, one small page)
 *   GET  /field/sw.js                   service worker (caches the shell for offline use)
 *   GET  /field/manifest.webmanifest    lets Android "Add to Home screen"
 *   POST /api/field/entries             save one entry (idempotent by clientId)
 *   POST /api/field/entries/:clientId/photo   attach the entry's photo (sent separately)
 *
 * WHY separate photo upload: the small text part of an entry syncs first, so
 * the record reaches staff even on a weak signal; the photo follows and is
 * retried on its own if the connection drops.
 *
 * Auth: PREVIEW. Real sign-in (APP-05) will protect /api/field/* with the
 * same session cookie as the admin; the field app already sends credentials.
 */
const fs = require('fs');
const path = require('path');
const express = require('express');
const store = require('../services/store');
const pillars = require('../data/pillars');
const projects = require('../data/field-projects');
const options = require('../data/options');

const router = express.Router();
const api = express.Router();
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'field');
fs.mkdirSync(UPLOAD_DIR, { recursive: true });

// Bump when field files change so phones download the new version.
const APP_VERSION = 'field-v3';

// ---- App shell -------------------------------------------------------------
router.get('/', (req, res) => {
  res.render('field/app', {
    appVersion: APP_VERSION,
    bootData: { projects, pillars: pillars.map((p) => ({ slug: p.slug, name: p.name })), entryTypes: options.entryTypes },
  });
});

// The service worker must be served from /field/ so it can control /field pages.
router.get('/sw.js', (req, res) => {
  res.type('application/javascript').set({ 'Cache-Control': 'no-cache', 'Service-Worker-Allowed': '/field' }); // lets the worker cover /field as well as /field/
  res.send(fs.readFileSync(path.join(__dirname, '..', 'views', 'field', 'sw.js'), 'utf8').replace('__VERSION__', APP_VERSION));
});

router.get('/manifest.webmanifest', (req, res) => {
  res.type('application/manifest+json').json({
    name: 'SRCA Field',
    short_name: 'SRCA Field',
    start_url: '/field',
    scope: '/field',
    display: 'standalone',
    background_color: '#ffffff',
    theme_color: '#000000',
    icons: [
      { src: '/field/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/field/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any maskable' },
    ],
  });
});

// ---- Sync API ----------------------------------------------------------------
const CLIENT_ID = /^[a-zA-Z0-9-]{8,64}$/;
const num = (v) => (v === '' || v == null ? undefined : Math.max(0, Math.min(1e9, Number(v) || 0)));

api.post('/entries', express.json({ limit: '50kb' }), (req, res) => {
  const b = req.body || {};
  const project = projects.find((p) => p.id === b.projectId);
  const errors = [];
  if (!CLIENT_ID.test(b.clientId || '')) errors.push('clientId');
  if (!project) errors.push('project');
  if (!options.entryTypes.includes(b.type)) errors.push('type');
  if (!b.date || isNaN(new Date(b.date))) errors.push('date');
  if (errors.length) return res.status(422).json({ ok: false, errors });

  // Keep only known metric names, as numbers.
  const metrics = {};
  for (const [k, label] of [['peopleServed', 'People served'], ['employees', 'Employees'], ['hours', 'Hours'], ['revenue', 'Monthly revenue (SBD)']]) {
    const v = num(b.metrics && b.metrics[k]);
    if (v !== undefined) metrics[label] = v;
  }
  const loc = b.location && Number.isFinite(+b.location.lat) && Number.isFinite(+b.location.lng)
    ? `${(+b.location.lat).toFixed(5)}, ${(+b.location.lng).toFixed(5)}` : String(b.locationText || '').slice(0, 120) || null;

  const { entry, status } = store.saveFieldEntry({
    clientId: b.clientId, version: Number(b.version) || 1, baseVersion: Number(b.baseVersion) || 1,
    date: b.date, worker: String(b.worker || 'Field staff').slice(0, 80),
    project: project.name, pillar: project.pillar, type: b.type, metrics,
    note: String(b.note || '').slice(0, 2000), location: loc, hasPhoto: !!b.hasPhoto,
    consent: b.consent && b.consent.recorded ? {
      recorded: true, by: String(b.consent.by || '').slice(0, 120),
      guardian: String(b.consent.guardian || '').slice(0, 120), at: b.consent.at,
    } : { recorded: false },
  });
  res.status(status === 'created' ? 201 : 200).json({ ok: true, status, id: entry.id, version: entry.version });
});

// Photo arrives as a JPEG body (already shrunk to ~150 KB on the phone).
api.post('/entries/:clientId/photo', express.raw({ type: 'image/jpeg', limit: '1mb' }), (req, res) => {
  const { clientId } = req.params;
  if (!CLIENT_ID.test(clientId) || !store.findFieldEntryByClientId(clientId)) return res.status(404).json({ ok: false });
  if (!Buffer.isBuffer(req.body) || req.body.length < 100 || req.body[0] !== 0xff || req.body[1] !== 0xd8) {
    return res.status(415).json({ ok: false, error: 'Expected a JPEG image' });
  }
  // TODO(AWS): store in S3 instead of local disk (Beanstalk disks are temporary).
  fs.writeFileSync(path.join(UPLOAD_DIR, `${clientId}.jpg`), req.body);
  store.attachFieldPhoto(clientId, `/uploads/field/${clientId}.jpg`);
  res.json({ ok: true });
});

module.exports = { router, api };
