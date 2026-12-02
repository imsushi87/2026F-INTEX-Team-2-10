/**
 * services/store.js — temporary in-memory data store, shaped like the team's
 * approved PostgreSQL design (database/srca_create.sql).
 *
 * Inquiries (the CRM) live in PostgreSQL: see services/inquiries.js.
 * Field entries and site content below are still in memory until their
 * database versions are wired up (FIELDENTRY / PAGECONTENT tables).
 *
 * WHY: the front end (public form, admin, field app) needs real behaviour to
 * design and test against before PostgreSQL is connected. Every route talks to
 * these functions only, so swapping this file for SQL queries (same function
 * names, returning Promises) won't touch the routes or views. Each section names
 * the tables it stands in for. Data resets whenever the server restarts.
 *
 * All seeded records are SAMPLE data and are labelled as such in the admin UI.
 */
const programs = require('../data/programs');

// ---- Helpers -------------------------------------------------------------
const daysAgo = (n) => new Date(Date.now() - n * 24 * 60 * 60 * 1000);

/** Count business days (Mon–Fri) between a date and now. */
function businessDaysSince(date) {
  let count = 0;
  const d = new Date(date);
  const now = new Date();
  while (d < now) {
    d.setDate(d.getDate() + 1);
    const day = d.getDay();
    if (day !== 0 && day !== 6 && d <= now) count++;
  }
  return count;
}

// ---- AUDITLOG: every admin create/update/publish/export --------------------
const auditLog = [];
const audit = (staff, action, table, record) =>
  auditLog.unshift({ staff, at: new Date(), action, table, record: String(record) });

// ---- FIELDENTRY (+ ENTRYMETRIC, PHOTO, ENTRYPHOTO, PHOTOCONSENT) ---------------
// An entry belongs to exactly one PROJECT or one BUSINESS. Metrics are rows of
// { metricTypeId, value }. Each photo has its own consent rows, one per person.
const consent = (first, last, extra = {}) => ({
  consentFirst: first, consentLast: last, isMinor: false, guardianFirst: null, guardianLast: null,
  consentMethod: 'Verbal', withdrawn: false, ...extra,
});
// SAMPLE rows copied from database/srca_populate.sql (FIELDENTRY 1-4 with their
// ENTRYMETRIC, PHOTO and PHOTOCONSENT rows) so the admin matches the database.
const fieldEntries = [
  { id: 1, deviceEntryId: 'A7F3-0001', entryDate: new Date('2026-11-18'), recordedBy: 'Ruth Kwaiga', projectId: 1, businessId: null, entryType: 'Visit',
    metrics: [{ metricTypeId: 1, value: 6 }], note: 'Installed tank and sink at the Tome family home.', latitude: -9.428, longitude: 159.931,
    photos: [{ photoFile: '/img/photos/water.webp', caption: 'New water tank', altText: 'A newly installed water tank beside a home', uploadStatus: 'Uploaded',
      consents: [consent('Mele', 'Tome', { consentDate: new Date('2026-11-18') })] }],
    reviewStatus: 'approved', reviewedBy: 'Daniel Fiu', reviewedDate: new Date('2026-11-19') },
  { id: 2, deviceEntryId: 'B2C9-0014', entryDate: new Date('2026-11-20'), recordedBy: 'Peter Sade', projectId: null, businessId: 1, entryType: 'Business metrics',
    metrics: [{ metricTypeId: 3, value: 4 }, { metricTypeId: 4, value: 120 }, { metricTypeId: 5, value: 3200 }], note: 'Strong week, new shave ice flavor.',
    latitude: -9.431, longitude: 159.952, photos: [], reviewStatus: 'pending', version: 2 },
  { id: 3, deviceEntryId: 'A7F3-0002', entryDate: new Date('2026-11-21'), recordedBy: 'Ruth Kwaiga', projectId: 2, businessId: null, entryType: 'People served',
    metrics: [{ metricTypeId: 2, value: 42 }], note: 'Term 3 fees paid for 42 students.', latitude: -8.768, longitude: 160.703,
    photos: [], reviewStatus: 'approved', reviewedBy: 'Emily Carter', reviewedDate: new Date('2026-11-22') },
  { id: 4, deviceEntryId: 'B2C9-0015', entryDate: new Date('2026-11-22'), recordedBy: 'Peter Sade', projectId: null, businessId: 2, entryType: 'Business metrics',
    metrics: [{ metricTypeId: 3, value: 3 }, { metricTypeId: 4, value: 90 }, { metricTypeId: 5, value: 850 }], note: 'Day-old chicks arrived late.',
    latitude: -9.417, longitude: 160.082, photos: [], reviewStatus: 'rejected', rejectionReason: 'Revenue looks off; please re-check.',
    reviewedBy: 'Daniel Fiu', reviewedDate: new Date('2026-11-23') },
].map((e) => ({ version: 1, source: 'sample', conflict: null, createdOnDevice: e.entryDate, syncedAt: e.entryDate, ...e }));

