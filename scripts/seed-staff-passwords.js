#!/usr/bin/env node
/**
 * scripts/seed-staff-passwords.js — give the sample staff accounts a working demo password.
 *
 *   npm run seed:staff
 *
 * WHY: database/srca_populate.sql only has placeholder password hashes and MFA
 * secrets (e.g. '$2b$12$Xa9...'), which can never match a real password. This
 * script bcrypt-hashes DEMO_STAFF_PASSWORD from .env and sets it on every
 * STAFFUSER row, and switches MFA off so each person sets up their own
 * authenticator app at first sign-in. The password itself is never committed.
 *
 * Run it once after loading srca_populate.sql (locally and on AWS RDS).
 * Don't run it against real staff accounts: it resets everyone's password and MFA.
 */
require('dotenv').config();
const db = require('../services/db');
const { hashPassword } = require('../services/auth');

(async () => {
  const password = process.env.DEMO_STAFF_PASSWORD || '';
  if (password.length < 12) {
    console.error('Set DEMO_STAFF_PASSWORD in .env (at least 12 characters), then run this again.');
    process.exit(1);
  }
  try {
    const hash = await hashPassword(password);
    const n = await db('staffuser').update({ passwordhash: hash, mfaenabled: false, mfasecret: null });
    const rows = await db('staffuser as s').join('staffrole as r', 'r.roleid', 's.roleid')
      .orderBy('s.staffid').select('s.email', 'r.role', 's.active');
    console.log(`Updated ${n} staff accounts. Each signs in with DEMO_STAFF_PASSWORD, then sets up MFA:`);
    rows.forEach((r) => console.log(`  ${r.role.padEnd(6)}  ${r.email}${r.active ? '' : '  (inactive: cannot sign in)'}`));
  } catch (err) {
    console.error('Could not update staff passwords:', err.message);
    process.exitCode = 1;
  } finally {
    await db.destroy();
  }
})();
