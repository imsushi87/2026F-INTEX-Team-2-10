/**
 * routes/admin.js — staff portal screens.
 *
 * Every route here needs a signed-in staff member (requireAuth, APP-07); sign-in
 * itself lives in routes/auth.js. Roles (services/auth.js PERMISSIONS):
 *   Admin  — everything, plus CSV export and the Staff page (reset MFA)
 *   Editor — update inquiries, review field entries, edit and publish content
 *   Viewer — read-only
 * Pages hide buttons a role can't use, and each POST route checks again on the
 * server (requirePermission), so hiding a button is never the only protection.
 * Notes, status changes, reviews and exports are credited to the signed-in person.
 *
 * Inquiries (CRM) are stored in PostgreSQL (services/inquiries.js). Field
 * entries and site content are still in memory (services/store.js).
 */
const express = require('express');
const store = require('../services/store');
const inquiries = require('../services/inquiries');
const options = require('../data/options');
const pillars = require('../data/pillars');
const programs = require('../data/programs');
const auth = require('../services/auth');
const { requireAuth, requirePermission } = require('../middleware/auth');

const router = express.Router();

// Express 4 doesn't catch errors from async handlers by itself; this passes
// them to the error page instead of leaving the request hanging.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

// Sign-in required for everything below (sets req.staff, res.locals.staffUser and res.locals.can).
router.use(requireAuth);

