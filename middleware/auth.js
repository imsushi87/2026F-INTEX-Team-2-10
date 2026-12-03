/**
 * middleware/auth.js — protect staff routes and enforce roles (APP-07).
 *
 * requireAuth: every staff page and API call needs a fully signed-in session
 * (password + MFA). The account is re-read from STAFFUSER on each request, so
 * deactivating someone or changing their role takes effect immediately, not
 * when their 8-hour session ends.
 * requirePermission('exportCsv'): role check from services/auth.js PERMISSIONS.
 */
const auth = require('../services/auth');

// The field app's API expects JSON errors; browsers on staff pages get a redirect or page.
const wantsJson = (req) => req.originalUrl.startsWith('/api/') || req.accepts(['html', 'json']) === 'json';

/** Only allow redirects back into the staff portal (never to another site). */
function safeNext(next) {
  const s = String(next || '');
  return /^\/admin(?:[/?#]|$)/.test(s) && !s.includes('..') && !s.includes('\\') && !/^\/admin\/log(?:in|out)/.test(s) ? s : '/admin';
}

// Signed-in check for every staff page and API call. Re-reads the account from the
// database on each request, so a removed or switched-off person is locked out at once
// and role changes apply on their next click.
async function requireAuth(req, res, next) {
  try {
    const id = req.session && req.session.staff && req.session.staff.id;
    const user = id ? await auth.findStaffById(id) : null;
    if (!user || !user.active) {
      if (req.session && id) delete req.session.staff; // deactivated or deleted since signing in
      if (wantsJson(req)) return res.status(401).json({ error: 'Please sign in.' });
      return res.redirect(303, `/admin/login?next=${encodeURIComponent(req.originalUrl)}`);
    }
    req.staff = auth.sessionUser(user);
    req.session.staff = req.staff; // keep name/role fresh if an admin changed them
    res.locals.staffUser = req.staff;
    res.locals.can = (permission) => auth.can(req.staff.role, permission);
    return next();
  } catch (err) {
    return next(err);
  }
}

// Route guard for one action, e.g. requirePermission('manageStaff'). Pages also hide
// buttons a role can't use, but this server check is what actually protects the action.
function requirePermission(permission) {
  return (req, res, next) => {
    if (req.staff && auth.can(req.staff.role, permission)) return next();
    if (wantsJson(req)) return res.status(403).json({ error: 'Your role doesn’t allow this.' });
    return res.status(403).render('404', {
      title: 'Not allowed',
      message: `Your role (${req.staff ? req.staff.role : 'none'}) can’t do this. Ask an SR&C admin if you need access.`,
    });
  };
}

module.exports = { requireAuth, requirePermission, safeNext };
