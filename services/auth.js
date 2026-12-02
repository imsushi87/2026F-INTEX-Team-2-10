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
 *   Admin  — everything, including CSV export and managing staff MFA
 *   Editor — reply/update inquiries, review field entries, edit and publish content
 *   Viewer — read-only
 */
const PERMISSIONS = {
  editCrm: ['Admin', 'Editor'],
  reviewEntries: ['Admin', 'Editor'],
  editContent: ['Admin', 'Editor'],
  exportCsv: ['Admin'],
  manageStaff: ['Admin'],
};
const can = (role, permission) => (PERMISSIONS[permission] || []).includes(role);

const normaliseEmail = (email) => String(email || '').trim().toLowerCase().slice(0, 254);

const staffColumns = [
  's.staffid as id', 's.email', 's.stafffirst as first', 's.stafflast as last', 'r.role',
  's.passwordhash', 's.active', 's.mfaenabled', 's.mfasecret', 's.lastlogin', 's.cansubmitfieldentries',
];
const staffQuery = (trx = db) => trx('staffuser as s').join('staffrole as r', 'r.roleid', 's.roleid');

async function findStaffById(id) {
  return staffQuery().where('s.staffid', Number(id) || 0).first(staffColumns);
}

/** Returns the staff row if the email + password are right and the account is active, else null. */
async function verifyPassword(email, password) {
  const user = await staffQuery().where('s.email', normaliseEmail(email)).first(staffColumns);
  const hash = user && /^\$2[aby]\$\d{2}\$.{53}$/.test(user.passwordhash) ? user.passwordhash : DUMMY_HASH;
  const ok = await bcrypt.compare(String(password || ''), hash);
  return ok && user && user.active && hash !== DUMMY_HASH ? user : null;
}

/** The small, non-secret part of a staff row that goes into the session. */
const sessionUser = (u) => ({
  id: u.id, name: `${u.first} ${u.last}`, first: u.first, email: u.email, role: u.role, canSubmitField: !!u.cansubmitfieldentries,
});

/** Write one AUDITLOG row (actions allowed by the table's CHECK constraint). */
async function audit(staffId, action, table, record, trx = db) {
  await trx('auditlog').insert({ staffid: staffId, auditaction: action, audittable: table, auditrecord: record == null ? null : String(record).slice(0, 100) });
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
    const n = await trx('staffuser').where('staffid', Number(staffId) || 0).update({ mfaenabled: false, mfasecret: null });
    if (n) await audit(byStaffId, 'Update', 'STAFFUSER', `${staffId} MFA reset`, trx);
    return n > 0;
  });
}

/** Staff list for the admin Staff page (no hashes or secrets). */
async function listStaff() {
  return staffQuery().orderBy(['r.roleid', 's.stafffirst'])
    .select('s.staffid as id', 's.email', 's.stafffirst as first', 's.stafflast as last', 'r.role', 's.active', 's.mfaenabled', 's.lastlogin');
}

const hashPassword = (password) => bcrypt.hash(String(password), BCRYPT_COST);

module.exports = {
  ROLES, PERMISSIONS, can, normaliseEmail, findStaffById, verifyPassword, sessionUser,
  audit, recordLogin, enableMfa, resetMfa, listStaff, hashPassword,
};
