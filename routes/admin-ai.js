/**
 * routes/admin-ai.js — staff screens for the AI-assisted features. Mounted inside
 * routes/admin.js, so everything here already needs a signed-in staff member and has
 * the admin locals (options, flash, can()...).
 *
 *   POST /admin/inquiries/:id/ai/triage   (re)run triage            Editor/Admin (editCrm)
 *   POST /admin/inquiries/:id/ai/review   accept or override triage Editor/Admin
 *   POST /admin/inquiries/:id/ai/draft    (re)draft a reply         Editor/Admin
 *   POST /admin/inquiries/:id/ai/reply    save or SEND the reply    Editor/Admin
 *   GET  /admin/donor-updates[/:id]       list, edit, approve       view: everyone; change: Editor/Admin (editContent)
 *   GET  /admin/ai                        AI status, accuracy from staff reviews, test set
 *   POST /admin/ai/eval                   run the 36-inquiry accuracy test (Admin: paid calls)
 *
 * Human approval: the AI only ever writes suggestions and drafts. Sending a reply and
 * approving a donor update are separate buttons pressed by a person (and audited).
 */
const express = require('express');
const ai = require('../services/ai/client');
const triage = require('../services/ai/triage');
const replies = require('../services/ai/replies');
const donorUpdates = require('../services/ai/donor-updates');
const evalSet = require('../services/ai/eval');
const notifications = require('../services/notifications');
const email = require('../services/email');
const { requirePermission } = require('../middleware/auth');

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const flash = (req, type, text) => { req.session.flash = { type, text }; };
const editCrm = requirePermission('editCrm');
const editContent = requirePermission('editContent');
const toInquiry = (id) => `/admin/inquiries/${Number(id) || 0}#ai`;

// ---- Inquiry triage ----------------------------------------------------------------
router.post('/inquiries/:id/ai/triage', editCrm, wrap(async (req, res) => {
  const s = await triage.triageInquiry(req.params.id);
  if (!s) flash(req, 'error', 'AI triage isn’t available yet. An admin needs to run database/004_ai_features.sql.');
  else flash(req, s.source === 'AI' ? 'success' : 'error', s.source === 'AI'
    ? 'New AI suggestion ready. Check it, then accept or change it.'
    : `The AI service didn’t answer, so these suggestions come from simple rules (${s.fallbackReason}).`);
  res.redirect(303, toInquiry(req.params.id));
}));

router.post('/inquiries/:id/ai/review', editCrm, wrap(async (req, res, next) => {
  const b = req.body;
  const r = await triage.reviewTriage(req.params.id, {
    type: b.type, pillar: b.pillar, value: b.value, spam: b.spam === 'yes',
    owner: res.locals.options.staff.includes(b.owner) ? b.owner : null,
  }, req.staff.id);
  if (!r) return next();
  if (r.assignedTo && r.assignedTo !== req.staff.id) notifications.inquiryAssigned(r.id, r.assignedTo, req.staff.id);
  flash(req, 'success', r.overridden
    ? `Saved. You changed: ${r.changed.join(', ').toLowerCase()}. Logged to measure AI accuracy.`
    : 'Saved. You kept every AI suggestion.');
  res.redirect(303, toInquiry(r.id));
}));

// ---- Draft replies -------------------------------------------------------------------
router.post('/inquiries/:id/ai/draft', editCrm, wrap(async (req, res, next) => {
  const d = await replies.draftReply(req.params.id, req.staff.name);
  if (!d) return next();
  flash(req, d.source === 'AI' ? 'success' : 'error', d.source === 'AI'
    ? 'Draft reply ready. Read and edit it before sending. Nothing is sent until you press Send.'
    : `The AI service didn’t answer, so this is a template reply (${d.reason}). Edit it before sending.`);
  res.redirect(303, toInquiry(req.params.id));
}));

router.post('/inquiries/:id/ai/reply', editCrm, wrap(async (req, res) => {
  const draft = { subject: String(req.body.subject || '').slice(0, 120), body: String(req.body.body || '').slice(0, 8000) };
  if (req.body.action === 'send') {
    if (req.body.confirm !== 'yes') {
      await replies.saveDraft(req.params.id, draft, req.staff.id);
      flash(req, 'error', 'Tick “I’ve read and edited this reply” before sending. Your edits are saved.');
    } else {
      const r = await replies.sendReply(req.params.id, draft, req.staff.id);
      if (!r.sent) await replies.saveDraft(req.params.id, draft, req.staff.id);
      flash(req, r.sent ? 'success' : 'error', r.sent ? 'Reply sent and logged. The first reply date is set.' : `Not sent: ${r.reason}`);
    }
  } else {
    await replies.saveDraft(req.params.id, draft, req.staff.id);
    flash(req, 'success', 'Draft saved (not sent).');
  }
  res.redirect(303, toInquiry(req.params.id));
}));

