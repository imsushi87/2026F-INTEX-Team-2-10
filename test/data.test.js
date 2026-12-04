/**
 * test/data.test.js — university applications and the Data screens (/admin/data).
 * Runs against your LOCAL database, like content.test.js, and deletes what it creates.
 */
const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../app');
const db = require('../services/db');
const groups = require('../data/data-tables');
const { STAFF, makeClient, signIn, follow, saveStaff } = require('./helpers');

let server;
let base;
let restoreStaff;
const client = () => makeClient(base);
const tag = `Test ${Date.now()}`;
const form = {
  teamName: `${tag} team`, university: `${tag} University`, program: 'Engineering', leadFirst: 'Ana', leadLast: 'Lee',
  email: 'Ana.Lee@example.org', teamSize: '4', proposal: 'We would build a low-cost sensor that texts the tank level every day.', consent: 'yes',
};

test.before(async () => {
  restoreStaff = await saveStaff();
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});
test.after(async () => {
  const teams = await db('team').where('teamname', 'like', `${tag}%`).pluck('teamid');
  await db('application').whereIn('teamid', teams).del();
  await db('team').whereIn('teamid', teams).del();
  await db('organization').where('orgname', 'like', `${tag}%`).del();
  await db('contact').where('email', 'like', 'data-test-%').del();
  await db('country').where('country', 'like', `${tag}%`).del();
  await restoreStaff();
  await new Promise((resolve) => server.close(resolve));
  await db.destroy();
  setTimeout(() => process.exit(process.exitCode || 0), 100).unref();
});

test('a university team applies for an open project; mistakes keep their answers', async () => {
  const c = client();
  assert.match((await c.get('/university-projects')).text, /\/university-projects\/2\/apply/);
  assert.equal((await c.get('/university-projects/2/apply')).status, 200);
  for (const id of ['1', '999', 'abc']) assert.equal((await c.get(`/university-projects/${id}/apply`)).status, 404, `project ${id} is not open`);

  const bad = await c.post('/university-projects/2/apply', { ...form, email: 'nope', consent: '' });
  assert.equal(bad.status, 422);
  assert.match(bad.text, /Please fix 2 things/);
  assert.ok(bad.text.includes(form.proposal), 'answers kept');

  const ok = await c.post('/university-projects/2/apply', form);
  assert.equal(ok.location, '/university-projects/thanks');
  assert.match((await c.get(ok.location)).text, /Your application was sent/);
  const row = await db('application as a').join('team as t', 't.teamid', 'a.teamid').join('organization as o', 'o.orgid', 't.universityorgid')
    .join('applicationstatus as s', 's.applicationstatusid', 'a.applicationstatusid').where('t.teamname', form.teamName).first();
  assert.equal(row.applicationstatus, 'Submitted');
  assert.equal(row.orgname, form.university);

  assert.match((await c.post('/university-projects/2/apply', form)).text, /already applied/);
  assert.match((await c.post('/university-projects/2/apply', { ...form, email: 'someone@example.org' })).text, /already uses this name/);
  assert.equal(Number((await db('application as a').join('team as t', 't.teamid', 'a.teamid').where('t.teamname', form.teamName).count('* as n').first()).n), 1);
  assert.equal((await c.post('/university-projects/2/apply', { ...form, website: 'spam', teamName: `${tag} bot` })).status, 303);
  assert.equal(await db('team').where('teamname', `${tag} bot`).first(), undefined, 'honeypot: nothing saved');
});

test('every table has a working screen, and protected tables stay protected', async () => {
  const admin = client();
  await signIn(admin, STAFF.ADMIN);
  const home = await admin.get('/admin/data');
  assert.equal(home.status, 200);
  const inDb = (await db.raw("SELECT table_name AS t FROM information_schema.tables WHERE table_schema = current_schema() AND table_type = 'BASE TABLE'")).rows.map((r) => r.t);
  const listed = Object.assign({}, ...groups.map((g) => g.tables));
  assert.deepEqual(inDb.filter((t) => t !== 'session' && !listed[t]), [], 'no table is missing from the Data screens');

  for (const [name, t] of Object.entries(listed)) {
    const page = await admin.get(`/admin/data/${name}`);
    if (t.mode === 'own') {
      assert.equal(page.status, 404, `${name} is only managed on its own screen`);
      assert.equal((await admin.get(t.href)).status, 200, t.href);
      continue;
    }
    assert.equal(page.status, 200, name);
    const first = new RegExp(`/admin/data/${name}/(\\d+)`).exec(page.text);
    if (first) assert.equal((await admin.get(first[0])).status, 200, first[0]);
    assert.equal((await admin.get(`/admin/data/${name}?q=a%25`)).status, 200, `${name} search`);
    assert.equal((await admin.get(`/admin/data/${name}/new`)).status, t.mode === 'edit' && !t.fixed ? 200 : 404, `${name}/new`);
  }
  for (const p of ['session', 'staffuser', 'constructor', '__proto__', 'contact/0', 'contact/abc']) assert.equal((await admin.get(`/admin/data/${p}`)).status, 404, p);
  assert.match((await admin.post('/admin/data/photoconsent/1', { consentfirst: 'X' })).text, /can’t be changed here/);
});

