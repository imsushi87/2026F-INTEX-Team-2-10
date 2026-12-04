/**
 * routes/admin.js — staff portal screens.
 *
 * Every route here needs a signed-in staff member (requireAuth, APP-07); sign-in
 * itself lives in routes/auth.js. Roles (services/auth.js PERMISSIONS):
 *   Admin  — everything, plus CSV export, the Staff page (accounts, roles, approvals)
 *            and the Audit log page
 *   Editor — update inquiries, review field entries, edit and publish content
 *   Viewer — read-only
 * Pages hide buttons a role can't use, and each POST route checks again on the
 * server (requirePermission), so hiding a button is never the only protection.
 * Notes, status changes, reviews and exports are credited to the signed-in person.
 *
 * Everything is stored in PostgreSQL: inquiries (services/inquiries.js), field
 * entries (services/field-entries.js), site content and stories (services/content.js),
 * projects, businesses and dropdown lists (services/catalog.js).
 */
const express = require('express');
const fieldEntries = require('../services/field-entries');
const content = require('../services/content');
const catalog = require('../services/catalog');
const inquiries = require('../services/inquiries');
const notifications = require('../services/notifications');
const options = require('../data/options');
const pillars = require('../data/pillars');
const auth = require('../services/auth');
const staffService = require('../services/staff');
const { requireAuth, requirePermission } = require('../middleware/auth');
const aiTriage = require('../services/ai/triage');
const aiReplies = require('../services/ai/replies');
const aiClient = require('../services/ai/client');
const email = require('../services/email');
const applications = require('../services/applications');

const router = express.Router();

// Express 4 doesn't catch errors from async handlers by itself; this passes
// them to the error page instead of leaving the request hanging.
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
/** One-time message shown at the top of the next page (green success or red error). */
const flash = (req, type, text) => { req.session.flash = { type, text }; };

// Sign-in required for everything below (sets req.staff, res.locals.staffUser and res.locals.can).
router.use(requireAuth);

