/**
 * routes/auth.js — staff sign-in with MFA (APP-05) and sign-out (APP-06).
 * Mounted at /admin, before the protected admin router.
 *
 *   GET  /admin/login          step 1: email + password
 *   POST /admin/login          check password -> step 2
 *   GET  /admin/login/verify   step 2: 6-digit code from the authenticator app
 *   POST /admin/login/verify   check code -> signed in
 *   GET  /admin/login/setup    first sign-in (or after an admin reset): scan QR, confirm a code
 *   POST /admin/login/setup    save MFA secret -> signed in
 *   POST /admin/logout         end the session
 *   GET/POST /admin/request-access   new staff ask for an account (an Admin approves it)
 *
 * Between steps the session only holds `pending` (who passed the password, for 10
 * minutes). Staff pages need `staff`, which is set only after the code is checked.
 * The session ID is regenerated after the password and again after the code, so a
 * cookie planted before sign-in can never become a signed-in one (session fixation).
 * Error messages are deliberately generic and never reveal which part was wrong.
 */
const express = require('express');
const QRCode = require('qrcode');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const auth = require('../services/auth');
const staffService = require('../services/staff');
const totp = require('../services/totp');
const { safeNext } = require('../middleware/auth');

const router = express.Router();
// Pass errors from async handlers to Express's error page (Express 4 doesn't do this itself).
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

const BAD_LOGIN = 'Email or password is incorrect.';
const BAD_CODE = 'That code didn’t work. Use the newest 6-digit code in your authenticator app, and check your phone’s time is set automatically.';
const PENDING_MINUTES = 10;
const MAX_CODE_TRIES = 5;

// The sign-in page has three steps (password, verify, setup) in one template; `step` picks which.
const render = (res, locals) => res.render('admin/login', {
  title: 'Staff sign in', step: 'password', error: null, notice: null, email: '', next: '', ...locals,
});

// Slow down password guessing: 10 failed tries per 15 minutes per IP + email.
// Only failures count (successful sign-ins redirect with 303).
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => `${ipKeyGenerator(req.ip)}|${auth.normaliseEmail(req.body && req.body.email)}`,
  handler: (req, res) => {
    const error = 'Too many sign-in attempts. Please wait 15 minutes and try again.';
    if (req.originalUrl.startsWith('/api/')) return res.status(429).json({ error });
    return render(res.status(429), { error, email: auth.normaliseEmail(req.body.email) });
  },
});
// Codes are only 6 digits, so limit guesses per IP as well as per pending sign-in (MAX_CODE_TRIES).
const codeLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 15,
  skipSuccessfulRequests: true,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  handler: (req, res) => render(res.status(429), { error: 'Too many attempts. Please wait 15 minutes and sign in again.' }),
});

// Promise versions of express-session's callback methods, so routes can use await.
const regenerate = (req) => new Promise((resolve, reject) => req.session.regenerate((e) => (e ? reject(e) : resolve())));
const save = (req) => new Promise((resolve, reject) => req.session.save((e) => (e ? reject(e) : resolve())));

/** The person who passed the password step, if still within 10 minutes and still active. */
async function pendingUser(req) {
  const p = req.session.pending;
  if (!p || Date.now() - p.at > PENDING_MINUTES * 60 * 1000) {
    delete req.session.pending;
    return null;
  }
  const user = await auth.findStaffById(p.staffId);
  return user && user.active ? user : null;
}

/** Both steps passed: new session ID, store the staff member, log it, go to the page they wanted. */
async function completeSignIn(req, res, user) {
  const next = safeNext(req.session.pending && req.session.pending.next);
  await regenerate(req);
  req.session.staff = auth.sessionUser(user);
  await auth.recordLogin(user.id);
  await save(req);
  res.redirect(303, next);
}

