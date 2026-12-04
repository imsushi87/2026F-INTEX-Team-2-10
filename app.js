/**
 * app.js — entry point for the SRCA web app.
 *
 * Decisions:
 * - Express + EJS (server-rendered HTML). Pages arrive fully rendered, which
 *   keeps first loads small and readable on slow 3G in the Solomon Islands,
 *   and works with no client-side framework to download.
 * - Routes live in /routes, page content in /data, templates in /views,
 *   static assets in /public. Admin, auth and field-app routers will be
 *   mounted here the same way as the public router.
 */
// Load DB_* and other settings from .env on laptops. On AWS, Beanstalk
// environment properties are already set, and dotenv leaves them alone.
require('dotenv').config();
const crypto = require('crypto');
const path = require('path');
const express = require('express');
const compression = require('compression');
const helmet = require('helmet');

const staffSession = require('./services/session');
const publicRoutes = require('./routes/public');
const authRoutes = require('./routes/auth');
const adminRoutes = require('./routes/admin');
const fieldRoutes = require('./routes/field');

const app = express();
const PORT = process.env.PORT || 3000;

// On AWS, requests pass through the load balancer and nginx. Trusting those
// private-network hops lets Express see the visitor's real IP (for rate limits)
// and that the original request was HTTPS (so Secure session cookies are set).
app.set('trust proxy', 'loopback, linklocal, uniquelocal');

// --- View engine ----------------------------------------------------------
app.set('view engine', 'ejs');
app.set('views', path.join(__dirname, 'views'));

// Organisation facts and pillars are available to every template (incl. 404s).
app.locals.site = require('./data/site');
app.locals.pillars = require('./data/pillars');

// --- Health check ---------------------------------------------------------
// For Elastic Beanstalk / load balancer health checks and quick "is it up?"
// tests. Answers before any other middleware and never touches the database,
// so a slow or briefly unavailable DB doesn't make AWS replace the instance
// (use `npm run db:check` to test the database).
app.get('/health', (req, res) => {
  res.set('Cache-Control', 'no-store').json({ status: 'ok', uptime: Math.round(process.uptime()) });
});

// Database check for people (REL-03 runbook), NOT for the load balancer: if RDS is
// down, AWS replacing healthy web servers would not help. Runs `SELECT 1` with a
// 3-second limit and answers 200 or 503 with only "ok"/"unreachable" (never the
// error text, host or user name, which would help an attacker).
app.get('/health/db', async (req, res) => {
  const db = require('./services/db'); // loaded here so /health stays database-free
  const started = Date.now();
  let timer;
  try {
    await Promise.race([
      db.raw('SELECT 1'),
      new Promise((_, reject) => { timer = setTimeout(() => reject(new Error('timeout')), 3000); }),
    ]);
    res.set('Cache-Control', 'no-store').json({ database: 'ok', ms: Date.now() - started });
  } catch (err) {
    console.error('Health check: database unreachable:', err.message); // full reason goes to the Beanstalk logs
    res.set('Cache-Control', 'no-store').status(503).json({ database: 'unreachable', ms: Date.now() - started });
  } finally {
    clearTimeout(timer);
  }
});

// --- Security headers (helmet) -------------------------------------------
// A fresh random nonce per response lets the one inline script we need (the
// light/dark theme flash-preventer in partials/brand-head.ejs) run, while any
// injected inline script is blocked. Templates use it as <%= cspNonce %>.
app.use((req, res, next) => {
  res.locals.cspNonce = crypto.randomBytes(16).toString('base64');
  next();
});
app.use(
  helmet({
    contentSecurityPolicy: {
      directives: {
        defaultSrc: ["'self'"],
        // unpkg.com: Leaflet JS/CSS (pinned with SRI) and its marker images, Impact Map only.
        scriptSrc: ["'self'", 'https://unpkg.com', (req, res) => `'nonce-${res.locals.cspNonce}'`],
        styleSrc: ["'self'", 'https://unpkg.com'],
        // tile.openstreetmap.org: map tiles. blob:: field-app photo previews. data:: Leaflet icons.
        imgSrc: ["'self'", 'data:', 'blob:', 'https://unpkg.com', 'https://*.tile.openstreetmap.org'],
        fontSrc: ["'self'"],
        connectSrc: ["'self'"],
        workerSrc: ["'self'"],
        manifestSrc: ["'self'"],
        objectSrc: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
        frameAncestors: ["'none'"],
        // Off until the site is served over HTTPS (AWS cert); on plain HTTP it
        // would make browsers request every asset over https:// and fail.
        upgradeInsecureRequests: null,
      },
    },
    // OpenStreetMap's tile policy requires a Referer header, which helmet's
    // default ("no-referrer") would strip. This sends only our origin to other sites.
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
  })
);

// --- Middleware -----------------------------------------------------------
// Gzip every response: cuts HTML/CSS/JS by about 70%, which matters most
// on slow, expensive mobile data in the Solomon Islands.
app.use(compression());