// Values every admin template needs (dropdown lists, formatters, flash message, the
// waiting-approvals badge), loaded once per request so each route stays short.
router.use(wrap(async (req, res, next) => {
  Object.assign(res.locals, {
    // Owner dropdowns list the active staff from the STAFFUSER table.
    options: { ...options, staff: await inquiries.staffOptions() },
    pillars,
    programs: await catalog.load(), // PROJECT, BUSINESS, LOCATION, METRICTYPE... (+ helpers)
    pillarName: (slug) => (pillars.find((p) => p.slug === slug) || {}).name || slug,
    typeLabel: (v) => v, // INQUIRYTYPE text is already staff-friendly
    supportLabel: (v) => v,
    fmtDate: (d) => (d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—'),
    businessDays: inquiries.businessDaysSince,
    adminPath: req.path,
    // One-time message from the last action (shown once, then cleared).
    flash: req.session.flash || null,
    // Admins see how many access requests are waiting (badge on the Staff tab).
    pendingStaff: auth.can(req.staff.role, 'manageStaff') ? await staffService.countPending() : 0,
  });
  delete req.session.flash;
  next();
}));

// AI-assisted features: triage, draft replies, donor updates, accuracy (routes/admin-ai.js).
router.use(require('./admin-ai'));

// Data: one set of screens to look after every table (routes/admin-data.js).
router.use('/data', requirePermission('manageData'), require('./admin-data'));

// 8. Dashboard: four key numbers, the no-response metric, recent inquiries.
router.get('/', wrap(async (req, res) => {
  const all = await inquiries.allInquiries();
  res.render('admin/dashboard', {
    title: 'Dashboard',
    stats: {
      total: all.length,
      fresh: all.filter((i) => i.status === 'New').length,
      partners: all.filter((i) => i.status === 'Partner/Donor').length,
      pendingEntries: (await fieldEntries.countByStatus()).pending,
    },
    overdue: inquiries.overdueFrom(all),
    recent: all.slice(0, 5),
    newApplications: await applications.countNew(),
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
    archived: req.query.archived === '1',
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
  // Turn one value into a safe CSV cell: arrays joined with "; ", dates as ISO text.
  const cell = (v) => {
    let s = Array.isArray(v) ? v.join('; ') : v instanceof Date ? v.toISOString() : String(v ?? '');
    if (/^[=+\-@]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const rows = await inquiries.allInquiries({ spam: true, archived: null });
  const csv = [cols.map((c) => c[0]).join(','), ...rows.map((i) => cols.map((c) => cell(c[1](i))).join(','))].join('\r\n');
  await auth.audit(req.staff.id, 'Export', 'INQUIRY', `${rows.length} rows`);
  res.attachment('srca-inquiries.csv').type('text/csv').send(csv);
}));

// 10. Inquiry details + update (status -> STATUSHISTORY, owner, NOTE, spam, first reply).
router.get('/inquiries/:id', wrap(async (req, res, next) => {
  const inquiry = await inquiries.getInquiry(req.params.id);
  if (!inquiry) return next();
  const [others, triage, reply] = await Promise.all([
    inquiries.otherInquiries(inquiry), aiTriage.getTriage(inquiry.id), aiReplies.getDraft(inquiry.id),
  ]);
  res.render('admin/inquiry', {
    title: `Inquiry from ${inquiry.name}`, inquiry, others, saved: req.query.saved === '1',
    triage, draft: reply.draft, replySentDate: reply.sentDate,
    aiStatus: aiClient.status(), emailOn: email.enabled(),
  });
}));
// Save the details form. Only values from the known lists are accepted (anything else
// becomes null, meaning "leave unchanged"), then redirect (303) so a refresh can't resubmit.
router.post('/inquiries/:id', requirePermission('editCrm'), wrap(async (req, res, next) => {
  const inquiry = await inquiries.updateInquiry(req.params.id, {
    status: options.statuses.includes(req.body.status) ? req.body.status : null,
    owner: res.locals.options.staff.includes(req.body.owner) ? req.body.owner : null,
    note: String(req.body.note || '').slice(0, 2000),
    spamFlag: req.body.spamFlag === 'yes',
    replied: req.body.replied === 'yes',
  }, req.staff.id);
  if (!inquiry) return next();
  // Email the new owner (in the background), unless they assigned it to themselves.
  if (inquiry.assignedTo && inquiry.assignedTo !== req.staff.id) notifications.inquiryAssigned(inquiry.id, inquiry.assignedTo, req.staff.id);
  res.redirect(303, `/admin/inquiries/${inquiry.id}?saved=1`);
}));

router.post('/inquiries/:id/archive', requirePermission('editCrm'), wrap(async (req, res, next) => {
  const { action } = req.body;
  if (action !== 'archive' && action !== 'restore') return res.sendStatus(400);
  const archived = action === 'archive';
  const inquiry = await inquiries.setInquiryArchived(req.params.id, archived, req.staff.id);
  if (!inquiry) return next();
  req.session.flash = { type: 'success', text: archived ? 'Inquiry archived.' : 'Inquiry restored.' };
  res.redirect(303, `/admin/inquiries/${inquiry.id}`);
}));

// 11. Field entry review: tabbed list + detail panel for the selected entry.
router.get('/field-entries', wrap(async (req, res) => {
  const tab = options.reviewStatuses.includes(req.query.tab) ? req.query.tab : 'pending';
  const rows = await fieldEntries.listFieldEntries(tab);
  const picked = req.query.id ? await fieldEntries.getFieldEntry(req.query.id) : null;
  const selected = picked || rows[0] || null;
  res.render('admin/field-entries', { title: 'Field entry review', tab, rows, selected, counts: await fieldEntries.countByStatus() });
}));
// Approve or reject one entry. reviewFieldEntry returns false if someone else already
// reviewed it, so two Editors can't overwrite each other's decision.
router.post('/field-entries/:id', requirePermission('reviewEntries'), wrap(async (req, res) => {
  const decision = req.body.decision;
  const done = await fieldEntries.reviewFieldEntry(req.params.id, decision, String(req.body.reason || '').trim().slice(0, 300), req.staff.id);
  flash(req, done ? 'success' : 'error', done
    ? `Entry ${decision === 'approved' ? 'approved: it now counts toward public results' : 'rejected'}.`
    : 'That entry was already reviewed by someone else.');
  res.redirect(303, '/admin/field-entries?tab=pending');
}));
// The phone and the office both changed this entry: staff choose which version to keep.
router.post('/field-entries/:id/conflict', requirePermission('reviewEntries'), wrap(async (req, res, next) => {
  const entry = await fieldEntries.resolveFieldConflict(req.params.id, req.body.keep === 'phone' ? 'phone' : 'server', req.staff.id);
  if (!entry) return next();
  flash(req, 'success', 'Saved. The entry now has one version.');
  res.redirect(303, `/admin/field-entries?tab=${entry.reviewStatus}&id=${entry.id}`);
}));
// Someone pictured changed their mind: the photo comes off the public site (row kept).
router.post('/consent/photo/:id/withdraw', requirePermission('editContent'), wrap(async (req, res, next) => {
  const r = await fieldEntries.withdrawPhotoConsent(req.params.id, req.staff.id);
  if (!r) return next();
  flash(req, 'success', 'Consent withdrawn. The photo no longer appears on the public site.');
  res.redirect(303, String(req.body.back || '').startsWith('/admin/') ? req.body.back : `/admin/field-entries?id=${r.entryId}`);
}));

// 12. Site management: PAGECONTENT (versioned page sections), STORY (+ consent and
//     photos), PROJECT and BUSINESS. Viewers can look; Editors and Admins change things.
const CONTENT_TABS = ['Pages', 'Stories', 'Projects', 'Businesses'];
const contentUrl = (tab, edit) => `/admin/content?tab=${encodeURIComponent(tab)}${edit ? `&edit=${encodeURIComponent(edit)}` : ''}`;
const editContent = requirePermission('editContent');

/** Runs a content change; a ContentError ("add consent first") becomes a red message. */
const contentAction = (tab, fn) => wrap(async (req, res) => {
  try {
    const r = await fn(req, res);
    flash(req, 'success', r.message);
    return res.redirect(303, r.to);
  } catch (err) {
    if (!(err instanceof content.ContentError)) throw err;
    flash(req, 'error', err.message);
    req.session.contentForm = { ...req.body, at: req.path }; // keep what they typed
    return res.redirect(303, contentUrl(tab, req.params.key || req.params.id));
  }
});

// One page with four tabs. ?tab picks the list, ?edit picks the item open in the side panel
// ("new" opens an empty form).
router.get('/content', wrap(async (req, res) => {
  const tab = CONTENT_TABS.includes(req.query.tab) ? req.query.tab : 'Pages';
  const edit = String(req.query.edit || '');
  const { programs } = res.locals;
  let items = [];
  let editing = null;
  let photoChoices = [];
  if (tab === 'Pages') { items = await content.pageSections(); editing = items.find((s) => s.key === edit) || null; }
  if (tab === 'Stories') {
    items = await content.listStories();
    editing = edit === 'new' ? { id: 'new' } : edit ? await content.getStory(edit) : null;
    if (editing && editing.id !== 'new') photoChoices = await content.photoChoices();
  }
  if (tab === 'Projects') { items = programs.projects; editing = edit === 'new' ? { id: 'new' } : programs.getProject(edit); }
  if (tab === 'Businesses') { items = programs.businesses; editing = edit === 'new' ? { id: 'new' } : programs.getBusiness(edit); }
  const form = req.session.contentForm || null; // what they typed, if the last save failed
  delete req.session.contentForm;
  res.render('admin/content', { title: 'Site management', tabs: CONTENT_TABS, tab, items, editing, edit, form, photoChoices, today: new Date().toISOString().slice(0, 10) });
}));

// Page text actions: save a draft, publish now, publish an older draft, or copy an old
// version into a new draft ("restore"). Every save is a new Version; nothing is overwritten.
router.post('/content/Pages/:key', editContent, contentAction('Pages', async (req) => {
  const { key } = req.params;
  if (req.body.action === 'publish-version') {
    await content.publishVersion(key, req.body.version, req.staff.id);
    return { message: `Version ${req.body.version} is now live.`, to: contentUrl('Pages', key) };
  }
  const text = req.body.action === 'restore'
    ? ((await content.getPageSection(key)) || { versions: [] }).versions.find((v) => v.version === Number(req.body.version))?.content
    : req.body.content;
  const publish = req.body.action === 'publish';
  const row = await content.savePageSection(key, text, publish ? 'publish' : 'draft', req.staff.id);
  return {
    message: publish ? `Published version ${row.version}. The change is live.`
      : req.body.action === 'restore' ? `Copied version ${req.body.version} into a new draft (version ${row.version}). Publish it when ready.`
        : `Draft saved as version ${row.version}. It isn’t public until someone publishes it.`,
    to: contentUrl('Pages', key),
  };
}));

// Stories: create, edit/publish, record consent, withdraw consent, add/remove photos.
router.post('/content/Stories/new', editContent, contentAction('Stories', async (req) => {
  const id = await content.createStory(req.body, req.staff.id);
  return { message: 'Story saved as a draft. Next: record the consent of everyone in it, then publish.', to: contentUrl('Stories', id) };
}));
router.post('/content/Stories/:id', editContent, contentAction('Stories', async (req) => {
  const r = await content.saveStory(req.params.id, req.body, req.staff.id);
  return { message: r.published ? 'Published. The story is on the Our Work page.' : 'Story saved.', to: contentUrl('Stories', r.id) };
}));
router.post('/content/Stories/:id/consent', editContent, contentAction('Stories', async (req) => {
  await content.addStoryConsent(req.params.id, { ...req.body, isMinor: req.body.isMinor === 'on' }, req.staff.id);
  return { message: 'Consent recorded.', to: contentUrl('Stories', req.params.id) };
}));
router.post('/content/Stories/:id/consent/:consentId/withdraw', editContent, contentAction('Stories', async (req) => {
  const storyId = await content.withdrawStoryConsent(req.params.consentId, req.staff.id);
  return { message: 'Consent withdrawn. The story is off the public site and can’t be published again.', to: contentUrl('Stories', storyId) };
}));
router.post('/content/Stories/:id/photos', editContent, contentAction('Stories', async (req) => {
  if (req.body.remove) {
    await content.removeStoryPhoto(req.params.id, req.body.remove, req.staff.id);
    return { message: 'Photo removed from the story.', to: contentUrl('Stories', req.params.id) };
  }
  await content.addStoryPhoto(req.params.id, req.body.photoId, req.staff.id);
  return { message: 'Photo added. It shows publicly only while everyone pictured has given consent.', to: contentUrl('Stories', req.params.id) };
}));

// Projects and businesses share one save route (same form, different table).
for (const [tab, kind] of [['Projects', 'project'], ['Businesses', 'business']]) {
  router.post(`/content/${tab}/:id`, editContent, contentAction(tab, async (req, res) => {
    const id = req.params.id === 'new' ? null : req.params.id;
    // "End now" sets EndDate to today (hidden from the public site and field app); "Restore" clears it.
    const action = id ? req.body.action : null;
    const form = action === 'end' ? { ...req.body, endDate: res.locals.programs.today() }
      : action === 'restore' ? { ...req.body, endDate: '' } : req.body;
    const saved = await content.saveProgram(kind, id, form, res.locals.programs, req.staff.id);
    const message = action === 'end' ? `Ended. This ${kind} no longer shows on the public site or in the field app.`
      : action === 'restore' ? 'Restored. It shows on the public site again.'
        : id ? 'Saved. The public site shows the change now.' : `New ${kind} added.`;
    return { message, to: contentUrl(tab, saved) };
  }));
}

// 13. Staff (Admin only): approve access requests, add people, change roles, reset
//     passwords and sign-in codes, remove and restore accounts. So SR&C never needs a
//     developer (or SQL) to manage who can sign in. Rules live in services/staff.js.
const manage = requirePermission('manageStaff');
const fullName = (s) => `${s.first} ${s.last}`;
const checked = (v) => v === 'on' || v === 'true' || v === '1';

/** Runs a staff action; a StaffError (e.g. "keep one Admin") becomes a red message. */
const staffAction = (fn, back) => wrap(async (req, res) => {
  try {
    const text = await fn(req);
    flash(req, 'success', text);
  } catch (err) {
    if (!(err instanceof staffService.StaffError)) throw err;
    flash(req, 'error', err.message);
  }
  res.redirect(303, back(req));
});
// Where each staff action returns to: the Staff list, or that person's Manage page.
const toList = () => '/admin/staff';
const toPerson = (req) => `/admin/staff/${Number(req.params.id) || 0}`;

// The Staff page: active staff, waiting requests and removed accounts, plus the Add form.
const renderStaffList = async (res, locals = {}) => res.render('admin/staff', {
  title: 'Staff', staff: await staffService.listStaff(), roles: auth.ROLES, form: {}, error: null, passwordMin: staffService.PASSWORD_MIN, ...locals,
});

router.get('/staff', manage, wrap(async (req, res) => renderStaffList(res)));

// Add a staff member directly (active at once, with a temporary password given in person).
// On a validation error the page is shown again with what they typed.
router.post('/staff', manage, wrap(async (req, res) => {
  const b = req.body;
  const form = { first: b.first, last: b.last, email: b.email, role: b.role, canSubmitField: checked(b.canSubmitField) };
  try {
    const id = await staffService.create({ ...form, password: b.password }, req.staff.id);
    flash(req, 'success', `${form.first} ${form.last} can now sign in. Give them their temporary password in person; they’ll set up sign-in codes the first time.`);
    return res.redirect(303, `/admin/staff/${id}`);
  } catch (err) {
    if (!(err instanceof staffService.StaffError)) throw err;
    return renderStaffList(res.status(400), { form, error: err.message });
  }
}));

// Approve a "Request access" sign-up and choose the role it gets.
router.post('/staff/:id/approve', manage, staffAction(async (req) => {
  const role = req.body.role;
  const p = await staffService.approve(req.params.id, { role, canSubmitField: checked(req.body.canSubmitField) }, req.staff.id);
  return `Approved ${fullName(p)} as ${role}. They can sign in now and will set up sign-in codes the first time.`;
}, toList));

// Decline a request: the waiting account is deleted (and audited).
router.post('/staff/:id/decline', manage, staffAction(async (req) => {
  const p = await staffService.decline(req.params.id, req.staff.id);
  return `Declined the request from ${fullName(p)}.`;
}, toList));

// Bring back a removed account with a new role and temporary password.
router.post('/staff/:id/restore', manage, staffAction(async (req) => {
  const p = await staffService.restore(req.params.id, { role: req.body.role, password: req.body.password }, req.staff.id);
  return `Restored ${fullName(p)} as ${req.body.role}. Give them the temporary password in person.`;
}, toList));

// Manage one active person (removed or waiting accounts have no edit page: 404).
router.get('/staff/:id', manage, wrap(async (req, res, next) => {
  const person = await staffService.getStaff(req.params.id);
  if (!person || person.state !== 'Active') return next();
  res.render('admin/staff-edit', { title: fullName(person), person, form: person, roles: auth.ROLES, error: null, passwordMin: staffService.PASSWORD_MIN });
}));

// Save name, email, role, field app access and public contact listing. services/staff.js
// refuses to change your own role or leave the site without an active Admin.
router.post('/staff/:id', manage, wrap(async (req, res, next) => {
  const person = await staffService.getStaff(req.params.id);
  if (!person || person.state !== 'Active') return next();
  const b = req.body;
  const form = {
    first: b.first, last: b.last, email: b.email, role: b.role, canSubmitField: checked(b.canSubmitField),
    publicContact: checked(b.publicContact), publicTitle: b.publicTitle,
  };
  try {
    const r = await staffService.update(person.id, form, req.staff.id);
    flash(req, 'success', r.newRole !== r.role ? `Saved. ${form.first} is now ${/^[AE]/.test(r.newRole) ? 'an' : 'a'} ${r.newRole}; this applies on their next click.` : 'Saved.');
    return res.redirect(303, toPerson(req));
  } catch (err) {
    if (!(err instanceof staffService.StaffError)) throw err;
    return res.status(400).render('admin/staff-edit', { title: fullName(person), person, form, roles: auth.ROLES, error: err.message, passwordMin: staffService.PASSWORD_MIN });
  }
}));

// Forgotten password: the Admin sets a temporary one.
router.post('/staff/:id/password', manage, staffAction(async (req) => {
  const p = await staffService.setPassword(req.params.id, req.body.password, req.staff.id);
  return `New temporary password set for ${fullName(p)}. Give it to them in person (not by email).`;
}, toPerson));

// Lost phone: clear the authenticator secret so they scan a new QR code next sign-in.
router.post('/staff/:id/reset-mfa', manage, staffAction(async (req) => {
  if (!(await auth.resetMfa(req.params.id, req.staff.id))) throw new staffService.StaffError('That account isn’t active.');
  return 'Sign-in codes reset. They’ll scan a new QR code the next time they sign in.';
}, toPerson));

// Remove access. Needs the confirm checkbox. People with history are switched off (kept so
// records still show who did what); people with none are deleted. Signed out immediately.
router.post('/staff/:id/remove', manage, wrap(async (req, res) => {
  if (!checked(req.body.confirm)) {
    flash(req, 'error', 'Tick the box to confirm you want to remove this person.');
    return res.redirect(303, toPerson(req));
  }
  try {
    const r = await staffService.remove(req.params.id, req.staff.id);
    const kept = r.outcome === 'deactivated' ? ' Their past work stays credited to them, and you can restore them below.' : '';
    const moved = r.unassigned ? ` ${r.unassigned} open inquir${r.unassigned === 1 ? 'y is' : 'ies are'} now Unassigned.` : '';
    flash(req, 'success', `Removed ${fullName(r)}. They can’t sign in any more.${moved}${kept}`);
    return res.redirect(303, toList());
  } catch (err) {
    if (!(err instanceof staffService.StaffError)) throw err;
    flash(req, 'error', err.message);
    return res.redirect(303, toPerson(req));
  }
}));

// 14. Audit log (Admin only): who changed, published, approved, exported or signed in,
//     and when. Read-only; rows are written by the services in the same transaction as
//     the change. Filters are plain GET params, validated against known values.
router.get('/audit', requirePermission('viewAudit'), wrap(async (req, res) => {
  const opts = await auth.auditFilterOptions();
  const staffId = Number(req.query.staff) || 0;
  const filters = {
    action: auth.AUDIT_ACTIONS.includes(req.query.action) ? req.query.action : '',
    staffId: opts.staff.some((s) => s.id === staffId) ? staffId : 0,
    table: opts.tables.includes(req.query.table) ? req.query.table : '',
    page: Math.min(Math.max(Number.parseInt(req.query.page, 10) || 1, 1), 1000),
  };
  const { rows, hasMore } = await auth.listAudit(filters);
  res.render('admin/audit', { title: 'Audit log', filters, rows, hasMore, actions: auth.AUDIT_ACTIONS, opts });
}));

// My account (every role): change your own password.
router.get('/account', (req, res) => res.render('admin/account', { title: 'My account', error: null, passwordMin: staffService.PASSWORD_MIN }));
router.post('/account/password', wrap(async (req, res) => {
  const b = req.body;
  try {
    if (String(b.password || '') !== String(b.confirm || '')) throw new staffService.StaffError('The two new passwords don’t match.');
    await staffService.changeOwnPassword(req.staff.id, b.current, b.password);
  } catch (err) {
    if (!(err instanceof staffService.StaffError)) throw err;
    return res.status(400).render('admin/account', { title: 'My account', error: err.message, passwordMin: staffService.PASSWORD_MIN });
  }
  flash(req, 'success', 'Your password has been changed.');
  res.redirect(303, '/admin/account');
}));

module.exports = router;