// ---- Step 1: email + password ------------------------------------------------
router.get('/login', (req, res) => {
  if (req.session.staff) return res.redirect(303, safeNext(req.query.next));
  render(res, {
    next: safeNext(req.query.next) === '/admin' ? '' : safeNext(req.query.next),
    notice: req.query.signedout === '1' ? 'You’re signed out.' : req.query.expired === '1' ? 'Your sign-in expired. Please start again.' : null,
  });
});

// Step 1: check the password. A correct password only starts a 10-minute `pending`
// sign-in; it never grants access by itself. Next stop: the code, or MFA setup if new.
router.post('/login', loginLimiter, wrap(async (req, res) => {
  const email = auth.normaliseEmail(req.body.email);
  const password = String(req.body.password || '');
  const next = safeNext(req.body.next);
  if (!email || !password) return render(res.status(400), { error: BAD_LOGIN, email, next: req.body.next || '' });

  const result = await auth.checkPassword(email, password);
  if (result.pending) return render(res.status(403), { error: auth.NOT_ACTIVE(result), email });
  const { user } = result;
  if (!user) return render(res.status(401), { error: BAD_LOGIN, email, next: req.body.next || '' });

  await regenerate(req);
  req.session.pending = { staffId: user.id, next, at: Date.now(), tries: 0 };
  await save(req);
  res.redirect(303, user.mfaenabled ? '/admin/login/verify' : '/admin/login/setup');
}));

// ---- Step 2: code from the authenticator app ---------------------------------
router.get('/login/verify', wrap(async (req, res) => {
  const user = await pendingUser(req);
  if (!user) return res.redirect(303, '/admin/login?expired=1');
  if (!user.mfaenabled) return res.redirect(303, '/admin/login/setup');
  render(res, { step: 'verify', email: user.email });
}));

// Step 2: check the 6-digit code. After 5 wrong codes the pending sign-in is thrown
// away and the person starts again from the password.
router.post('/login/verify', codeLimiter, wrap(async (req, res) => {
  const user = await pendingUser(req);
  if (!user) return res.redirect(303, '/admin/login?expired=1');
  if (!user.mfaenabled) return res.redirect(303, '/admin/login/setup');
  if (totp.verify(user.mfasecret, req.body.code)) return completeSignIn(req, res, user);

  req.session.pending.tries += 1;
  if (req.session.pending.tries >= MAX_CODE_TRIES) {
    delete req.session.pending;
    return render(res.status(401), { error: 'Too many wrong codes. Please sign in again.' });
  }
  render(res.status(401), { step: 'verify', email: user.email, error: BAD_CODE });
}));

// ---- First sign-in: set up the authenticator app -----------------------------
// Show the QR code (and the same secret as text, for typing in by hand) for the
// authenticator app. The secret is only saved once they prove it works with a code.
async function renderSetup(req, res, user, error) {
  const p = req.session.pending;
  if (!p.secret) p.secret = totp.generateSecret(); // kept in the session until confirmed, then saved
  const qr = await QRCode.toDataURL(totp.otpauthUrl(user.email, p.secret), { margin: 1, width: 220 });
  render(error ? res.status(401) : res, {
    step: 'setup', email: user.email, qr, secret: p.secret.replace(/(.{4})/g, '$1 ').trim(), error,
  });
}

router.get('/login/setup', wrap(async (req, res) => {
  const user = await pendingUser(req);
  if (!user) return res.redirect(303, '/admin/login?expired=1');
  if (user.mfaenabled) return res.redirect(303, '/admin/login/verify');
  await renderSetup(req, res, user, null);
}));

// Confirm the first code from the new authenticator, save the secret (MFAEnabled = TRUE)
// and sign them in.
router.post('/login/setup', codeLimiter, wrap(async (req, res) => {
  const user = await pendingUser(req);
  if (!user) return res.redirect(303, '/admin/login?expired=1');
  if (user.mfaenabled) return res.redirect(303, '/admin/login/verify');
  const { secret } = req.session.pending;
  if (secret && totp.verify(secret, req.body.code)) {
    await auth.enableMfa(user.id, secret);
    return completeSignIn(req, res, { ...user, mfaenabled: true });
  }
  await renderSetup(req, res, user, BAD_CODE);
}));

