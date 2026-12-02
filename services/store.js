/**
 * services/store.js — temporary in-memory data store, shaped like the team's
 * approved PostgreSQL design (see /mnt/project-files/reference/database/).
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

// ---- CONTACT + INQUIRY (+ INQUIRYPILLAR, INQUIRYSUPPORT, STATUSHISTORY, NOTE) ----
// One CONTACT per email. Every form submission is a new INQUIRY with its own
// status, owner, notes and status history.
let nextContactId = 1;
const contacts = new Map(); // email (lowercase) -> contact
function findOrCreateContact({ email, contactFirst, contactLast, phone }) {
  const key = String(email || '').trim().toLowerCase();
  let c = contacts.get(key);
  if (!c) {
    c = { id: nextContactId++, email: key, contactFirst, contactLast, phone: phone || null };
    contacts.set(key, c);
  } else {
    // ON CONFLICT (Email) DO UPDATE: keep the newest name and phone.
    if (contactFirst) c.contactFirst = contactFirst;
    if (contactLast) c.contactLast = contactLast;
    if (phone) c.phone = phone;
  }
  return c;
}

let nextInquiryId = 1;
const inquiries = [];

function addInquiry(data, submittedAt = new Date()) {
  const contact = findOrCreateContact(data);
  const inquiry = {
    id: nextInquiryId++,
    contactId: contact.id,
    submittedAt,
    type: data.type,                       // INQUIRYTYPE
    status: 'New',                         // INQUIRYSTATUS: new inquiries start as New
    owner: 'Unassigned',                   // OwnerStaffID (NULL)
    orgName: data.orgName || null,         // ORGANIZATION.OrgName (matched case-insensitively later)
    orgType: data.orgName ? data.orgType || null : null,
    role: data.role || null,
    program: data.program || null,
    country: data.country,
    state: data.country === 'United States' ? data.state || null : null,
    givingRange: data.givingRange || null,
    pillars: data.pillars || [],           // INQUIRYPILLAR rows
    support: data.support || [],           // INQUIRYSUPPORT rows
    message: data.message,
    newsletterOptIn: !!data.newsletterOptIn,
    consentToContact: !!data.consentToContact,
    sourcePage: data.sourcePage || '/get-involved',
    spamFlag: false,
    firstResponseDate: null,
    statusHistory: [{ status: 'New', date: submittedAt, changedBy: 'Website' }],
    notes: [],                             // NOTE rows
    sample: !!data.sample,
  };
  inquiries.unshift(inquiry);
  return inquiry;
}

/** Inquiry joined with its contact, the way the CRM list query returns it. */
function withContact(i) {
  const c = [...contacts.values()].find((x) => x.id === i.contactId) || {};
  return { ...i, contact: c, name: `${c.contactFirst || ''} ${c.contactLast || ''}`.trim(), email: c.email, phone: c.phone };
}

const listInquiries = ({ q, status, type, owner, pillar, spam } = {}) =>
  inquiries.map(withContact).filter((i) => {
    if (!spam && i.spamFlag) return false; // spam is kept but hidden by default
    if (status && i.status !== status) return false;
    if (type && i.type !== type) return false;
    if (owner && i.owner !== owner) return false;
    if (pillar && !i.pillars.includes(pillar)) return false;
    if (q) {
      const hay = `${i.name} ${i.email} ${i.orgName || ''} ${i.message}`.toLowerCase();
      if (!hay.includes(q.toLowerCase())) return false;
    }
    return true;
  });

const getInquiry = (id) => {
  const i = inquiries.find((x) => x.id === Number(id));
  return i ? withContact(i) : null;
};

function updateInquiry(id, { status, owner, note, spamFlag, replied, author = 'Grace Tuhaika' }) {
  const inquiry = inquiries.find((x) => x.id === Number(id));
  if (!inquiry) return null;
  const today = new Date();
  if (status && status !== inquiry.status) {
    // Status change = update INQUIRY + insert STATUSHISTORY (one transaction in SQL).
    inquiry.status = status;
    inquiry.statusHistory.unshift({ status, date: today, changedBy: author });
    audit(author, 'update', 'INQUIRY', inquiry.id);
  }
  if (owner && owner !== inquiry.owner) { inquiry.owner = owner; audit(author, 'update', 'INQUIRY', inquiry.id); }
  if (typeof spamFlag === 'boolean' && spamFlag !== inquiry.spamFlag) { inquiry.spamFlag = spamFlag; audit(author, 'update', 'INQUIRY', inquiry.id); }
  // FirstResponseDate: set the first time staff reply (or move it past New).
  if (!inquiry.firstResponseDate && (replied || (status && status !== 'New'))) inquiry.firstResponseDate = today;
  if (note && note.trim()) { inquiry.notes.unshift({ date: today, author, text: note.trim() }); audit(author, 'create', 'NOTE', inquiry.id); }
  return withContact(inquiry);
}