// Static files get a 7-day cache in production so repeat visits on costly
// mobile data don't re-download CSS, JS and images.
app.use(
  express.static(path.join(__dirname, 'public'), {
    redirect: false, // let /field reach the field app instead of redirecting to /field/
    maxAge: process.env.NODE_ENV === 'production' ? '7d' : 0,
  })
);
// Values every template can use. Set BEFORE body parsing, so the error page
// still renders if a form post is rejected (for example, too large) (site name, current path for nav highlighting,
// and whether the visitor has already answered the cookie banner).
app.use((req, res, next) => {
  // Tiny cookie parser: we only read one cookie, so no extra dependency.
  const match = /(?:^|;\s*)srca_cookie_consent=([^;]+)/.exec(req.headers.cookie || '');
  res.locals.cookieConsent = match ? decodeURIComponent(match[1]) : null;
  res.locals.siteName = 'Solomon Rise & Care Association';
  res.locals.shortName = 'SR&C';
  res.locals.currentPath = req.path;
  res.locals.year = new Date().getFullYear();
  next();
});

// Parse form posts (used by the inquiry form in WEB-09).
app.use(express.urlencoded({ extended: false }));

// --- Cross-site request check (CSRF defence) -------------------------------
// The session cookie is SameSite=Lax, but every team's site shares the is404.net
// domain, so browsers treat them as the "same site" and Lax alone would let another
// class site post a form into our admin. Browsers send an Origin header on every
// form post and fetch, so any staff-side POST whose Origin is not this site is refused.
// (A request with no Origin header, such as curl or an old browser, carries no
// victim's cookie from another page, so it is allowed.)
app.use(['/admin', '/api/field'], (req, res, next) => {
  if (req.method === 'GET' || req.method === 'HEAD') return next();
  const origin = req.get('origin');
  if (!origin) return next();
  let host;
  try { host = new URL(origin).host; } catch (e) { host = null; }
  if (host && (host === req.get('host') || host === req.get('x-forwarded-host'))) return next();
  return res.status(403).type('text').send('This request came from another website and was blocked.');
});

// --- Routes ---------------------------------------------------------------
// Staff session cookie (APP-06) only where staff sign in; public pages never set one.
app.use(['/admin', '/api/field', '/uploads'], staffSession);
app.use('/admin', authRoutes); // /admin/login, /admin/logout (open to everyone)
app.use('/admin', adminRoutes); // everything else under /admin requires sign-in (APP-07)
app.use('/field', fieldRoutes.router);
app.use('/api/field', authRoutes.fieldApi); // field app sign-in/out (open)
app.use('/api/field', fieldRoutes.api); // entry sync: signed-in staff who can submit field entries
// Uploaded field photos (moves to S3 when deployed). Signed-in staff can open any
// photo (they review them). Everyone else only gets a photo that the public site may
// show: fully uploaded, consent recorded and none withdrawn. So withdrawing consent
// also stops the direct link working, not just hides the photo on our pages.
app.use('/uploads/field', async (req, res, next) => {
  if (req.session && req.session.staff) return next();
  try {
    const file = path.basename(decodeURIComponent(req.path));
    const db = require('./services/db');
    const row = await db('photo as p')
      .where('p.photofile', file).andWhere('p.uploadstatus', 'Uploaded')
      .whereExists(db('photoconsent as c').whereRaw('c.photoid = p.photoid'))
      .whereNotExists(db('photoconsent as c').whereRaw('c.photoid = p.photoid').andWhere('c.withdrawn', true))
      .first('p.photoid');
    if (row) return next();
  } catch (err) {
    console.error('Photo consent check failed:', err.message);
  }
  return res.status(404).render('404', { title: 'Page not found' });
});
app.use('/uploads', express.static(path.join(__dirname, 'uploads'), { maxAge: '1h' }));
app.use('/', publicRoutes);

// --- 404 and error handlers (must be last) -------------------------------
app.use((req, res) => {
  res.status(404).render('404', { title: 'Page not found' });
});

// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  // The field app's sync API talks JSON: send it a JSON error with the right
  // code (400 bad JSON, 413 photo too large) so the outbox can show the reason.
  if (req.path.startsWith('/api/')) {
    const status = err.status >= 400 && err.status < 500 ? err.status : 500;
    if (status === 500) console.error(err);
    return res.status(status).json({ ok: false, error: status === 413 ? 'Too large' : status === 400 ? 'Bad request' : 'Server error' });
  }
  // Client mistakes (413 form too large, 400 malformed body) get their own status
  // and a plain explanation; only real server faults are logged as errors.
  if (err.status === 413 || err.status === 400) {
    return res.status(err.status).render('404', {
      title: err.status === 413 ? 'That was too much text' : 'Something was wrong with that request',
      message: err.status === 413
        ? 'Your message was too long to send. Please shorten it and try again.'
        : 'We couldn\u2019t read that request. Please go back and try again.',
    });
  }
  console.error(err);
  res.status(500).render('404', {
    title: 'Something went wrong',
    message: 'Sorry, something went wrong on our end. Please try again shortly.',
  });
});

// Only listen when run directly, so tests can import the app without a port.
if (require.main === module) {
  app.listen(PORT, () => console.log(`SR&C site running at http://localhost:${PORT}`));
  // Hourly check for inquiries waiting more than 5 business days (emails the owner).
  require('./services/notifications').startReminderSchedule();
}

module.exports = app;
