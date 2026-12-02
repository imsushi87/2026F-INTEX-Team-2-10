/**
 * services/store.js — temporary in-memory data store.
 *
 * WHY: the front end (public form + admin screens) needs real behaviour to
 * design and test against before PostgreSQL is connected (DATA-11/12/13).
 * Every route talks to these functions only, so swapping this file for SQL
 * queries (same function names, returning Promises) won't touch the routes
 * or views. Data resets whenever the server restarts.
 *
 * All seeded records are SAMPLE data and are labelled as such in the admin UI.
 */
const pillars = require('../data/pillars');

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

// ---- Inquiries (lite CRM) ------------------------------------------------
let nextInquiryId = 1;
const inquiries = [];

function addInquiry(data, createdAt = new Date()) {
  const inquiry = {
    id: nextInquiryId++,
    createdAt,
    status: 'New',
    owner: 'Unassigned',
    notes: [],
    lastStaffResponseAt: null,
    ...data,
    // Normalised email lets repeat submitters match one contact (ADM-07).
    emailNormalized: String(data.email || '').trim().toLowerCase(),
  };
  inquiries.unshift(inquiry);
  return inquiry;
}

const listInquiries = ({ q, status, type, owner } = {}) =>
  inquiries.filter((i) => {
    if (status && i.status !== status) return false;
    if (type && i.type !== type) return false;
    if (owner && i.owner !== owner) return false;
    if (q) {
      const hay = `${i.name} ${i.email} ${i.organization || ''} ${i.message}`.toLowerCase();
      if (!hay.includes(q.toLowerCase())) return false;
    }
    return true;
  });

const getInquiry = (id) => inquiries.find((i) => i.id === Number(id));

function updateInquiry(id, { status, owner, note, author = 'Preview user' }) {
  const inquiry = getInquiry(id);
  if (!inquiry) return null;
  if (status && status !== inquiry.status) {
    inquiry.notes.unshift({ at: new Date(), author, text: `Status changed from ${inquiry.status} to ${status}.`, system: true });
    if (inquiry.status === 'New') inquiry.lastStaffResponseAt = new Date();
    inquiry.status = status;
  }
  if (owner && owner !== inquiry.owner) {
    inquiry.notes.unshift({ at: new Date(), author, text: `Owner set to ${owner}.`, system: true });
    inquiry.owner = owner;
  }
  if (note && note.trim()) inquiry.notes.unshift({ at: new Date(), author, text: note.trim() });
  return inquiry;
}

/** Inquiries still "New" after 5 business days (client requirement). */
const overdueInquiries = () =>
  inquiries.filter((i) => i.status === 'New' && businessDaysSince(i.createdAt) >= 5);

// ---- Field entries -------------------------------------------------------
const fieldEntries = [
  { id: 101, date: daysAgo(1), worker: 'Peter S.', project: 'Honiara WASH stations', pillar: 'basic-needs', type: 'People served',
    metrics: { 'People served': 8 }, note: 'Tank and toilet finished for a family of eight in White River.', location: '-9.4319, 159.9556',
    photo: '/img/photos/water.webp', consent: { recorded: true, by: 'Head of household', at: daysAgo(1) }, status: 'pending' },
  { id: 102, date: daysAgo(2), worker: 'Mary L.', project: 'Café & shave ice pilot', pillar: 'jobs', type: 'Business metrics',
    metrics: { Employees: 4, Hours: 96, 'Monthly revenue (SBD)': 0 }, note: 'Visited two possible sites near the port.', location: '-9.4275, 159.9590',
    photo: null, consent: { recorded: false }, status: 'pending' },
  { id: 103, date: daysAgo(3), worker: 'Peter S.', project: 'Home repairs, Auki', pillar: 'basic-needs', type: 'Story',
    metrics: {}, note: 'Roof replaced for an elderly widow before cyclone season.', location: '-8.7676, 160.7034',
    photo: '/img/photos/building.webp', consent: { recorded: true, by: 'Homeowner', at: daysAgo(3) }, status: 'pending' },
  { id: 104, date: daysAgo(6), worker: 'Ruth A.', project: 'School fees support', pillar: 'education', type: 'People served',
    metrics: { 'People served': 42 }, note: 'Term 1 fees paid for 42 students.', location: '-9.4436, 159.9729',
    photo: null, consent: { recorded: false }, status: 'approved', reviewedBy: 'Grace P.' },
  { id: 105, date: daysAgo(8), worker: 'Mary L.', project: 'Honiara WASH stations', pillar: 'basic-needs', type: 'Visit',
    metrics: {}, note: 'Duplicate of an earlier visit.', location: '-9.43, 159.95',
    photo: null, consent: { recorded: false }, status: 'rejected', reason: 'Duplicate entry', reviewedBy: 'John K.' },
];