// ---- Donor updates -------------------------------------------------------------------
const updateAction = (fn) => wrap(async (req, res) => {
  try {
    const r = await fn(req);
    if (!r) return res.redirect(303, '/admin/donor-updates');
    flash(req, r.type || 'success', r.text);
    return res.redirect(303, r.to);
  } catch (err) {
    if (!(err instanceof donorUpdates.DonorUpdateError)) throw err;
    flash(req, 'error', err.message);
    return res.redirect(303, req.params.id ? `/admin/donor-updates/${Number(req.params.id) || 0}` : '/admin/donor-updates');
  }
});

router.get('/donor-updates', wrap(async (req, res) => {
  const today = new Date();
  const first = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth() - 1, 1));
  const last = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), 0));
  res.render('admin/donor-updates', {
    title: 'Donor updates', updates: await donorUpdates.list(), selected: null, aiStatus: ai.status(),
    defaults: { start: first.toISOString().slice(0, 10), end: last.toISOString().slice(0, 10) },
  });
}));

router.get('/donor-updates/:id', wrap(async (req, res, next) => {
  const selected = await donorUpdates.get(req.params.id);
  if (!selected) return next();
  res.render('admin/donor-updates', {
    title: 'Donor updates', updates: await donorUpdates.list(), selected, aiStatus: ai.status(),
    exportText: donorUpdates.exportText(selected.text), defaults: null,
    donorHtml: donorUpdates.toHtml(selected.text, selected.entries.map((e) => e.id)),
  });
}));

router.post('/donor-updates', editContent, updateAction(async (req) => {
  const r = await donorUpdates.generate(String(req.body.start || ''), String(req.body.end || ''), req.staff.id);
  return {
    type: r.source === 'AI' ? 'success' : 'error',
    text: r.source === 'AI'
      ? 'Draft written by AI. Every figure links to its field entry. Read it, edit it and approve it before anyone outside SR&C sees it.'
      : `The AI service didn’t answer, so this draft uses a plain template (${r.reason}). Every figure still links to its field entry.`,
    to: `/admin/donor-updates/${r.id}`,
  };
}));

router.post('/donor-updates/:id', editContent, updateAction(async (req) => {
  const action = req.body.action;
  if (action === 'save') {
    const id = await donorUpdates.save(req.params.id, req.body.text, req.staff.id);
    return id && { text: 'Saved.', to: `/admin/donor-updates/${id}` };
  }
  if (action === 'approve') {
    const id = await donorUpdates.approve(req.params.id, req.staff.id);
    return id && { text: 'Approved. You can now copy the text into the newsletter.', to: `/admin/donor-updates/${id}` };
  }
  if (action === 'sent' || action === 'reopen') {
    const id = await donorUpdates.setStatus(req.params.id, action, req.staff.id);
    return id && { text: action === 'sent' ? 'Marked as sent.' : 'Back to draft. Approve it again when you’re done.', to: `/admin/donor-updates/${id}` };
  }
  return null;
}));

// ---- AI overview and accuracy ------------------------------------------------------
router.get('/ai', wrap(async (req, res) => {
  res.render('admin/ai', {
    title: 'AI assistance',
    aiStatus: ai.status(),
    emailOn: email.enabled(),
    dbReady: await triage.dbReady(),
    reviews: await triage.accuracyFromReviews(),
    evalRun: evalSet.last(),
    evalRunning: evalSet.isRunning(),
    evalCount: evalSet.cases.length,
    fields: evalSet.FIELDS,
  });
}));

router.post('/ai/eval', requirePermission('runAiEval'), (req, res) => {
  const started = evalSet.start();
  flash(req, 'success', started ? `Accuracy test started on ${evalSet.cases.length} inquiries. Refresh this page in a minute.` : 'A test is already running.');
  res.redirect(303, '/admin/ai');
});

module.exports = router;