/** No-response flag: FirstResponseDate IS NULL and more than 5 business days since SubmittedDateTime. */
const overdueInquiries = () =>
  inquiries.filter((i) => !i.spamFlag && !i.firstResponseDate && businessDaysSince(i.submittedAt) > 5).map(withContact);

const otherInquiriesFromContact = (inquiry) =>
  inquiries.filter((i) => i.contactId === inquiry.contactId && i.id !== inquiry.id).map(withContact);

// ---- FIELDENTRY (+ ENTRYMETRIC, PHOTO, ENTRYPHOTO, PHOTOCONSENT) ---------------
// An entry belongs to exactly one PROJECT or one BUSINESS. Metrics are rows of
// { metricTypeId, value }. Each photo has its own consent rows, one per person.
const consent = (first, last, extra = {}) => ({
  consentFirst: first, consentLast: last, isMinor: false, guardianFirst: null, guardianLast: null,
  consentMethod: 'Verbal', withdrawn: false, ...extra,
});
const fieldEntries = [
  { id: 101, entryDate: daysAgo(1), recordedBy: 'Daniel Fiu', projectId: 1, businessId: null, entryType: 'People served',
    metrics: [{ metricTypeId: 1, value: 8 }, { metricTypeId: 2, value: 1 }], note: 'Tank and toilet finished for a family of eight in White River.',
    latitude: -9.4319, longitude: 159.9556,
    photos: [{ photoFile: '/img/photos/water.webp', caption: 'New water tank', altText: 'A newly installed water tank beside a home', uploadStatus: 'Uploaded',
      consents: [consent('Head of', 'household', { consentDate: daysAgo(1) })] }],
    reviewStatus: 'pending' },
  { id: 102, entryDate: daysAgo(2), recordedBy: 'Daniel Fiu', projectId: null, businessId: 1, entryType: 'Business metrics',
    metrics: [{ metricTypeId: 4, value: 4 }, { metricTypeId: 5, value: 96 }, { metricTypeId: 6, value: 0 }], note: 'Visited two possible sites near the port.',
    latitude: -9.4275, longitude: 159.959, photos: [], reviewStatus: 'pending' },
  { id: 103, entryDate: daysAgo(3), recordedBy: 'Daniel Fiu', projectId: 2, businessId: null, entryType: 'Story',
    metrics: [{ metricTypeId: 1, value: 1 }], note: 'Roof replaced for an elderly widow before cyclone season.', latitude: -8.7676, longitude: 160.7034,
    photos: [{ photoFile: '/img/photos/building.webp', caption: 'Roof repair', altText: 'SR&C crew working on a building', uploadStatus: 'Uploaded',
      consents: [consent('Homeowner', '(sample)', { consentDate: daysAgo(3), consentMethod: 'Written' })] }],
    reviewStatus: 'pending' },
  { id: 104, entryDate: daysAgo(6), recordedBy: 'Daniel Fiu', projectId: 4, businessId: null, entryType: 'People served',
    metrics: [{ metricTypeId: 3, value: 42 }], note: 'Term 1 fees paid for 42 students.', latitude: null, longitude: null,
    photos: [], reviewStatus: 'approved', reviewedBy: 'Emily Carter', reviewedDate: daysAgo(5) },
  { id: 106, entryDate: daysAgo(9), recordedBy: 'Daniel Fiu', projectId: null, businessId: 1, entryType: 'Business metrics',
    metrics: [{ metricTypeId: 4, value: 4 }, { metricTypeId: 5, value: 120 }, { metricTypeId: 6, value: 3200 }], note: 'Trial weekend stall at the port market.',
    latitude: -9.4275, longitude: 159.959, photos: [], reviewStatus: 'approved', reviewedBy: 'Emily Carter', reviewedDate: daysAgo(8) },
  { id: 107, entryDate: daysAgo(10), recordedBy: 'Daniel Fiu', projectId: null, businessId: 2, entryType: 'Business metrics',
    metrics: [{ metricTypeId: 4, value: 3 }, { metricTypeId: 5, value: 80 }, { metricTypeId: 6, value: 1450 }], note: 'First batch of broilers sold.',
    latitude: -9.4167, longitude: 160.0667, photos: [], reviewStatus: 'approved', reviewedBy: 'Emily Carter', reviewedDate: daysAgo(9) },
  { id: 105, entryDate: daysAgo(8), recordedBy: 'Daniel Fiu', projectId: 1, businessId: null, entryType: 'Visit',
    metrics: [], note: 'Duplicate of an earlier visit.', latitude: -9.43, longitude: 159.95,
    photos: [], reviewStatus: 'rejected', rejectionReason: 'Duplicate entry', reviewedBy: 'Emily Carter', reviewedDate: daysAgo(7) },
].map((e) => ({ deviceEntryId: null, version: 1, source: 'sample', conflict: null, createdOnDevice: e.entryDate, syncedAt: e.entryDate, ...e }));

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
  ['About', 'Our story', 'SRCA was founded in 2025 by a couple serving a mission in the Solomon Islands.'],
  ['Our work', 'Introduction', 'Three pillars: Education, Clean water & shelter, and Job creation.'],
  ['Get involved', 'Introduction', 'Choose a path, tell us a little about yourself, and a real person from SRCA will reply within 5 business days.'],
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
  { title: 'A roof before cyclone season', body: 'SAMPLE story drafted from an approved field entry.', projectId: 2, businessId: null, fieldEntryId: 103, status: 'Draft', writtenBy: 'Emily Carter' },
  { title: 'Clean water for a family of eight', body: 'SAMPLE story about a new WASH station in White River.', projectId: 1, businessId: null, fieldEntryId: 101, status: 'Published', writtenBy: 'Emily Carter', publishedDate: daysAgo(4) },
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
function saveProgram(kind, id, { name, description, statusOrStage }, staff = 'Grace Tuhaika') {
  const item = kind === 'project' ? programs.getProject(id) : programs.getBusiness(id);
  if (!item) return null;
  if (name) item.name = name;
  if (description) item.description = description;
  if (statusOrStage) item[kind === 'project' ? 'status' : 'stage'] = statusOrStage;
  audit(staff, 'update', kind.toUpperCase(), item.id);
  return item;
}

