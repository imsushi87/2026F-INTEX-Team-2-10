/**
 * routes/admin.js — staff portal screens (front end, PREVIEW MODE).
 *
 * Sign-in, MFA and roles are NOT enforced yet: APP-05/06/07 will add
 * session cookies, password hashing, MFA and a `requireRole()` middleware
 * that gets mounted right here, before every route below except /login.
 * Until then each admin page shows a "Preview" banner.
 */
const express = require('express');
const store = require('../services/store'); // field entries + content (still in memory)
const inquiries = require('../services/inquiries'); // CRM, stored in PostgreSQL
const options = require('../data/options');
const pillars = require('../data/pillars');

const router = express.Router();

// Express 4 doesn't catch errors from async handlers by itself; this passes
// them to the error page instead of leaving the request hanging.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

router.use(wrap(async (req, res, next) => {
  Object.assign(res.locals, {
    // Owner dropdowns list the active staff from the STAFFUSER table.
    options: { ...options, staff: await inquiries.staffOptions() },
    pillars,
    pillarName: (slug) => (pillars.find((p) => p.slug === slug) || {}).name || slug,
    typeLabel: (v) => (options.inquiryTypes.find((t) => t.value === v) || {}).label || v,
    fmtDate: (d) => new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }),
    businessDays: inquiries.businessDaysSince,
    staffUser: { name: 'Preview user', role: 'admin' }, // replaced by the signed-in user (APP-05)
    adminPath: req.path,
  });
  next();
}));

// 7. Staff login (layout only for now).
router.get('/login', (req, res) => res.render('admin/login', { title: 'Staff sign in', error: null }));
router.post('/login', (req, res) => {
  // TODO(APP-05): verify password hash + MFA code, then create the session.
  res.redirect(303, '/admin');
});

// 8. Dashboard: four key numbers, the overdue-response metric, recent inquiries.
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

// 9. Inquiries / CRM list. Filters are plain GET params, so they work without
//    JS and filtered views can be bookmarked or shared between staff.
router.get('/inquiries', wrap(async (req, res) => {
  const { staff } = res.locals.options;
  const filters = {
    q: String(req.query.q || '').slice(0, 100),
    status: options.statuses.includes(req.query.status) ? req.query.status : '',
    type: options.inquiryTypes.some((t) => t.value === req.query.type) ? req.query.type : '',
    owner: staff.includes(req.query.owner) ? req.query.owner : '',
  };
  res.render('admin/inquiries', { title: 'Inquiries', filters, rows: await inquiries.listInquiries(filters) });
}));

// CSV export (admins only once roles exist). Quotes every cell and neutralises
// leading = + - @ so the file can't run formulas when opened in Excel.
router.get('/inquiries.csv', wrap(async (req, res) => {
  const cols = ['id', 'createdAt', 'name', 'email', 'phone', 'organization', 'type', 'status', 'owner', 'country', 'pillars', 'support', 'givingRange', 'message'];
  const cell = (v) => {
    let s = Array.isArray(v) ? v.join('; ') : v instanceof Date ? v.toISOString() : String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = await inquiries.allInquiries();
  const csv = [cols.join(','), ...rows.map((i) => cols.map((c) => cell(i[c])).join(','))].join('\r\n');
  res.attachment('srca-inquiries.csv').type('text/csv').send(csv);
}));

// 10. Inquiry details + update.
router.get('/inquiries/:id', wrap(async (req, res, next) => {
  const inquiry = await inquiries.getInquiry(req.params.id);
  if (!inquiry) return next();
  const others = await inquiries.otherInquiries(inquiry);
  res.render('admin/inquiry', { title: `Inquiry from ${inquiry.name}`, inquiry, others, saved: req.query.saved === '1' });
}));
router.post('/inquiries/:id', wrap(async (req, res, next) => {
  const status = options.statuses.includes(req.body.status) ? req.body.status : null;
  const owner = res.locals.options.staff.includes(req.body.owner) ? req.body.owner : null;
  const inquiry = await inquiries.updateInquiry(req.params.id, { status, owner, note: String(req.body.note || '').slice(0, 2000) });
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
router.post('/field-entries/:id', (req, res, next) => {
  const entry = store.reviewFieldEntry(req.params.id, req.body.decision, String(req.body.reason || '').slice(0, 300));
  if (!entry) return next();
  res.redirect(303, `/admin/field-entries?tab=pending`);
});

router.post('/field-entries/:id/conflict', (req, res, next) => {
  const entry = store.resolveFieldConflict(req.params.id, req.body.keep === 'phone' ? 'phone' : 'server');
  if (!entry) return next();
  res.redirect(303, `/admin/field-entries?tab=${entry.status}&id=${entry.id}`);
});

// 12. Content management: tabs + edit panel, save draft or publish.
const CONTENT_TABS = ['Pages', 'Projects', 'Businesses', 'Stories'];
router.get('/content', (req, res) => {
  const tab = CONTENT_TABS.includes(req.query.tab) ? req.query.tab : 'Pages';
  const editing = store.getContent(req.query.edit);
  res.render('admin/content', { title: 'Content', tabs: CONTENT_TABS, tab, items: store.listContent(tab), editing, saved: req.query.saved });
});
router.post('/content/:id', (req, res, next) => {
  const item = store.saveContent(req.params.id, {
    title: String(req.body.title || '').slice(0, 160),
    summary: String(req.body.summary || '').slice(0, 2000),
    action: req.body.action,
  });
  if (!item) return next();
  res.redirect(303, `/admin/content?tab=${item.type}&edit=${item.id}&saved=${item.status === 'Published' ? 'published' : 'draft'}`);
});

module.exports = router;