router.use(wrap(async (req, res, next) => {
  Object.assign(res.locals, {
    // Owner dropdowns list the active staff from the STAFFUSER table.
    options: { ...options, staff: await inquiries.staffOptions() },
    pillars,
    programs,
    pillarName: (slug) => (pillars.find((p) => p.slug === slug) || {}).name || slug,
    typeLabel: (v) => v, // INQUIRYTYPE text is already staff-friendly
    supportLabel: (v) => v,
    fmtDate: (d) => (d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'),
    businessDays: inquiries.businessDaysSince,
    adminPath: req.path,
  });
  next();
}));

// 8. Dashboard: four key numbers, the no-response metric, recent inquiries.
router.get('/', wrap(async (req, res) => {
  const all = await inquiries.allInquiries();
  res.render('admin/dashboard', {
    title: 'Dashboard',
    stats: {
      total: all.length,
      fresh: all.filter((i) => i.status === 'New').length,
      partners: all.filter((i) => i.status === 'Partner/Donor').length,
      pendingEntries: store.listFieldEntries('pending').length,
    },
    overdue: inquiries.overdueFrom(all),
    recent: all.slice(0, 5),
  });
}));

// 9. Inquiries / CRM list. Filters (type, status, pillar, owner) are plain GET
//    params, so they work without JS and filtered views can be bookmarked.
router.get('/inquiries', wrap(async (req, res) => {
  const { staff } = res.locals.options;
  const filters = {
    q: String(req.query.q || '').slice(0, 100),
    status: options.statuses.includes(req.query.status) ? req.query.status : '',
    type: options.inquiryTypes.some((t) => t.value === req.query.type) ? req.query.type : '',
    pillar: pillars.some((p) => p.slug === req.query.pillar) ? req.query.pillar : '',
    owner: staff.includes(req.query.owner) ? req.query.owner : '',
    spam: req.query.spam === '1',
  };
  res.render('admin/inquiries', { title: 'Inquiries', filters, rows: await inquiries.listInquiries(filters) });
}));

// CSV export (Admin only; writes an AUDITLOG 'Export' row with who and how many). Quotes every
// cell and neutralises leading = + - @ so the file can't run formulas in Excel.
router.get('/inquiries.csv', requirePermission('exportCsv'), wrap(async (req, res) => {
  const cols = [
    ['InquiryID', (i) => i.id], ['SubmittedDateTime', (i) => i.submittedAt], ['ContactFirst', (i) => i.contact.contactFirst],
    ['ContactLast', (i) => i.contact.contactLast], ['Email', (i) => i.email], ['Phone', (i) => i.phone], ['InquiryType', (i) => i.type],
    ['InquiryStatus', (i) => i.status], ['Owner', (i) => i.owner], ['OrgName', (i) => i.orgName], ['OrgType', (i) => i.orgType],
    ['Role', (i) => i.role], ['Program', (i) => i.program], ['Country', (i) => i.country], ['State', (i) => i.state],
    ['Pillars', (i) => i.pillars.map((p) => (pillars.find((x) => x.slug === p) || {}).name)], ['SupportTypes', (i) => i.support],
    ['GivingRange', (i) => i.givingRange], ['NewsletterOptIn', (i) => i.newsletterOptIn], ['SpamFlag', (i) => i.spamFlag],
    ['FirstResponseDate', (i) => i.firstResponseDate], ['Message', (i) => i.message],
  ];
  const cell = (v) => {
    let s = Array.isArray(v) ? v.join('; ') : v instanceof Date ? v.toISOString() : String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = await inquiries.allInquiries({ spam: true });
  const csv = [cols.map((c) => c[0]).join(','), ...rows.map((i) => cols.map((c) => cell(c[1](i))).join(','))].join('\r\n');
  await auth.audit(req.staff.id, 'Export', 'INQUIRY', `${rows.length} rows`);
  res.attachment('srca-inquiries.csv').type('text/csv').send(csv);
}));

// 10. Inquiry details + update (status -> STATUSHISTORY, owner, NOTE, spam, first reply).
router.get('/inquiries/:id', wrap(async (req, res, next) => {
  const inquiry = await inquiries.getInquiry(req.params.id);
  if (!inquiry) return next();
  const others = await inquiries.otherInquiries(inquiry);
  res.render('admin/inquiry', { title: `Inquiry from ${inquiry.name}`, inquiry, others, saved: req.query.saved === '1' });
}));
router.post('/inquiries/:id', requirePermission('editCrm'), wrap(async (req, res, next) => {
  const inquiry = await inquiries.updateInquiry(req.params.id, {
    status: options.statuses.includes(req.body.status) ? req.body.status : null,
    owner: res.locals.options.staff.includes(req.body.owner) ? req.body.owner : null,
    note: String(req.body.note || '').slice(0, 2000),
    spamFlag: req.body.spamFlag === 'yes',
    replied: req.body.replied === 'yes',
  }, req.staff.id);
  if (!inquiry) return next();
  res.redirect(303, `/admin/inquiries/${inquiry.id}?saved=1`);
}));

// 11. Field entry review: tabbed list + detail panel for the selected entry.
router.get('/field-entries', (req, res) => {
  const tab = options.reviewStatuses.includes(req.query.tab) ? req.query.tab : 'pending';
  const rows = store.listFieldEntries(tab);
  const selected = store.getFieldEntry(req.query.id) || rows[0] || null;
  const counts = Object.fromEntries(options.reviewStatuses.map((s) => [s, store.listFieldEntries(s).length]));
  res.render('admin/field-entries', { title: 'Field entry review', tab, rows, selected, counts });
});
router.post('/field-entries/:id', requirePermission('reviewEntries'), (req, res, next) => {
  const entry = store.reviewFieldEntry(req.params.id, req.body.decision, String(req.body.reason || '').slice(0, 300), req.staff.name);
  if (!entry) return next();
  res.redirect(303, `/admin/field-entries?tab=pending`);
});
router.post('/field-entries/:id/conflict', requirePermission('reviewEntries'), (req, res, next) => {
  const entry = store.resolveFieldConflict(req.params.id, req.body.keep === 'phone' ? 'phone' : 'server', req.staff.name);
  if (!entry) return next();
  res.redirect(303, `/admin/field-entries?tab=${entry.reviewStatus}&id=${entry.id}`);
});

// 12. Site management: PAGECONTENT (versioned page sections), STORY, PROJECT, BUSINESS.
const CONTENT_TABS = ['Pages', 'Stories', 'Projects', 'Businesses'];
router.get('/content', (req, res) => {
  const tab = CONTENT_TABS.includes(req.query.tab) ? req.query.tab : 'Pages';
  const edit = String(req.query.edit || '');
  let items = [];
  let editing = null;
  if (tab === 'Pages') { items = store.pageSections(); editing = store.getPageSection(edit); }
  if (tab === 'Stories') { items = store.stories; editing = store.getStory(edit); }
  if (tab === 'Projects') { items = programs.projects; editing = programs.getProject(edit); }
  if (tab === 'Businesses') { items = programs.businesses; editing = programs.getBusiness(edit); }
  res.render('admin/content', { title: 'Site management', tabs: CONTENT_TABS, tab, items, editing, edit, saved: req.query.saved });
});
router.post('/content/:tab/:id', requirePermission('editContent'), (req, res, next) => {
  const { tab, id } = req.params;
  const b = req.body;
  const s = (v, n) => String(v || '').trim().slice(0, n);
  let ok = null;
  let saved = 'saved';
  if (tab === 'Pages') {
    ok = store.savePageSection(id, s(b.content, 5000), b.action, req.staff.name);
    saved = b.action === 'publish' ? 'published' : 'draft';
  } else if (tab === 'Stories') {
    const status = options.storyStatuses.includes(b.status) ? b.status : null;
    ok = store.saveStory(id, { title: s(b.title, 100), body: s(b.body, 8000), target: b.target, status }, req.staff.name);
  } else if (tab === 'Projects') {
    const st = options.projectStatuses.includes(b.statusOrStage) ? b.statusOrStage : null;
    ok = store.saveProgram('project', id, { name: s(b.name, 100), description: s(b.description, 2000), statusOrStage: st }, req.staff.name);
  } else if (tab === 'Businesses') {
    const st = options.businessStages.includes(b.statusOrStage) ? b.statusOrStage : null;
    ok = store.saveProgram('business', id, { name: s(b.name, 100), description: s(b.description, 2000), statusOrStage: st }, req.staff.name);
  }
  if (!ok) return next();
  res.redirect(303, `/admin/content?tab=${encodeURIComponent(tab)}&edit=${encodeURIComponent(id)}&saved=${saved}`);
});

// 13. Staff (Admin only): who has access, their role, MFA status, last sign-in.
//     "Reset MFA" is for a lost or replaced phone: the person sets up a new code at
//     their next sign-in, so SR&C never needs a developer for it.
router.get('/staff', requirePermission('manageStaff'), wrap(async (req, res) => {
  res.render('admin/staff', { title: 'Staff', staff: await auth.listStaff(), reset: req.query.reset || null });
}));
router.post('/staff/:id/reset-mfa', requirePermission('manageStaff'), wrap(async (req, res, next) => {
  const ok = await auth.resetMfa(req.params.id, req.staff.id);
  if (!ok) return next();
  res.redirect(303, `/admin/staff?reset=${encodeURIComponent(req.params.id)}`);
}));

module.exports = router;