test('records are added, edited and deleted (audited); roles are enforced', async () => {
  const editor = client();
  await signIn(editor, STAFF.EDITOR);
  const email = `data-test-${Date.now()}@example.org`;
  const added = await editor.post('/admin/data/contact/new', { email: email.toUpperCase(), contactfirst: 'Ana' });
  assert.match((await follow(editor, added)).flash.text, /added/);
  const id = added.location.split('/').pop();
  assert.equal((await db('contact').where('contactid', id).first()).email, email);
  await editor.post(`/admin/data/contact/${id}`, { email, contactfirst: 'Anna' });
  assert.equal((await db('contact').where('contactid', id).first()).contactfirst, 'Anna');
  const dup = await editor.post('/admin/data/contact/new', { email });
  assert.equal(dup.status, 422);
  assert.match(dup.text, /already exists/);
  assert.equal((await editor.post(`/admin/data/contact/${id}/delete`, { confirm: 'yes' })).status, 403, 'Editors can’t delete');

  // A linked record is credited to the signed-in person, and blocks deleting its contact.
  const gift = await editor.post('/admin/data/donation/new', { contactid: id, amountusd: '50.25', datereceived: '2026-12-01', donationmethodid: '1' });
  const giftId = gift.location.split('/').pop();
  const saved = await db('donation as d').join('staffuser as s', 's.staffid', 'd.recordedbystaffid').where('donationid', giftId).first('s.email', 'd.amountusd');
  assert.deepEqual({ ...saved }, { email: STAFF.EDITOR, amountusd: 50.25 });
  assert.match((await editor.get(`/admin/data/donation/${giftId}`)).text, /value="2026-12-01"/, 'dates don’t shift');

  const admin = client();
  await signIn(admin, STAFF.ADMIN);
  assert.match((await follow(admin, await admin.post(`/admin/data/contact/${id}/delete`, {}))).flash.text, /Tick the box/);
  assert.match((await follow(admin, await admin.post(`/admin/data/contact/${id}/delete`, { confirm: 'yes' }))).flash.text, /Other records use this one/);
  await admin.post(`/admin/data/donation/${giftId}/delete`, { confirm: 'yes' });
  await admin.post(`/admin/data/contact/${id}/delete`, { confirm: 'yes' });
  assert.equal(await db('contact').where('contactid', id).first(), undefined);
  for (const auditaction of ['Create', 'Update', 'Delete']) assert.ok(await db('auditlog').where({ auditaction, audittable: 'CONTACT', auditrecord: id }).first(), auditaction);

  const viewer = client();
  await signIn(viewer, STAFF.VIEWER);
  assert.equal((await viewer.get('/admin/data/contact')).status, 403);
  assert.equal((await viewer.post('/admin/data/contact/new', { email })).status, 403);
});

test('scores follow the rubric; values the website relies on are locked; new dropdown values reach the form', async () => {
  const admin = client();
  await signIn(admin, STAFF.ADMIN);
  const tooHigh = await admin.post('/admin/data/applicationscore/new', { applicationid: '3', criterionid: '1', score: '21' });
  assert.match(tooHigh.text, /between 0 and 20/);

  const usa = await db('country').where('country', 'United States').first();
  await admin.post(`/admin/data/country/${usa.countryid}`, { country: 'USA' });
  assert.ok(await db('country').where('country', 'United States').first(), 'locked value not renamed');
  assert.match((await follow(admin, await admin.post(`/admin/data/country/${usa.countryid}/delete`, { confirm: 'yes' }))).flash.text, /relies on this value/);
  assert.equal((await admin.post('/admin/data/inquirystatus/new', { inquirystatus: 'Maybe' })).status, 404);

  const added = await admin.post('/admin/data/country/new', { country: `${tag} Land` });
  assert.match((await client().get('/get-involved')).text, new RegExp(`${tag} Land`));
  await admin.post(`${added.location}/delete`, { confirm: 'yes' });
  assert.doesNotMatch((await client().get('/get-involved')).text, new RegExp(`${tag} Land`));
});
