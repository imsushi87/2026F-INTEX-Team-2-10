/**
 * test/auth.test.js — staff sign-in, MFA, sessions and roles (APP-05/06/07).
 *
 *   npm test
 *
 * Runs the real app against your LOCAL database (needs `npm run seed:staff` first,
 * with DEMO_STAFF_PASSWORD in .env). It signs in as the five sample staff and adds
 * audit rows, then restores their sign-in settings exactly as they were (your own
 * authenticator codes keep working). Real access requests are never touched.
 * Never point this at the AWS database.
 */
require('dotenv').config();
const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../app');
const db = require('../services/db');
const totp = require('../services/totp');

const PASSWORD = process.env.DEMO_STAFF_PASSWORD;
const ADMIN = 'gtuhaika@srca.org';
const EDITOR = 'ecarter@srca.org';
const VIEWER = 'rkwaiga@srca.org';
const GENERIC = 'Email or password is incorrect.';

let server;
let base;

/** Tiny browser: keeps cookies, never follows redirects (so we can check them). */
function client() {
  const jar = new Map();
  const request = async (method, path, form) => {
    const res = await fetch(base + path, {
      method,
      redirect: 'manual',
      headers: {
        cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; '),
        ...(form ? { 'content-type': 'application/x-www-form-urlencoded' } : {}),
      },
      body: form ? new URLSearchParams(form).toString() : undefined,
    });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      const name = pair.slice(0, i);
      const value = pair.slice(i + 1);
      if (/expires=Thu, 01 Jan 1970/i.test(c) || value === '') jar.delete(name); else jar.set(name, value);
    }
    return { status: res.status, location: res.headers.get('location'), text: await res.text(), setCookie: res.headers.getSetCookie() };
  };
  return { jar, get: (p) => request('GET', p), post: (p, form) => request('POST', p, form || {}) };
}

/** Full sign-in: password, then MFA setup (first time) or code. Returns the final response. */
async function signIn(c, email, next, password = PASSWORD) {
  const step1 = await c.post('/admin/login', { email, password, ...(next ? { next } : {}) });
  assert.equal(step1.status, 303, `password step for ${email}`);
  if (step1.location === '/admin/login/setup') {
    const page = await c.get('/admin/login/setup');
    const key = /class="mfa-key">([A-Z2-7 ]+)</.exec(page.text)[1].replace(/ /g, '');
    return c.post('/admin/login/setup', { code: totp.codeAt(key, Math.floor(Date.now() / 30000)) });
  }
  assert.equal(step1.location, '/admin/login/verify');
  const { mfasecret } = await db('staffuser').where('email', email).first('mfasecret');
  return c.post('/admin/login/verify', { code: totp.codeAt(mfasecret, Math.floor(Date.now() / 30000)) });
}

// Accounts the staff-management tests create; removed again afterwards.
const TEST_EMAIL = /^test\.staff\.\d+\.[a-z]+@example\.org$/;
/** Field entries the tests sync (DeviceEntryID starts with "test-"), with their metrics and photos. */
async function removeTestEntries() {
  const ids = await db('fieldentry').where('deviceentryid', 'like', 'test-%').pluck('fieldentryid');
  if (!ids.length) return;
  const photoIds = await db('entryphoto').whereIn('fieldentryid', ids).pluck('photoid');
  await db('entrymetric').whereIn('fieldentryid', ids).del();
  await db('entryphoto').whereIn('fieldentryid', ids).del();
  await db('photoconsent').whereIn('photoid', photoIds).del();
  await db('storyphoto').whereIn('photoid', photoIds).del();
  await db('photo').whereIn('photoid', photoIds).del();
  await db('fieldentry').whereIn('fieldentryid', ids).del();
}

async function removeTestAccounts() {
  await removeTestEntries();
  const ids = (await db('staffuser').where('email', 'like', 'test.staff.%@example.org').select('staffid', 'email'))
    .filter((r) => TEST_EMAIL.test(r.email)).map((r) => r.staffid);
  if (!ids.length) return;
  await db('auditlog').whereIn('staffid', ids).del();
  await db('inquiry').whereIn('ownerstaffid', ids).update({ ownerstaffid: null });
  await db('staffuser').whereIn('staffid', ids).del();
}

