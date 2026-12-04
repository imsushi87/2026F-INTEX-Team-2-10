/**
 * services/staff.js — managing staff accounts from the admin Staff page (Admin only).
 * Uses only the approved STAFFUSER columns; every change writes an AUDITLOG row.
 *
 * An account is in one of three states, worked out from existing columns
 * (no extra status column, per the database context document):
 *   Active   — Active = TRUE. Can sign in.
 *   Pending  — Active = FALSE, a real password hash, never signed in (LastLogin IS NULL).
 *              Someone used "Request access" and an admin hasn't approved them yet.
 *   Removed  — anything else inactive. Removing an account clears its password and
 *              MFA secret, so it can never sign in again unless an admin restores it.
 *
 * Removing: the row is deleted if nothing in the database points to it. If the person
 * has history (notes, reviews, audit rows...) the row is kept so that history still
 * says who did what, and the account is switched off instead.
 *
 * Safety rules: you can't remove yourself or change your own role, and there must
 * always be at least one active Admin.
 */
const db = require('./db');
const { audit, hashPassword, normaliseEmail, ROLES } = require('./auth');

const REMOVED_HASH = '!removed'; // not a bcrypt hash, so it never matches any password
const BCRYPT_RE = /^\$2[aby]\$\d{2}\$.{53}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PASSWORD_MIN = 12;

// A rule the Admin can fix ("keep one Admin", "email already used"); routes show its message.
class StaffError extends Error {}

// Trim input and cut it to the column length.
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);

// The three account states, worked out from existing columns (the schema has no Status
// column): Active; Pending = switched off with a real password and never signed in;
// Removed = switched off any other way (removal clears the password hash).
function stateOf(row) {
  if (row.active) return 'Active';
  return BCRYPT_RE.test(row.passwordhash || '') && !row.lastlogin ? 'Pending' : 'Removed';
}

/** Throws a friendly message if the password is too weak (bcrypt only reads 72 bytes). */
function checkPassword(password, email) {
  const p = String(password || '');
  if (p.length < PASSWORD_MIN) throw new StaffError(`Passwords need at least ${PASSWORD_MIN} characters.`);
  if (Buffer.byteLength(p) > 72) throw new StaffError('Passwords can be at most 72 characters.');
  if (email && p.toLowerCase().includes(normaliseEmail(email).split('@')[0])) throw new StaffError('Passwords can’t contain your email name.');
  return p;
}

/** Validates the name/email part of a form. */
function checkPerson({ first, last, email }) {
  const person = { stafffirst: clean(first, 50), stafflast: clean(last, 50), email: normaliseEmail(email) };
  if (!person.stafffirst || !person.stafflast) throw new StaffError('Enter a first and last name.');
  if (!EMAIL_RE.test(person.email)) throw new StaffError('Enter a valid email address.');
  return person;
}

// Turn 'Admin' / 'Editor' / 'Viewer' into its STAFFROLE id, refusing anything else.
async function roleId(role, trx = db) {
  if (!ROLES.includes(role)) throw new StaffError('Choose Admin, Editor or Viewer.');
  const r = await trx('staffrole').where('role', role).first('roleid');
  if (!r) throw new StaffError('That role is missing from the database.');
  return r.roleid;
}

// Staff rows with their role name. Never selects MFASecret.
const baseQuery = (trx = db) => trx('staffuser as s').join('staffrole as r', 'r.roleid', 's.roleid').select(
  's.staffid as id', 's.email', 's.stafffirst as first', 's.stafflast as last', 'r.role', 's.active', 's.passwordhash',
  's.mfaenabled', 's.lastlogin', 's.cansubmitfieldentries as canSubmitField', 's.publiccontact as publicContact', 's.publictitle as publicTitle',
);
// Shape a row for the screens: drop the password hash and add the computed state.
const present = (row) => {
  if (!row) return null;
  const { passwordhash, ...rest } = row;
  return { ...rest, state: stateOf(row) };
};

/** Everyone, grouped for the Staff page. */
async function listStaff() {
  const rows = (await baseQuery().orderBy(['s.stafffirst', 's.stafflast'])).map(present);
  return {
    active: rows.filter((r) => r.state === 'Active'),
    pending: rows.filter((r) => r.state === 'Pending'),
    removed: rows.filter((r) => r.state === 'Removed'),
  };
}

// One person for the Manage page, or null.
async function getStaff(id) {
  return present(await baseQuery().where('s.staffid', Number(id) || 0).first());
}