// ---- Seed SAMPLE inquiries (contacts from the team's database sample data) ----
[
  [{ type: 'Donor', contactFirst: 'Mark', contactLast: 'Jensen', email: 'mark.jensen@example.com', country: 'United States', state: 'Utah', pillars: ['education'], support: ['Funding'], givingRange: '$1,000 - $4,999', message: 'I would like to sponsor school fees for a few students.' }, 20, { status: 'Partner/Donor', owner: 'Grace Tuhaika' }],
  [{ type: 'Volunteer/mentor', contactFirst: 'Mark', contactLast: 'Jensen', email: 'mark.jensen@example.com', country: 'United States', state: 'Utah', pillars: ['jobs'], support: ['Mentoring'], message: 'I could also mentor the new café managers remotely.' }, 2, {}],
  [{ type: 'University', contactFirst: 'Alisha', contactLast: 'Nguyen', email: 'anguyen@example.edu', orgName: 'BYU', orgType: 'University', role: 'Professor', program: 'Information Systems', country: 'United States', state: 'Utah', pillars: ['jobs'], support: ['Student projects'], message: 'Our capstone teams could help with business plans for the café pilot.' }, 9, {}],
  [{ type: 'Business', contactFirst: 'Tom', contactLast: 'Riley', email: 'tom@example.com', orgName: 'Pacific Supply Co.', orgType: 'Business', role: 'Owner', country: 'Australia', pillars: ['jobs'], support: ['Expertise', 'In-kind'], message: 'We supply poultry equipment and could help the farming pilot.' }, 12, { status: 'In conversation', owner: 'Emily Carter' }],
  [{ type: 'Funder', contactFirst: 'David', contactLast: 'Chen', email: 'dchen@example.org', orgName: 'Harbor Family Foundation', orgType: 'Foundation', role: 'Program officer', country: 'United States', state: 'California', pillars: ['basic-needs', 'education'], support: ['Funding'], givingRange: '$25,000+', message: 'Please send your latest annual report and governance documents.' }, 7, {}],
].forEach(([data, ago, extra]) => {
  const i = addInquiry({ ...data, newsletterOptIn: true, consentToContact: true, sample: true }, daysAgo(ago));
  if (extra.status) {
    i.status = extra.status;
    i.statusHistory.unshift({ status: 'Contacted', date: daysAgo(ago - 1), changedBy: extra.owner });
    if (extra.status !== 'Contacted') i.statusHistory.unshift({ status: extra.status, date: daysAgo(Math.max(ago - 5, 1)), changedBy: extra.owner });
    i.firstResponseDate = daysAgo(ago - 1);
  }
  if (extra.owner) i.owner = extra.owner;
});

module.exports = {
  addInquiry, listInquiries, getInquiry, updateInquiry, overdueInquiries, otherInquiriesFromContact, businessDaysSince,
  listFieldEntries, getFieldEntry, reviewFieldEntry, latestBusinessMetric,
  saveFieldEntry, attachFieldPhoto, resolveFieldConflict, findFieldEntryByDeviceId,
  pageSections, getPageSection, savePageSection, stories, getStory, saveStory, saveProgram,
  audit, auditLog,
  allInquiries: () => inquiries.filter((i) => !i.spamFlag).map(withContact),
};