/** Adds display values (project or business name, pillar, place) to an entry. */
function describeEntry(e) {
  if (!e) return null;
  const project = e.projectId ? programs.getProject(e.projectId) : null;
  const business = e.businessId ? programs.getBusiness(e.businessId) : null;
  const target = project || business || {};
  return {
    ...e,
    targetName: target.name || 'Unknown',
    targetKind: project ? 'Project' : 'Business',
    pillar: project ? project.pillar : 'jobs', // businesses always count as Job creation
    place: programs.placeName(target.locationId),
    metricRows: e.metrics.map((m) => ({ ...m, type: programs.getMetricType(m.metricTypeId) || { name: `Metric ${m.metricTypeId}`, unit: '' } })),
  };
}

const listFieldEntries = (status) =>
  fieldEntries.filter((e) => !status || e.reviewStatus === status).sort((a, b) => b.entryDate - a.entryDate).map(describeEntry);
const getFieldEntry = (id) => describeEntry(fieldEntries.find((e) => e.id === Number(id)));
function reviewFieldEntry(id, decision, reason, reviewer = 'Grace Tuhaika') {
  const entry = fieldEntries.find((e) => e.id === Number(id));
  if (!entry || !['approved', 'rejected'].includes(decision)) return null;
  entry.reviewStatus = decision;
  entry.rejectionReason = decision === 'rejected' ? reason || 'No reason given' : null;
  entry.reviewedBy = reviewer;
  entry.reviewedDate = new Date();
  audit(reviewer, 'update', 'FIELDENTRY', entry.id);
  return entry;
}

/** Latest approved value of a metric for a business (people employed, monthly revenue). */
function latestBusinessMetric(businessId, metricName) {
  const mt = programs.metricTypes.find((m) => m.name === metricName);
  const entry = fieldEntries
    .filter((e) => e.businessId === businessId && e.reviewStatus === 'approved' && e.metrics.some((m) => m.metricTypeId === mt.id))
    .sort((a, b) => b.entryDate - a.entryDate)[0];
  if (!entry) return null;
  return { value: entry.metrics.find((m) => m.metricTypeId === mt.id).value, date: entry.entryDate, sample: entry.source === 'sample' };
}

// ---- Field app sync (offline entries) -------------------------------------
// The phone makes FIELDENTRY.DeviceEntryID. Saving is idempotent: the same
// DeviceEntryID twice never creates a duplicate (ON CONFLICT (DeviceEntryID)).
let nextFieldId = 200;
const byDeviceId = new Map();

/**
 * Save an entry from the field app. Returns { entry, status }:
 *   'created'   – new entry, now Pending review
 *   'duplicate' – already had this exact Version (a retried send)
 *   'updated'   – an edit made on the phone to an entry still Pending
 *   'conflict'  – the entry changed on the server since the phone last saw it;
 *                 both versions are kept and staff choose one in the admin.
 */