const listFieldEntries = (status) => fieldEntries.filter((e) => !status || e.status === status);
const getFieldEntry = (id) => fieldEntries.find((e) => e.id === Number(id));
function reviewFieldEntry(id, decision, reason, reviewer = 'Preview user') {
  const entry = getFieldEntry(id);
  if (!entry || !['approved', 'rejected'].includes(decision)) return null;
  entry.status = decision;
  entry.reason = decision === 'rejected' ? reason || 'No reason given' : null;
  entry.reviewedBy = reviewer;
  return entry;
}

// ---- Content (site management) -------------------------------------------
let nextContentId = 1;
const content = [];
const addContent = (type, title, summary, status = 'Published') =>
  content.push({ id: nextContentId++, type, title, summary, status, version: 1, updatedAt: daysAgo(nextContentId), updatedBy: 'Grace P.' });

['Home', 'About & Accountability', 'Our Work', 'Get Involved', 'Privacy Policy'].forEach((t) => addContent('Pages', t, `Text and images on the ${t} page.`));
pillars.forEach((p) => addContent('Projects', p.name, p.summary));
addContent('Businesses', 'Café & Shave Ice Shop', 'Pilot led by the SRCA women’s team.');
addContent('Businesses', 'Farming & Gardens', 'Poultry, pigs and crops for local markets.');
addContent('Businesses', 'HER Project', 'Proposed pilot with World Vision in Makira.', 'Draft');
addContent('Stories', 'A roof before cyclone season', 'SAMPLE story from an approved field entry.', 'Draft');

const listContent = (type) => content.filter((c) => !type || c.type === type);
const getContent = (id) => content.find((c) => c.id === Number(id));
function saveContent(id, { title, summary, action }, editor = 'Preview user') {
  const item = getContent(id);
  if (!item) return null;
  item.title = title || item.title;
  item.summary = summary || item.summary;
  item.status = action === 'publish' ? 'Published' : 'Draft';
  item.version += 1; // version history (ADM / CMS requirement) will become its own table.
  item.updatedAt = new Date();
  item.updatedBy = editor;
  return item;
}

// ---- Seed SAMPLE inquiries ----------------------------------------------
[
  [{ type: 'university', name: 'Sarah Jensen', email: 'sjensen@example.edu', organization: 'BYU Marriott School, IS faculty', country: 'United States', pillars: ['jobs'], support: ['student-projects'], message: 'Our capstone teams could help with business plans for the café pilot.' }, 1, {}],
  [{ type: 'donor', name: 'Tom Alvarez', email: 'tom.alvarez@example.com', country: 'United States', pillars: ['education'], support: ['funding'], givingRange: '$500 – $2,500', message: 'I would like to sponsor school fees for a few students.' }, 2, { status: 'Contacted', owner: 'Mele T.' }],
  [{ type: 'business', name: 'Lena Ward', email: 'lena@example.com', organization: 'Pacific Supply Co., Owner', country: 'Australia', pillars: ['jobs'], support: ['expertise', 'in-kind'], message: 'We supply poultry equipment and could help the farming pilot.' }, 9, {}],
  [{ type: 'funder', name: 'David Chen', email: 'dchen@example.org', organization: 'Harbor Family Foundation, Program officer', country: 'United States', pillars: ['basic-needs', 'education'], support: ['funding'], givingRange: '$10,000 – $50,000', message: 'Please send your latest annual report and governance documents.' }, 12, { status: 'In conversation', owner: 'Grace P.' }],
  [{ type: 'donor', name: 'Ana Fifita', email: 'ana.fifita@example.com', country: 'New Zealand', pillars: ['basic-needs'], support: ['funding'], givingRange: 'Under $500', message: 'Monthly gift toward clean water.' }, 20, { status: 'Partner/Donor', owner: 'John K.' }],
  [{ type: 'volunteer', name: 'Mark Ruiz', email: 'mark.ruiz@example.com', country: 'United States', pillars: ['jobs'], support: ['mentoring'], message: 'Retired accountant, happy to mentor new business managers remotely.' }, 7, {}],
].forEach(([data, ago, extra]) => Object.assign(addInquiry({ ...data, sample: true, sourcePage: '/get-involved' }, daysAgo(ago)), extra));

module.exports = {
  addInquiry, listInquiries, getInquiry, updateInquiry, overdueInquiries, businessDaysSince,
  listFieldEntries, getFieldEntry, reviewFieldEntry,
  listContent, getContent, saveContent,
  allInquiries: () => inquiries,
};