// Number of access requests waiting for an Admin (the badge on the Staff tab).
async function countPending() {
  const rows = await db('staffuser').where({ active: false }).whereNull('lastlogin').select('passwordhash');
  return rows.filter((r) => BCRYPT_RE.test(r.passwordhash || '')).length;
}

/** Locks the row and checks the state the action expects. */
async function lockStaff(trx, id, expected) {
  const row = await trx('staffuser as s').join('staffrole as r', 'r.roleid', 's.roleid')
    .where('s.staffid', Number(id) || 0).forUpdate('s')
    .first('s.staffid as id', 's.email', 's.stafffirst as first', 's.stafflast as last', 'r.role', 's.active', 's.passwordhash', 's.lastlogin');
  if (!row) throw new StaffError('That staff account no longer exists.');
  const state = stateOf(row);
  if (expected && !expected.includes(state)) throw new StaffError(`That account is ${state.toLowerCase()}, so this can’t be done.`);
  return { ...row, state };
}

/** Fails unless, after this change, at least one other active Admin remains. */
async function keepAnAdmin(trx, id) {
  const others = await trx('staffuser as s').join('staffrole as r', 'r.roleid', 's.roleid')
    .where({ 's.active': true, 'r.role': 'Admin' }).whereNot('s.staffid', id).count({ n: '*' }).first();
  if (Number(others.n) < 1) throw new StaffError('There must always be at least one active Admin. Make someone else an Admin first.');
}

// ---- Request access (public form) and approval ---------------------------------

/**
 * Someone asks for an account. Saved switched off (Viewer, no field app) until an admin
 * approves it. Returns quietly if the email already has an account, so the form never
 * reveals which emails exist.
 */
async function requestAccess({ first, last, email, password }) {
  const person = checkPerson({ first, last, email });
  const pw = checkPassword(password, person.email);
  const exists = await db('staffuser').where('email', person.email).first('staffid');
  if (exists) return null;
  const passwordhash = await hashPassword(pw);
  const viewer = await roleId('Viewer');
  const [row] = await db('staffuser')
    .insert({ ...person, roleid: viewer, passwordhash, active: false, mfaenabled: false, cansubmitfieldentries: false })
    .onConflict('email').ignore()
    .returning('staffid');
  return row ? row.staffid : null;
}

/** Admin approves a request and picks the role (and field app access). */
async function approve(id, { role, canSubmitField }, byId) {
  return db.transaction(async (trx) => {
    const row = await lockStaff(trx, id, ['Pending']);
    await trx('staffuser').where('staffid', row.id)
      .update({ active: true, roleid: await roleId(role, trx), cansubmitfieldentries: !!canSubmitField });
    await audit(byId, 'Approve', 'STAFFUSER', `${row.id} ${row.email} as ${role}`, trx);
    return row;
  });
}

/** Admin declines a request: the row is deleted (it has no history). */
async function decline(id, byId) {
  return db.transaction(async (trx) => {
    const row = await lockStaff(trx, id, ['Pending']);
    await trx('staffuser').where('staffid', row.id).del();
    await audit(byId, 'Reject', 'STAFFUSER', `${row.id} ${row.email} request declined`, trx);
    return row;
  });
}

// ---- Add, edit, passwords ------------------------------------------------------

/** Admin adds someone directly, with a temporary password they share in person. */
async function create({ first, last, email, role, canSubmitField, password }, byId) {
  const person = checkPerson({ first, last, email });
  const passwordhash = await hashPassword(checkPassword(password, person.email));
  return db.transaction(async (trx) => {
    if (await trx('staffuser').where('email', person.email).first('staffid')) throw new StaffError('Someone already has an account with that email.');
    const [row] = await trx('staffuser').insert({
      ...person, roleid: await roleId(role, trx), passwordhash, active: true, mfaenabled: false, cansubmitfieldentries: !!canSubmitField,
    }).returning('staffid');
    await audit(byId, 'Create', 'STAFFUSER', `${row.staffid} ${person.email} as ${role}`, trx);
    return row.staffid;
  });
}

/** Admin edits name, email, role, field app access and the public contact listing. */
async function update(id, form, byId) {
  const person = checkPerson(form);
  return db.transaction(async (trx) => {
    const row = await lockStaff(trx, id, ['Active']);
    const newRole = form.role;
    if (newRole !== row.role) {
      if (row.id === byId) throw new StaffError('You can’t change your own role. Ask another Admin.');
      if (row.role === 'Admin') await keepAnAdmin(trx, row.id);
    }
    const taken = await trx('staffuser').where('email', person.email).whereNot('staffid', row.id).first('staffid');
    if (taken) throw new StaffError('Someone else already has an account with that email.');
    const publicContact = !!form.publicContact;
    await trx('staffuser').where('staffid', row.id).update({
      ...person,
      roleid: await roleId(newRole, trx),
      cansubmitfieldentries: !!form.canSubmitField,
      publiccontact: publicContact,
      publictitle: clean(form.publicTitle, 100) || null,
    });
    const what = newRole !== row.role ? `role ${row.role} to ${newRole}` : 'details';
    await audit(byId, 'Update', 'STAFFUSER', `${row.id} ${what}`, trx);
    return { ...row, newRole };
  });
}

