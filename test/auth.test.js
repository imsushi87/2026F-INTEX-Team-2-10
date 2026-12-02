/**
 * test/auth.test.js — staff sign-in, MFA, sessions and roles (APP-05/06/07).
 *
 *   npm test
 *
 * Runs the real app against your LOCAL database (needs `npm run seed:staff` first,
 * with DEMO_STAFF_PASSWORD in .env). It signs in as the sample staff, sets up MFA
 * for them, adds a test note and audit rows, then switches MFA back off so you can
 * still sign in by hand. Never point this at the AWS database.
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
async function signIn(c, email, next) {
  const step1 = await c.post('/admin/login', { email, password: PASSWORD, ...(next ? { next } : {}) });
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

test.before(async () => {
  assert.ok(PASSWORD, 'Set DEMO_STAFF_PASSWORD in .env and run `npm run seed:staff` first.');
  await db('staffuser').update({ mfaenabled: false, mfasecret: null, active: true });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => {
  await db('staffuser').update({ mfaenabled: false, mfasecret: null, active: true }); // leave accounts ready for manual sign-in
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
  assert.ok(dash.text.includes('Grace Tuhaika (Admin)'));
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
  await db('note').where('notetext', note).del();
  assert.equal((await c.get('/admin/inquiries.csv')).status, 403);
  assert.equal((await c.get('/admin/staff')).status, 403);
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
  const r = await client().post('/admin/login', { email: EDITOR, password: PASSWORD });
  assert.equal(r.status, 401, 'inactive accounts get the same generic error');
  assert.ok(r.text.includes(GENERIC));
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
  const project = require('../data/programs').projects[0];
  const entry = await fetch(`${base}/api/field/entries`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', cookie: `srca.sid=${c.jar.get('srca.sid')}` },
    body: JSON.stringify({ deviceEntryId: `test-${Date.now()}-abcdef`, projectId: project.id, entryType: 'Visit', entryDate: '2026-12-01', recordedBy: 'Someone Else' }),
  });
  const saved = await entry.json();
  assert.ok([200, 201].includes(entry.status), JSON.stringify(saved));
  assert.equal(require('../services/store').getFieldEntry(saved.id).recordedBy, 'Peter Sade', 'credited to the signed-in person, not the phone');
});

test('staff without CanSubmitFieldEntries cannot use the field app', async () => {
  const c = client();
  await signIn(c, EDITOR); // Emily: CanSubmitFieldEntries = FALSE
  const { mfasecret } = await db('staffuser').where('email', EDITOR).first('mfasecret');
  const r = await fieldLogin(client(), EDITOR, nowCode(mfasecret));
  assert.equal(r.status, 403);
  assert.equal((await c.get('/api/field/me')).status, 403, 'portal session alone does not unlock field sync');
});
