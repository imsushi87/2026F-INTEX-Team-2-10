/**
 * services/auth.js — staff accounts: sign-in checks, MFA secrets, roles, audit log.
 * Reads STAFFUSER joined to STAFFROLE (DATA-14) and writes AUDITLOG.
 *
 * Security decisions:
 * - Passwords are bcrypt hashes (cost 12) in STAFFUSER.PasswordHash, never plain text.
 * - verifyPassword() always runs one bcrypt comparison, even when the email is
 *   unknown, so response time doesn't reveal which emails have accounts.
 * - Callers show ONE generic message for unknown email, wrong password or an
 *   inactive account, so the page never says which part was wrong.
 */
const bcrypt = require('bcryptjs');
const db = require('./db');

const BCRYPT_COST = 12;
// A real hash of a random throwaway string, used only to keep timing equal for unknown emails.
const DUMMY_HASH = bcrypt.hashSync(require('crypto').randomBytes(16).toString('hex'), BCRYPT_COST);

/** The three roles from the brief, as stored in STAFFROLE.Role. */
const ROLES = ['Admin', 'Editor', 'Viewer'];

/**
 * What each role may do (APP-07). Everyone signed in can view the portal.
 *   Admin  — everything, including CSV export, managing staff accounts and the audit log
 *   Editor — reply/update inquiries, review field entries, edit and publish content
 *   Viewer — read-only
 */
const PERMISSIONS = {
  editCrm: ['Admin', 'Editor'],
  reviewEntries: ['Admin', 'Editor'],
  editContent: ['Admin', 'Editor'],
  exportCsv: ['Admin'],
  manageData: ['Admin', 'Editor'], // Data screens: view, add and edit records
  deleteData: ['Admin'],           // ...and delete them
  manageStaff: ['Admin'],
  viewAudit: ['Admin'],
  runAiEval: ['Admin'], // the AI accuracy test makes ~36 paid AI calls
};
// can('Editor', 'exportCsv') -> false. Used by routes and by templates to hide buttons.
const can = (role, permission) => (PERMISSIONS[permission] || []).includes(role);

// Emails are stored lowercase (a database CHECK enforces it), so compare them that way.
const normaliseEmail = (email) => String(email || '').trim().toLowerCase().slice(0, 254);

// Columns needed for sign-in. Includes the hash and MFA secret, so these rows never go
// to templates or the session (sessionUser picks the safe fields).
const staffColumns = [
  's.staffid as id', 's.email', 's.stafffirst as first', 's.stafflast as last', 'r.role',
  's.passwordhash', 's.active', 's.mfaenabled', 's.mfasecret', 's.lastlogin', 's.cansubmitfieldentries',
];
const staffQuery = (trx = db) => trx('staffuser as s').join('staffrole as r', 'r.roleid', 's.roleid');

// Fresh staff row for the signed-in check on every request.
async function findStaffById(id) {
  return staffQuery().where('s.staffid', Number(id) || 0).first(staffColumns);
}

/**
 * Checks an email + password. Returns { user } for an active account, { pending: true }
 * when the password is right but an admin hasn't approved the account yet (or it was
 * switched off), and {} otherwise. Only someone who knows the password learns the
 * account is waiting; everyone else gets the same generic result.
 */
async function checkPassword(email, password) {
  const user = await staffQuery().where('s.email', normaliseEmail(email)).first(staffColumns);
  const hash = user && /^\$2[aby]\$\d{2}\$.{53}$/.test(user.passwordhash) ? user.passwordhash : DUMMY_HASH;
  const ok = await bcrypt.compare(String(password || ''), hash);
  if (!ok || !user || hash === DUMMY_HASH) return {};
  return user.active ? { user } : { pending: true, neverSignedIn: !user.lastlogin };
}

/** Returns the staff row if the email + password are right and the account is active, else null. */
async function verifyPassword(email, password) {
  return (await checkPassword(email, password)).user || null;
}

// Message for a correct password on an account that is waiting for approval or switched off.
const NOT_ACTIVE = (r) => (r.neverSignedIn
  ? 'Your account is waiting for an SR&C admin to approve it. You’ll be able to sign in once they do.'
  : 'Your account is switched off. Ask an SR&C admin if you need access again.');

