/**
 * services/session.js — staff session cookie (APP-06).
 *
 * Decisions:
 * - Sessions are stored in PostgreSQL (connect-pg-simple, table "session"), not in
 *   server memory, because Elastic Beanstalk can run more than one server behind the
 *   load balancer and restarts servers on deploy; memory sessions would sign staff out.
 *   The table is created automatically on first use (createTableIfMissing).
 * - Cookie "srca.sid": HttpOnly (JavaScript can't read it), SameSite=Lax (not sent on
 *   cross-site form posts, which blocks login CSRF), Secure in production (HTTPS only),
 *   8-hour lifetime. Set COOKIE_SECURE=false only if the site is temporarily on plain HTTP.
 * - saveUninitialized: false, so public visitors never get a session cookie; only
 *   people who start signing in do (matches the cookie list in the privacy policy).
 * - SESSION_SECRET signs the cookie. Required in production; locally a random one is
 *   used, which simply signs everyone out when the server restarts.
 */
const crypto = require('crypto');
const session = require('express-session');
const PgStore = require('connect-pg-simple')(session);

const production = process.env.NODE_ENV === 'production';
let secret = process.env.SESSION_SECRET;
if (!secret) {
  if (production) throw new Error('SESSION_SECRET must be set in production (see .env.example).');
  secret = crypto.randomBytes(32).toString('hex');
  console.warn('SESSION_SECRET not set: using a temporary one (staff are signed out when the server restarts).');
}

const EIGHT_HOURS = 8 * 60 * 60 * 1000;

const store = new PgStore({
  conObject: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME || 'srca',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
  },
  createTableIfMissing: true,
  pruneSessionInterval: 60 * 15, // delete expired sessions every 15 minutes
});
store.on('error', (err) => console.error('Session store error:', err.message));

module.exports = session({
  name: 'srca.sid',
  secret,
  store,
  resave: false,
  saveUninitialized: false,
  rolling: true, // each request restarts the 8 hours, so active staff stay signed in
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : production,
    maxAge: EIGHT_HOURS,
  },
});