// The tests only touch the five sample accounts (plus accounts they create themselves).
// Their sign-in settings are saved first and put back afterwards, so an authenticator
// app you set up by hand keeps working after `npm test`.
const SAMPLE = [ADMIN, EDITOR, 'dfiu@srca.org', VIEWER, 'psade@srca.org'];
const SAVED_COLUMNS = ['staffid', 'mfaenabled', 'mfasecret', 'active', 'roleid', 'passwordhash', 'cansubmitfieldentries', 'lastlogin'];
let saved = [];

test.before(async () => {
  assert.ok(PASSWORD, 'Set DEMO_STAFF_PASSWORD in .env and run `npm run seed:staff` first.');
  await removeTestAccounts();
  saved = await db('staffuser').whereIn('email', SAMPLE).select(SAVED_COLUMNS);
  await db('staffuser').whereIn('email', SAMPLE).update({ mfaenabled: false, mfasecret: null, active: true });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => {
  await removeTestAccounts();
  for (const { staffid, ...row } of saved) await db('staffuser').where({ staffid }).update(row); // exactly as before the tests
  await new Promise((resolve) => server.close(resolve));
  await db.destroy();
  // The session store keeps its own connection pool open; exit once results are printed.
  setTimeout(() => process.exit(process.exitCode || 0), 100).unref();
});

test('staff pages redirect anonymous visitors to sign-in, keeping where they were going', async () => {
  const c = client();
  const r = await c.get('/admin/inquiries?status=New');
  assert.equal(r.status, 303);
  assert.equal(r.location, '/admin/login?next=%2Fadmin%2Finquiries%3Fstatus%3DNew');
  assert.equal((await c.get('/admin/inquiries.csv')).status, 303);
  assert.equal((await c.post('/admin/inquiries/1', { note: 'x' })).status, 303);
  assert.equal(c.jar.size, 0, 'public visitors get no session cookie');
});

test('bad credentials show one safe message and create no session', async () => {
  for (const form of [
    { email: ADMIN, password: 'wrong-password' },
    { email: 'nobody@srca.org', password: PASSWORD },
    { email: ADMIN.toUpperCase(), password: 'wrong-password' },
  ]) {
    const c = client();
    const r = await c.post('/admin/login', form);
    assert.equal(r.status, 401);
    assert.ok(r.text.includes(GENERIC), 'generic message shown');
    // No password hashes, stack traces, SQL or table names in the page.
    assert.ok(!/\$2[aby]\$|bcrypt|at \S+\.js:\d+|\bselect\b.+\bfrom\b|syntax error|staffuser|passwordhash/i.test(r.text), 'no hashes or internals leaked');
    assert.ok(!/not found|no such user|wrong password|inactive/i.test(r.text), 'message never says which part was wrong');
    assert.equal(c.jar.size, 0, 'no session cookie on failure');
  }
  const empty = await client().post('/admin/login', { email: '', password: '' });
  assert.equal(empty.status, 400);
  assert.ok(empty.text.includes(GENERIC));
});

test('password alone does not sign you in; MFA setup then grants a session', async () => {
  const c = client();
  const step1 = await c.post('/admin/login', { email: 'GTuhaika@SRCA.org ', password: PASSWORD }); // case/space-insensitive email
  assert.equal(step1.status, 303);
  assert.equal(step1.location, '/admin/login/setup');
  const pendingCookie = c.jar.get('srca.sid');
  assert.ok(pendingCookie, 'session started');
  assert.equal((await c.get('/admin')).status, 303, 'staff pages still locked after password only');

  const page = await c.get('/admin/login/setup');
  assert.match(page.text, /<img class="mfa-qr" src="data:image\/png;base64,/);
  const key = /class="mfa-key">([A-Z2-7 ]+)</.exec(page.text)[1].replace(/ /g, '');
  const wrong = await c.post('/admin/login/setup', { code: '000000' });
  assert.equal(wrong.status, 401);

  const done = await c.post('/admin/login/setup', { code: totp.codeAt(key, Math.floor(Date.now() / 30000)) });
  assert.equal(done.status, 303);
  assert.equal(done.location, '/admin');
  assert.notEqual(c.jar.get('srca.sid'), pendingCookie, 'session ID regenerated at sign-in');
  assert.ok(done.setCookie.some((s) => /HttpOnly/i.test(s) && /SameSite=Lax/i.test(s)), 'cookie is HttpOnly + SameSite=Lax');

  const dash = await c.get('/admin');
  assert.equal(dash.status, 200);
  assert.match(dash.text, /Grace Tuhaika<\/a> \(Admin\)/);
  const row = await db('staffuser').where('email', ADMIN).first('mfaenabled', 'lastlogin');
  assert.equal(row.mfaenabled, true);
  assert.ok(Date.now() - new Date(row.lastlogin) < 60000, 'LastLogin updated');
  const login = await db('auditlog').where({ auditaction: 'Login' }).orderBy('auditlogid', 'desc').first();
  assert.equal(String(login.auditrecord), String((await db('staffuser').where('email', ADMIN).first('staffid')).staffid));
});

test('returning staff enter their code; wrong codes are limited', async () => {
  const c = client();
  const step1 = await c.post('/admin/login', { email: ADMIN, password: PASSWORD });
  assert.equal(step1.location, '/admin/login/verify');
  for (let i = 0; i < 4; i += 1) assert.equal((await c.post('/admin/login/verify', { code: '000000' })).status, 401);
  const fifth = await c.post('/admin/login/verify', { code: '000000' });
  assert.ok(fifth.text.includes('Too many wrong codes'), 'pending sign-in cleared after 5 wrong codes');
  assert.equal((await c.get('/admin/login/verify')).location, '/admin/login?expired=1');

  const ok = await signIn(client(), ADMIN);
  assert.equal(ok.location, '/admin');
});

test('after sign-in you return to the page you asked for, never to another site', async () => {
  assert.equal((await signIn(client(), ADMIN, '/admin/inquiries?status=New')).location, '/admin/inquiries?status=New');
  for (const evil of ['https://evil.example', '//evil.example', '/admin/../evil', '/admin\\evil', '/admin/logout']) {
    assert.equal((await signIn(client(), ADMIN, evil)).location, '/admin', `next=${evil} is ignored`);
  }
});

test('Viewer is read-only', async () => {
  const c = client();
  assert.equal((await signIn(c, VIEWER)).location, '/admin');
  const list = await c.get('/admin/inquiries');
  assert.equal(list.status, 200);
  assert.ok(!list.text.includes('/admin/inquiries.csv'), 'no export button');
  assert.ok((await c.get('/admin/inquiries/1')).text.includes('View only'));
  assert.equal((await c.get('/admin/inquiries.csv')).status, 403);
  assert.equal((await c.post('/admin/inquiries/1', { note: 'viewer note' })).status, 403);
  assert.equal((await c.post('/admin/content/Pages/x', { content: 'x' })).status, 403);
  assert.equal((await c.get('/admin/staff')).status, 403);
  assert.equal((await c.get('/admin/audit')).status, 403);
});

test('Editor can update the CRM (credited to them) but cannot export or manage staff', async () => {
  const c = client();
  await signIn(c, EDITOR);
  const note = `Test note ${Date.now()}`;
  const r = await c.post('/admin/inquiries/1', { status: 'Contacted', owner: 'Unassigned', note });
  assert.equal(r.status, 303);
  const saved = await db('note').where('notetext', note).first('authorstaffid');
  const editor = await db('staffuser').where('email', EDITOR).first('staffid');
  assert.equal(saved.authorstaffid, editor.staffid, 'note credited to the signed-in Editor');
  const noteAudit = await db('auditlog').where({ auditaction: 'Create', audittable: 'NOTE' }).orderBy('auditlogid', 'desc').first();
  assert.equal(noteAudit.staffid, editor.staffid, 'note is in the audit log');
  assert.match(noteAudit.auditrecord, / on inquiry 1$/);
  assert.ok(!noteAudit.auditrecord.includes(note), 'note text is not copied into the log');
  await db('note').where('notetext', note).del();
  assert.equal((await c.get('/admin/inquiries.csv')).status, 403);
  assert.equal((await c.get('/admin/staff')).status, 403);
  assert.equal((await c.get('/admin/audit')).status, 403, 'only Admins see the audit log');
});

test('inquiry status and owner changes are audited; Admins can read and filter the log', async () => {
  const c = client();
  await signIn(c, ADMIN);
  const admin = await db('staffuser').where('email', ADMIN).first('staffid');
  const before = await db('inquiry as i').join('inquirystatus as s', 's.inquirystatusid', 'i.inquirystatusid')
    .where('i.inquiryid', 2).first('s.inquirystatus', 'i.ownerstaffid');
  const target = before.inquirystatus === 'Contacted' ? 'In conversation' : 'Contacted';
  assert.equal((await c.post('/admin/inquiries/2', { status: target, owner: 'Grace T.' })).status, 303);
  const rows = await db('auditlog').where({ staffid: admin.staffid, audittable: 'INQUIRY' }).orderBy('auditlogid', 'desc').limit(2);
  const records = rows.map((r) => r.auditrecord);
  assert.ok(records.includes(`2 status ${before.inquirystatus} to ${target}`), `status change logged (${records})`);
  if (before.ownerstaffid !== admin.staffid) assert.ok(records.includes('2 owner to Grace T.'), 'owner change logged');

  const page = await c.get('/admin/audit');
  assert.equal(page.status, 200);
  assert.match(page.text, /href="\/admin\/audit"/, 'Audit log link in the nav');
  assert.ok(page.text.includes(`2 status ${before.inquirystatus} to ${target}`));
  const filtered = await c.get('/admin/audit?action=Export');
  assert.equal(filtered.status, 200);
  assert.ok(!filtered.text.includes(`2 status ${before.inquirystatus} to ${target}`), 'action filter applies');
  assert.equal((await c.get('/admin/audit?action=DROP%20TABLE&staff=abc&page=-5')).status, 200, 'bad filters are ignored');

  // Put the sample inquiry back the way it was.
  await db('inquiry').where('inquiryid', 2).update({
    inquirystatusid: (await db('inquirystatus').where('inquirystatus', before.inquirystatus).first('inquirystatusid')).inquirystatusid,
    ownerstaffid: before.ownerstaffid,
  });
});

test('Admin can export (audited) and reset someone’s MFA', async () => {
  const c = client();
  await signIn(c, ADMIN);
  const csv = await c.get('/admin/inquiries.csv');
  assert.equal(csv.status, 200);
  assert.match(csv.text, /^InquiryID,/);
  const exp = await db('auditlog').where('auditaction', 'Export').orderBy('auditlogid', 'desc').first();
  assert.equal(exp.staffid, (await db('staffuser').where('email', ADMIN).first('staffid')).staffid);

  const viewer = await db('staffuser').where('email', VIEWER).first('staffid', 'mfaenabled');
  assert.equal(viewer.mfaenabled, true, 'viewer set up MFA in an earlier test');
  assert.equal((await c.get('/admin/staff')).status, 200);
  assert.equal((await c.post(`/admin/staff/${viewer.staffid}/reset-mfa`)).status, 303);
  assert.equal((await db('staffuser').where('staffid', viewer.staffid).first('mfaenabled')).mfaenabled, false);
  assert.equal((await client().post('/admin/login', { email: VIEWER, password: PASSWORD })).location, '/admin/login/setup');
});

test('sign-out ends the session; GET /admin/logout does nothing', async () => {
  const c = client();
  await signIn(c, ADMIN);
  const old = c.jar.get('srca.sid');
  assert.equal((await c.get('/admin/logout')).location, '/admin', 'GET cannot sign you out');
  assert.equal((await c.get('/admin')).status, 200);
  const out = await c.post('/admin/logout');
  assert.equal(out.location, '/admin/login?signedout=1');
  assert.equal((await c.get('/admin')).status, 303);
  const replay = client();
  replay.jar.set('srca.sid', old);
  assert.equal((await replay.get('/admin')).status, 303, 'old cookie no longer works');
});

test('deactivating an account signs that person out on their next request', async () => {
  const c = client();
  await signIn(c, EDITOR);
  await db('staffuser').where('email', EDITOR).update({ active: false });
  assert.equal((await c.get('/admin')).status, 303);
  assert.equal((await client().post('/admin/login', { email: EDITOR, password: 'wrong-password' })).status, 401, 'wrong password: generic error');
  const r = await client().post('/admin/login', { email: EDITOR, password: PASSWORD });
  assert.equal(r.status, 403, 'only someone with the right password learns the account is switched off');
  assert.ok(r.text.includes('switched off'));
  await db('staffuser').where('email', EDITOR).update({ active: true });
});

test('repeated wrong passwords are rate limited', async () => {
  const email = 'ratelimit-test@srca.org';
  for (let i = 0; i < 10; i += 1) assert.equal((await client().post('/admin/login', { email, password: 'nope' })).status, 401);
  const blocked = await client().post('/admin/login', { email, password: 'nope' });
  assert.equal(blocked.status, 429);
  assert.ok(blocked.text.includes('Too many sign-in attempts'));
});

// ---- Field app (JSON API) -------------------------------------------------------
async function fieldLogin(c, email, code) {
  const res = await fetch(`${base}/api/field/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: PASSWORD, code }),
  });
  for (const sc of res.headers.getSetCookie()) { const [pair] = sc.split(';'); const i = pair.indexOf('='); c.jar.set(pair.slice(0, i), pair.slice(i + 1)); }
  return { status: res.status, body: await res.json() };
}
const nowCode = (secret) => totp.codeAt(secret, Math.floor(Date.now() / 30000));

test('field sync API needs a signed-in field worker; entries are credited to them', async () => {
  const anon = await fetch(`${base}/api/field/entries`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
  assert.equal(anon.status, 401);
  assert.equal((await fetch(`${base}/api/field/me`)).status, 401);

  const FIELD = 'psade@srca.org'; // Viewer with CanSubmitFieldEntries
  const c = client();
  const first = await fieldLogin(c, FIELD, '000000');
  assert.equal(first.status, 403);
  assert.equal(first.body.setup, true, 'first-timers are sent to set up MFA in the portal');

  await signIn(client(), FIELD); // sets up MFA through the portal
  const { mfasecret } = await db('staffuser').where('email', FIELD).first('mfasecret');
  assert.equal((await fieldLogin(client(), FIELD, '000000')).status, 401, 'wrong code refused');
  const ok = await fieldLogin(c, FIELD, nowCode(mfasecret));
  assert.equal(ok.status, 200);
  assert.equal(ok.body.name, 'Peter Sade');

  const me = await c.get('/api/field/me');
  assert.equal(me.status, 200);
  const project = { id: 1 }; // PROJECT 1 in srca_populate.sql
  const entry = await fetch(`${base}/api/field/entries`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: `srca.sid=${c.jar.get('srca.sid')}` },
    body: JSON.stringify({ deviceEntryId: `test-${Date.now()}-abcdef`, projectId: project.id, entryType: 'Visit', entryDate: '2026-12-01', recordedBy: 'Someone Else' }),
  });
  const saved = await entry.json();
  assert.ok([200, 201].includes(entry.status), JSON.stringify(saved));
  const row = await db('fieldentry').where('fieldentryid', saved.id).first('recordedbystaffid');
  assert.equal(row.recordedbystaffid, (await db('staffuser').where('email', FIELD).first('staffid')).staffid, 'credited to the signed-in person, not the phone');
});

test('staff without CanSubmitFieldEntries cannot use the field app', async () => {
  const c = client();
  await signIn(c, EDITOR); // Emily: CanSubmitFieldEntries = FALSE
  const { mfasecret } = await db('staffuser').where('email', EDITOR).first('mfasecret');
  const r = await fieldLogin(client(), EDITOR, nowCode(mfasecret));
  assert.equal(r.status, 403);
  assert.equal((await c.get('/api/field/me')).status, 403, 'portal session alone does not unlock field sync');
});

// ---- Staff management (Admin) ---------------------------------------------------
const NEW_PASSWORD = 'a long test passphrase 42';
const testEmail = (tag) => `test.staff.${Date.now()}.${tag}@example.org`;
const staffRow = (email) => db('staffuser as s').join('staffrole as r', 'r.roleid', 's.roleid').where('s.email', email)
  .first('s.staffid as id', 's.active', 'r.role', 's.cansubmitfieldentries', 's.passwordhash');
const lastAudit = (action) => db('auditlog').where('auditaction', action).orderBy('auditlogid', 'desc').first();

test('new staff request access; an Admin approves them and picks the role', async () => {
  const email = testEmail('request');
  const form = { first: 'Tess', last: 'Request', email, password: NEW_PASSWORD, confirm: NEW_PASSWORD };
  assert.equal((await client().get('/admin/request-access')).status, 200);
  assert.equal((await client().post('/admin/request-access', { ...form, confirm: 'different passphrase 42' })).status, 400, 'passwords must match');
  const sent = await client().post('/admin/request-access', form);
  assert.equal(sent.status, 200);
  assert.ok(sent.text.includes('An SR&amp;C admin will review your request'));
  const again = await client().post('/admin/request-access', { ...form, first: 'Someone', last: 'Else' });
  assert.ok(again.text.includes('will review your request'), 'same reply for an email that already exists');
  assert.equal((await db('staffuser').where('email', email).count({ n: '*' }).first()).n, '1', 'no duplicate account');
  const pending = await staffRow(email);
  assert.equal(pending.active, false);
  assert.equal(pending.role, 'Viewer', 'requests start with the least access');

  const waiting = await client().post('/admin/login', { email, password: NEW_PASSWORD });
  assert.equal(waiting.status, 403);
  assert.ok(waiting.text.includes('waiting for an SR&amp;C admin to approve'));
  const strangers = await client().post('/admin/login', { email, password: 'wrong-password' });
  assert.ok(strangers.text.includes(GENERIC), 'a wrong password never reveals the request exists');

  const admin = client();
  await signIn(admin, ADMIN);
  const page = await admin.get('/admin/staff');
  assert.ok(page.text.includes('Waiting for approval'));
  assert.match(page.text, /class="nav-count">\d+/, 'badge on the Staff tab');
  const ok = await admin.post(`/admin/staff/${pending.id}/approve`, { role: 'Editor', canSubmitField: 'on' });
  assert.equal(ok.location, '/admin/staff');
  assert.ok((await admin.get('/admin/staff')).text.includes('Approved Tess Request as Editor'), 'confirmation shown once');
  const approved = await staffRow(email);
  assert.equal(approved.active, true);
  assert.equal(approved.role, 'Editor');
  assert.equal(approved.cansubmitfieldentries, true);
  assert.equal((await lastAudit('Approve')).auditrecord, `${pending.id} ${email} as Editor`);

  const person = client();
  assert.equal((await signIn(person, email, null, NEW_PASSWORD)).location, '/admin', 'approved person signs in with MFA');
  assert.match((await person.get('/admin')).text, /Tess Request<\/a> \(Editor\)/);
});

test('Admin can decline a request (deleted and audited); the honeypot catches bots', async () => {
  const email = testEmail('decline');
  await client().post('/admin/request-access', { first: 'Dee', last: 'Cline', email, password: NEW_PASSWORD, confirm: NEW_PASSWORD });
  const bot = testEmail('bot');
  await client().post('/admin/request-access', { first: 'Bot', last: 'Bot', email: bot, password: NEW_PASSWORD, confirm: NEW_PASSWORD, website: 'http://spam.example' });
  assert.equal(await staffRow(bot), undefined, 'honeypot submissions are dropped');

  const { id } = await staffRow(email);
  const admin = client();
  await signIn(admin, ADMIN);
  assert.equal((await admin.post(`/admin/staff/${id}/decline`)).location, '/admin/staff');
  assert.equal(await staffRow(email), undefined);
  assert.equal((await lastAudit('Reject')).auditrecord, `${id} ${email} request declined`);
});

test('Admin changes roles (applies on the next click) but never their own', async () => {
  const admin = client();
  await signIn(admin, ADMIN);
  const email = testEmail('role');
  const created = await admin.post('/admin/staff', { first: 'Rho', last: 'Lechange', email, role: 'Editor', password: NEW_PASSWORD });
  assert.equal(created.status, 303);
  const { id } = await staffRow(email);
  assert.equal(created.location, `/admin/staff/${id}`);
  assert.equal((await lastAudit('Create')).auditrecord, `${id} ${email} as Editor`);
  const manage = await admin.get(`/admin/staff/${id}`);
  assert.equal(manage.status, 200);
  assert.ok(manage.text.includes('can now sign in') && manage.text.includes('Remove access'));
  assert.ok(!(await admin.get(`/admin/staff/${(await staffRow(ADMIN)).id}`)).text.includes('Remove access'), 'no remove button on your own page');

  const person = client();
  await signIn(person, email, null, NEW_PASSWORD);
  assert.equal((await person.post('/admin/inquiries/1', { status: 'Contacted', owner: 'Unassigned' })).status, 303, 'Editor can work the CRM');

  const base = { first: 'Rho', last: 'Lechange', email };
  assert.equal((await admin.post(`/admin/staff/${id}`, { ...base, role: 'Viewer' })).status, 303);
  assert.equal((await staffRow(email)).role, 'Viewer');
  assert.equal((await person.post('/admin/inquiries/1', { status: 'Contacted', owner: 'Unassigned' })).status, 403, 'demoted straight away');
  assert.equal((await lastAudit('Update')).auditrecord, `${id} role Editor to Viewer`);
  assert.equal((await admin.post(`/admin/staff/${id}`, { ...base, role: 'Boss' })).status, 400, 'only the three roles');

  const grace = await staffRow(ADMIN);
  const self = await admin.post(`/admin/staff/${grace.id}`, { first: 'Grace', last: 'Tuhaika', email: ADMIN, role: 'Viewer' });
  assert.equal(self.status, 400);
  assert.ok(self.text.includes('can’t change your own role'));
  assert.equal((await staffRow(ADMIN)).role, 'Admin');
  const dup = await admin.post(`/admin/staff/${id}`, { ...base, email: EDITOR, role: 'Viewer' });
  assert.equal(dup.status, 400, 'emails stay unique');

  // Only Admins manage staff.
  for (const who of [EDITOR, VIEWER]) {
    const c = client();
    await signIn(c, who);
    assert.equal((await c.get(`/admin/staff/${id}`)).status, 403);
    assert.equal((await c.post(`/admin/staff/${id}`, { ...base, role: 'Admin' })).status, 403);
    assert.equal((await c.post(`/admin/staff/${id}/remove`, { confirm: 'on' })).status, 403);
  }
  assert.equal((await staffRow(email)).role, 'Viewer');
});

test('removing someone signs them out; history is kept and they can be restored', async () => {
  const admin = client();
  await signIn(admin, ADMIN);
  const email = testEmail('remove');
  await admin.post('/admin/staff', { first: 'Remy', last: 'Moved', email, role: 'Editor', password: NEW_PASSWORD });
  const { id } = await staffRow(email);
  const person = client();
  await signIn(person, email, null, NEW_PASSWORD); // a Login audit row now points to them
  await db('inquiry').where('inquiryid', 1).update({ ownerstaffid: id });

  assert.equal((await admin.post(`/admin/staff/${id}/remove`, {})).location, `/admin/staff/${id}`, 'needs the confirm box');
  assert.equal((await staffRow(email)).active, true);
  const grace = await staffRow(ADMIN);
  await admin.post(`/admin/staff/${grace.id}/remove`, { confirm: 'on' });
  assert.equal((await staffRow(ADMIN)).active, true, 'cannot remove yourself');

  assert.equal((await admin.post(`/admin/staff/${id}/remove`, { confirm: 'on' })).location, '/admin/staff');
  const removed = await staffRow(email);
  assert.equal(removed.active, false, 'kept (they have history) but switched off');
  assert.ok(!/^\$2/.test(removed.passwordhash), 'password cleared');
  assert.equal((await db('inquiry').where('inquiryid', 1).first('ownerstaffid')).ownerstaffid, null, 'their open inquiry is unassigned');
  assert.match((await lastAudit('Delete')).auditrecord, new RegExp(`^${id} .+ deactivated, 1 inquiries unassigned$`));
  assert.equal((await person.get('/admin')).status, 303, 'signed out on their next click');
  const retry = await client().post('/admin/login', { email, password: NEW_PASSWORD });
  assert.equal(retry.status, 401);
  assert.ok(retry.text.includes(GENERIC));
  const list = await admin.get('/admin/staff');
  assert.ok(list.text.includes('Removed accounts (') && list.text.includes('Remy'));
  assert.ok(!/Waiting for approval[\s\S]*Remy[\s\S]*Staff \(/.test(list.text), 'removed people are not shown as requests');

  const restorePw = 'restored passphrase 2026';
  await admin.post(`/admin/staff/${id}/restore`, { role: 'Viewer', password: restorePw });
  assert.equal((await staffRow(email)).active, true);
  assert.equal((await signIn(client(), email, null, restorePw)).location, '/admin', 'can sign in again (and sets up MFA afresh)');

  // Someone with no history is deleted outright.
  const fresh = testEmail('fresh');
  await admin.post('/admin/staff', { first: 'Fresh', last: 'Start', email: fresh, role: 'Viewer', password: NEW_PASSWORD });
  await admin.post(`/admin/staff/${(await staffRow(fresh)).id}/remove`, { confirm: 'on' });
  assert.equal(await staffRow(fresh), undefined);
});

test('passwords: Admin sets a temporary one; anyone can change their own', async () => {
  const admin = client();
  await signIn(admin, ADMIN);
  const email = testEmail('password');
  await admin.post('/admin/staff', { first: 'Pat', last: 'Word', email, role: 'Viewer', password: NEW_PASSWORD });
  const { id } = await staffRow(email);
  const short = await admin.post('/admin/staff', { first: 'Too', last: 'Short', email: testEmail('short'), role: 'Viewer', password: 'short' });
  assert.equal(short.status, 400);
  assert.ok(short.text.includes('at least 12 characters'));

  const temp = 'temporary passphrase 77';
  await admin.post(`/admin/staff/${id}/password`, { password: temp });
  assert.equal((await client().post('/admin/login', { email, password: NEW_PASSWORD })).status, 401, 'old password stops working');
  const person = client();
  await signIn(person, email, null, temp);

  assert.equal((await person.get('/admin/account')).status, 200);
  const bad = await person.post('/admin/account/password', { current: 'nope nope nope', password: 'my own passphrase 99', confirm: 'my own passphrase 99' });
  assert.equal(bad.status, 400);
  assert.equal((await person.post('/admin/account/password', { current: temp, password: 'my own passphrase 99', confirm: 'my own passphrase 99' })).location, '/admin/account');
  assert.equal((await client().post('/admin/login', { email, password: 'my own passphrase 99' })).status, 303);
});
