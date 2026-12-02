/**
 * services/session.js — staff/field login sessions, stored in PostgreSQL.
 *
 * WHY Postgres instead of express-session's default memory store:
 * - On AWS, Elastic Beanstalk can run 2 servers behind the load balancer.
 *   A login remembered in one server's memory is unknown to the other, so
 *   staff would be bounced back to the login page at random.
 * - Every deploy or restart would wipe memory and log everyone out.
 * - The memory store never cleans up old sessions, so it slowly leaks memory.
 * Keeping sessions in the database every server already uses fixes all three
 * at no extra cost. connect-pg-simple also deletes expired rows on its own.
 *
 * The USERSESSION table is created by database/srca_create.sql (the app's
 * database user only needs SELECT/INSERT/UPDATE/DELETE on it, not CREATE).
 *
 * Usage (APP-05 login): after checking the password + MFA code,
 *   req.session.regenerate(() => { req.session.staffId = user.staffid; req.session.role = ...; res.redirect('/admin'); });
 * and on logout: req.session.destroy(() => res.redirect('/admin/login'));
 */
const session = require('express-session');
const PgStore = require('connect-pg-simple')(session);

const isProduction = process.env.NODE_ENV === 'production';

// The secret signs the session cookie so it can't be forged. On AWS it is a
// Beanstalk environment property; a missing secret in production is a
// deployment mistake, so stop instead of running with a guessable one.
const secret = process.env.SESSION_SECRET;
if (isProduction && !secret) {
  throw new Error('SESSION_SECRET must be set in production (Beanstalk environment property).');
}

const store = new PgStore({
  // Same connection settings as services/db.js (from .env locally, Beanstalk on AWS).
  conObject: {
    host: process.env.DB_HOST || 'localhost',
    port: Number(process.env.DB_PORT || 5432),
    database: process.env.DB_NAME || 'srca',
    user: process.env.DB_USER || 'postgres',
    password: process.env.DB_PASSWORD || '',
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : false,
    max: 5,
  },
  tableName: 'usersession',
  createTableIfMissing: false, // created by srca_create.sql (least privilege for the app user)
  pruneSessionInterval: 60 * 15, // delete expired sessions every 15 minutes
});

const sessionMiddleware = session({
  name: 'srca.sid', // don't advertise "express" in the cookie name
  secret: secret || 'local-dev-only-secret',
  store,
  resave: false,
  saveUninitialized: false, // no session row (or cookie) until someone signs in
  rolling: true, // each request pushes the expiry forward, so active staff stay signed in
  cookie: {
    httpOnly: true, // page scripts can't read it (limits XSS damage)
    secure: isProduction, // HTTPS-only on AWS; plain http://localhost works in development
    sameSite: 'lax', // blocks cross-site form posts (CSRF) but allows normal links in
    maxAge: 8 * 60 * 60 * 1000, // 8 hours idle, then sign in again
  },
});

module.exports = { sessionMiddleware, store };