/** The small, non-secret part of a staff row that goes into the session. */
const sessionUser = (u) => ({
  id: u.id, name: `${u.first} ${u.last}`, first: u.first, email: u.email, role: u.role, canSubmitField: !!u.cansubmitfieldentries,
});

/** Write one AUDITLOG row (actions allowed by the table's CHECK constraint). */
async function audit(staffId, action, table, record, trx = db) {
  await trx('auditlog').insert({ staffid: staffId, auditaction: action, audittable: table, auditrecord: record == null ? null : String(record).slice(0, 100) });
}

/** Actions staff can filter the audit log by (same list as the table's CHECK constraint). */
const AUDIT_ACTIONS = ['Create', 'Update', 'Delete', 'Approve', 'Reject', 'Publish', 'Export', 'Login'];
const AUDIT_PAGE = 100;

/**
 * Audit log for the Admin page: newest first, with the staff member's name.
 * Filters (all optional, validated by the route): action, staffId, table, page (from 1).
 * Returns { rows, hasMore } — one extra row is read to know whether a next page exists.
 */
async function listAudit({ action, staffId, table, page = 1 } = {}) {
  const q = db('auditlog as a').join('staffuser as s', 's.staffid', 'a.staffid')
    .select('a.auditlogid as id', 'a.auditdatetime as at', 'a.auditaction as action', 'a.audittable as table',
      'a.auditrecord as record', 's.staffid', db.raw("s.stafffirst || ' ' || s.stafflast AS staff"))
    .orderBy('a.auditlogid', 'desc').limit(AUDIT_PAGE + 1).offset((page - 1) * AUDIT_PAGE);
  if (action) q.where('a.auditaction', action);
  if (staffId) q.where('a.staffid', staffId);
  if (table) q.where('a.audittable', table);
  const rows = await q;
  return { rows: rows.slice(0, AUDIT_PAGE), hasMore: rows.length > AUDIT_PAGE };
}

/** Dropdown values for the audit log filters: everyone who has a row, and every table name used. */
async function auditFilterOptions() {
  const [staff, tables] = await Promise.all([
    db('staffuser as s').whereExists(db('auditlog').whereRaw('auditlog.staffid = s.staffid'))
      .orderBy(['s.stafffirst', 's.stafflast']).select('s.staffid as id', db.raw("s.stafffirst || ' ' || s.stafflast AS name")),
    db('auditlog').distinct('audittable as table').orderBy('audittable'),
  ]);
  return { staff, tables: tables.map((t) => t.table) };
}

/** After a full sign-in (password + MFA): stamp LastLogin and log it. */
async function recordLogin(staffId) {
  await db.transaction(async (trx) => {
    await trx('staffuser').where('staffid', staffId).update({ lastlogin: trx.fn.now() });
    await audit(staffId, 'Login', 'STAFFUSER', staffId, trx);
  });
}

/** Turn MFA on with a secret the person has just proven they scanned (first sign-in setup). */
async function enableMfa(staffId, secret) {
  await db.transaction(async (trx) => {
    await trx('staffuser').where('staffid', staffId).update({ mfaenabled: true, mfasecret: secret });
    await audit(staffId, 'Update', 'STAFFUSER', `${staffId} MFA set up`, trx);
  });
}

/** Admin action for a lost/replaced phone: the person sets MFA up again at their next sign-in. */
async function resetMfa(staffId, byStaffId) {
  return db.transaction(async (trx) => {
    const n = await trx('staffuser').where({ staffid: Number(staffId) || 0, active: true }).update({ mfaenabled: false, mfasecret: null });
    if (n) await audit(byStaffId, 'Update', 'STAFFUSER', `${staffId} MFA reset`, trx);
    return n > 0;
  });
}

// bcrypt hash for storing a new password (cost 12: slow on purpose, to resist guessing).
const hashPassword = (password) => bcrypt.hash(String(password), BCRYPT_COST);

module.exports = {
  ROLES, PERMISSIONS, can, normaliseEmail, findStaffById, checkPassword, verifyPassword, NOT_ACTIVE, sessionUser,
  audit, AUDIT_ACTIONS, listAudit, auditFilterOptions, recordLogin, enableMfa, resetMfa, hashPassword,
};