// ---- Request access ------------------------------------------------------------
// New staff ask for an account here. It's saved switched off until an Admin approves
// it on the Staff page (and picks the role). Same reply whether or not the email
// already has an account, so this form can't be used to find staff emails.
const requestLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  handler: (req, res) => renderRequest(res.status(429), { error: 'Too many requests from this network. Please try again in an hour.' }),
});
const renderRequest = (res, locals) => res.render('admin/request-access', {
  title: 'Request staff access', error: null, done: false, form: {}, passwordMin: staffService.PASSWORD_MIN, ...locals,
});

router.get('/request-access', (req, res) => {
  if (req.session.staff) return res.redirect(303, '/admin');
  renderRequest(res, {});
});

// Save a "Request access" sign-up. The account is created switched off (Active = FALSE)
// until an Admin approves it; see services/staff.js requestAccess.
router.post('/request-access', requestLimiter, wrap(async (req, res) => {
  const b = req.body || {};
  const form = { first: b.first, last: b.last, email: b.email };
  if (b.website) return renderRequest(res, { done: true }); // honeypot: people never see this field, bots fill it
  if (String(b.password || '') !== String(b.confirm || '')) {
    return renderRequest(res.status(400), { form, error: 'The two passwords don’t match.' });
  }
  try {
    await staffService.requestAccess({ ...form, password: b.password });
  } catch (err) {
    if (err instanceof staffService.StaffError) return renderRequest(res.status(400), { form, error: err.message });
    throw err;
  }
  renderRequest(res, { done: true });
}));

// ---- Sign out ----------------------------------------------------------------
// POST only, so a link or image on another site can't sign staff out.
router.post('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('srca.sid', { path: '/' });
    return res.redirect(303, '/admin/login?signedout=1');
  });
});
router.get('/logout', (req, res) => res.redirect(303, '/admin'));

// ---- Field app (JSON), mounted at /api/field -----------------------------------
// The field app signs in with email + password + code in one request (it's one small
// form on a phone). Same checks, messages and rate limits as the staff portal.
// MFA setup needs the QR screen, so first-timers are sent to /admin/login once.
// Field sessions last 14 days (field workers can be out of signal for days); an
// admin deactivating the account still ends it on the next sync (requireAuth).
const fieldApi = express.Router();
const FIELD_SESSION_MS = 14 * 24 * 60 * 60 * 1000;

fieldApi.post('/login', express.json({ limit: '2kb' }), loginLimiter, wrap(async (req, res) => {
  const b = req.body || {};
  const result = await auth.checkPassword(b.email, b.password);
  if (result.pending) return res.status(403).json({ error: auth.NOT_ACTIVE(result) });
  const { user } = result;
  if (!user) return res.status(401).json({ error: BAD_LOGIN });
  if (!user.cansubmitfieldentries) return res.status(403).json({ error: 'Your account can’t submit field entries. Ask an SR&C admin.' });
  if (!user.mfaenabled) {
    return res.status(403).json({ error: 'Set up your sign-in codes first: sign in once at /admin/login (on this phone or a computer), then come back here.', setup: true });
  }
  if (!totp.verify(user.mfasecret, b.code)) return res.status(401).json({ error: BAD_CODE });
  await regenerate(req);
  req.session.staff = auth.sessionUser(user);
  req.session.cookie.maxAge = FIELD_SESSION_MS;
  await auth.recordLogin(user.id);
  await save(req);
  res.json({ name: req.session.staff.name, email: user.email });
}));

// Field app sign-out: end the session and answer 204 (no content) for the JSON client.
fieldApi.post('/logout', (req, res, next) => {
  req.session.destroy((err) => {
    if (err) return next(err);
    res.clearCookie('srca.sid', { path: '/' });
    return res.status(204).end();
  });
});

module.exports = router;
module.exports.fieldApi = fieldApi;