/** Admin sets a new temporary password (forgotten password). */
async function setPassword(id, password, byId) {
  const target = await getStaff(id);
  if (!target || target.state !== 'Active') throw new StaffError('Only active accounts can have their password reset.');
  const passwordhash = await hashPassword(checkPassword(password, target.email));
  await db.transaction(async (trx) => {
    await trx('staffuser').where('staffid', target.id).update({ passwordhash });
    await audit(byId, 'Update', 'STAFFUSER', `${target.id} password reset by admin`, trx);
  });
  return target;
}

/** Anyone changes their own password (needs the current one). */
async function changeOwnPassword(id, current, next) {
  const row = await db('staffuser').where('staffid', id).first('staffid', 'email', 'passwordhash');
  const bcrypt = require('bcryptjs');
  if (!row || !BCRYPT_RE.test(row.passwordhash || '') || !(await bcrypt.compare(String(current || ''), row.passwordhash))) {
    throw new StaffError('Your current password isn’t right.');
  }
  const passwordhash = await hashPassword(checkPassword(next, row.email));
  await db.transaction(async (trx) => {
    await trx('staffuser').where('staffid', id).update({ passwordhash });
    await audit(id, 'Update', 'STAFFUSER', `${id} changed own password`, trx);
  });
}

// ---- Remove and restore --------------------------------------------------------

/**
 * Removes someone. Their open inquiries become Unassigned so nothing is forgotten.
 * Returns 'deleted' (no history, row gone) or 'deactivated' (history kept).
 */
async function remove(id, byId) {
  return db.transaction(async (trx) => {
    const row = await lockStaff(trx, id, ['Active']);
    if (row.id === byId) throw new StaffError('You can’t remove your own account. Ask another Admin.');
    if (row.role === 'Admin') await keepAnAdmin(trx, row.id);

    const open = await trx('inquiry as i').join('inquirystatus as s', 's.inquirystatusid', 'i.inquirystatusid')
      .where('i.ownerstaffid', row.id).whereNot('s.inquirystatus', 'Closed').select('i.inquiryid');
    if (open.length) await trx('inquiry').whereIn('inquiryid', open.map((o) => o.inquiryid)).update({ ownerstaffid: null });

    let outcome = 'deleted';
    try {
      await trx.raw('SAVEPOINT remove_staff');
      await trx('staffuser').where('staffid', row.id).del();
      await trx.raw('RELEASE SAVEPOINT remove_staff');
    } catch (err) {
      if (err.code !== '23503') throw err; // 23503 = other rows still point to this person
      await trx.raw('ROLLBACK TO SAVEPOINT remove_staff');
      await trx('staffuser').where('staffid', row.id)
        .update({ active: false, passwordhash: REMOVED_HASH, mfaenabled: false, mfasecret: null, publiccontact: false });
      outcome = 'deactivated';
    }
    await audit(byId, 'Delete', 'STAFFUSER', `${row.id} ${row.email} ${outcome}${open.length ? `, ${open.length} inquiries unassigned` : ''}`, trx);
    return { ...row, outcome, unassigned: open.length };
  });
}

/** Brings a removed account back with a new temporary password and role. */
async function restore(id, { role, password }, byId) {
  const target = await getStaff(id);
  if (!target || target.state !== 'Removed') throw new StaffError('Only removed accounts can be restored.');
  const passwordhash = await hashPassword(checkPassword(password, target.email));
  return db.transaction(async (trx) => {
    await lockStaff(trx, id, ['Removed']);
    await trx('staffuser').where('staffid', target.id)
      .update({ active: true, passwordhash, roleid: await roleId(role, trx), mfaenabled: false, mfasecret: null });
    await audit(byId, 'Update', 'STAFFUSER', `${target.id} restored as ${role}`, trx);
    return target;
  });
}

module.exports = {
  StaffError, PASSWORD_MIN, stateOf, listStaff, getStaff, countPending,
  requestAccess, approve, decline, create, update, setPassword, changeOwnPassword, remove, restore,
};