function saveFieldEntry(input) {
  const existing = byDeviceId.get(input.deviceEntryId);
  const fields = {
    entryDate: new Date(input.entryDate), recordedBy: input.recordedBy, projectId: input.projectId, businessId: input.businessId,
    entryType: input.entryType, metrics: input.metrics, note: input.note, latitude: input.latitude, longitude: input.longitude,
  };
  if (!existing) {
    const entry = {
      id: nextFieldId++, deviceEntryId: input.deviceEntryId, version: input.version || 1, ...fields,
      photos: input.photo ? [{ photoFile: null, caption: input.photo.caption, altText: input.photo.altText, uploadStatus: 'Pending', consents: input.consents }] : [],
      reviewStatus: 'pending', source: 'field-app', createdOnDevice: new Date(input.createdOnDevice || Date.now()), syncedAt: new Date(), conflict: null,
    };
    fieldEntries.unshift(entry);
    byDeviceId.set(entry.deviceEntryId, entry);
    return { entry, status: 'created' };
  }
  if ((input.version || 1) === existing.version) return { entry: existing, status: 'duplicate' };
  // The phone edited from an older copy and the server copy moved on (or was
  // already reviewed): keep both instead of silently overwriting.
  if (existing.reviewStatus !== 'pending' || (input.baseVersion || 1) !== existing.version) {
    existing.conflict = { receivedAt: new Date(), version: input.version, ...fields };
    return { entry: existing, status: 'conflict' };
  }
  Object.assign(existing, fields, { version: input.version, syncedAt: new Date() });
  if (input.photo && existing.photos[0]) Object.assign(existing.photos[0], { caption: input.photo.caption, altText: input.photo.altText, consents: input.consents });
  return { entry: existing, status: 'updated' };
}

/** PHOTO.PhotoFile is unique: the server names each file after its entry. */
function attachFieldPhoto(deviceEntryId, url) {
  const entry = byDeviceId.get(deviceEntryId);
  if (!entry) return null;
  if (!entry.photos.length) entry.photos.push({ caption: null, altText: null, consents: [] });
  Object.assign(entry.photos[0], { photoFile: url, uploadStatus: 'Uploaded', uploadDate: new Date() });
  return entry;
}

/** Staff pick which version wins after a sync conflict; saved with Version + 1. */
function resolveFieldConflict(id, keep, staff = 'Grace Tuhaika') {
  const entry = fieldEntries.find((e) => e.id === Number(id));
  if (!entry || !entry.conflict) return null;
  const { receivedAt, version, ...phone } = entry.conflict;
  if (keep === 'phone') Object.assign(entry, phone);
  entry.version = Math.max(entry.version, version || 0) + 1;
  entry.conflict = null;
  audit(staff, 'update', 'FIELDENTRY', entry.id);
  return describeEntry(entry);
}

const findFieldEntryByDeviceId = (id) => byDeviceId.get(id) || null;

// ---- Site management --------------------------------------------------------
// PAGECONTENT: one row per version of a page section. Editing adds Version + 1
// as Draft; publishing marks it Published. The site shows the highest published Version.
let nextPageContentId = 1;
const pageContent = [];
function addPageVersion(page, section, text, status, staff, date = new Date()) {
  const prior = pageContent.filter((r) => r.page === page && r.section === section);
  const row = { id: nextPageContentId++, page, section, version: prior.length + 1, content: text, status, editedBy: staff, editedDate: date,
    publishedBy: status === 'Published' ? staff : null, publishedDate: status === 'Published' ? date : null };
  pageContent.push(row);
  return row;
}
[
  ['Home', 'Hero', 'Rise & care for the Solomon Islands'],
  ['Home', 'Mission', 'Uplift families in the Solomon Islands by bridging the gap between need and opportunity, with dignity, faith and self-reliance.'],
  ['About', 'Our story', 'SR&C was founded in 2025 by a couple serving a mission in the Solomon Islands.'],
  ['Our work', 'Introduction', 'Three pillars: Education, Clean water & shelter, and Job creation.'],
  ['Get involved', 'Introduction', 'Choose a path, tell us a little about yourself, and a real person from SR&C will reply within 5 business days.'],
].forEach(([p, s, t], n) => addPageVersion(p, s, t, 'Published', 'Emily Carter', daysAgo(20 - n)));

const pageSections = () => {
  const keys = [...new Set(pageContent.map((r) => `${r.page}|${r.section}`))];
  return keys.map((k) => {
    const rows = pageContent.filter((r) => `${r.page}|${r.section}` === k).sort((a, b) => b.version - a.version);
    return { key: k, page: rows[0].page, section: rows[0].section, latest: rows[0], live: rows.find((r) => r.status === 'Published') || null, versions: rows };
  });
};
const getPageSection = (key) => pageSections().find((s) => s.key === key) || null;
function savePageSection(key, text, action, staff = 'Grace Tuhaika') {
  const s = getPageSection(key);
  if (!s) return null;
  const row = addPageVersion(s.page, s.section, text, action === 'publish' ? 'Published' : 'Draft', staff);
  audit(staff, action === 'publish' ? 'publish' : 'create', 'PAGECONTENT', row.id);
  return row;
}

// STORY: written by staff, about a project or business (or neither), optionally from one field entry.
let nextStoryId = 1;
const stories = [
  { title: 'A roof before cyclone season', body: 'SAMPLE story drafted from an approved field entry.', projectId: 3, businessId: null, fieldEntryId: null, status: 'Draft', writtenBy: 'Emily Carter' },
  { title: 'Clean water for a family of eight', body: 'SAMPLE story about a new WASH station in White River.', projectId: 1, businessId: null, fieldEntryId: 1, status: 'Published', writtenBy: 'Emily Carter', publishedDate: daysAgo(4) },
].map((s) => ({ id: nextStoryId++, ...s }));
const getStory = (id) => stories.find((s) => s.id === Number(id)) || null;
function saveStory(id, { title, body, target, status }, staff = 'Grace Tuhaika') {
  const s = getStory(id);
  if (!s) return null;
  Object.assign(s, { title: title || s.title, body: body || s.body });
  if (target !== undefined) {
    const [kind, tid] = String(target).split(':');
    s.projectId = kind === 'project' ? Number(tid) : null;
    s.businessId = kind === 'business' ? Number(tid) : null;
  }
  if (status && status !== s.status) { s.status = status; if (status === 'Published') s.publishedDate = new Date(); }
  audit(staff, status === 'Published' ? 'publish' : 'update', 'STORY', s.id);
  return s;
}

/** PROJECT / BUSINESS edits from Site management (description + status or stage). */
/**
 * Saves a PROJECT or BUSINESS. `endDate` (YYYY-MM-DD, '' clears it) maps to EndDate:
 * once it has passed, the program is hidden from the public site and field app but kept
 * for history (never hard-deleted, because field entries and stories point to it).
 */
function saveProgram(kind, id, { name, description, statusOrStage, endDate }, staff = 'Grace Tuhaika') {
  const item = kind === 'project' ? programs.getProject(id) : programs.getBusiness(id);
  if (!item) return null;
  if (name) item.name = name;
  if (description) item.description = description;
  if (statusOrStage) item[kind === 'project' ? 'status' : 'stage'] = statusOrStage;
  if (endDate !== undefined) {
    const valid = endDate === '' || (/^\d{4}-\d{2}-\d{2}$/.test(endDate) && (!item.startDate || endDate >= item.startDate));
    if (!valid) return { error: 'End date must be a real date on or after the start date.' };
    item.endDate = endDate || null;
  }
  audit(staff, 'update', kind.toUpperCase(), item.id);
  return item;
}

module.exports = {
  listFieldEntries, getFieldEntry, reviewFieldEntry, latestBusinessMetric,
  saveFieldEntry, attachFieldPhoto, resolveFieldConflict, findFieldEntryByDeviceId,
  pageSections, getPageSection, savePageSection, stories, getStory, saveStory, saveProgram,
  audit, auditLog,
};
