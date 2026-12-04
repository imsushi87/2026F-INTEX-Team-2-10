/**
 * test/content.test.js — field entries, site content, stories and consent in PostgreSQL.
 *
 *   npm test
 *
 * Runs the real app against your LOCAL database (same setup as auth.test.js). Everything
 * it creates is deleted afterwards and the sample rows it edits are put back, so your
 * local site looks the same after the tests. Never point this at the AWS database.
 */
const fs = require('fs');
const path = require('path');
const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../app');
const db = require('../services/db');
const { UPLOAD_DIR } = require('../services/field-entries');
const { PASSWORD, STAFF, nowCode, makeClient, signIn, follow, saveStaff } = require('./helpers');

let server;
let base;
let restoreStaff;
const before = {};
const client = () => makeClient(base);
const today = new Date().toISOString().slice(0, 10);
const deviceId = (tag) => `test-${Date.now()}-${tag}`;
const JPEG = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(300, 7)]);

async function fieldSession() {
  await signIn(client(), STAFF.FIELD); // MFA set up through the portal first
  const { mfasecret } = await db('staffuser').where('email', STAFF.FIELD).first('mfasecret');
  const c = client();
  const r = await c.postJson('/api/field/login', { email: STAFF.FIELD, password: PASSWORD, code: nowCode(mfasecret) });
  assert.equal(r.status, 200);
  return c;
}

test.before(async () => {
  assert.ok(PASSWORD, 'Set DEMO_STAFF_PASSWORD in .env and run `npm run seed:staff` first.');
  restoreStaff = await saveStaff();
  for (const [t, id] of [['pagecontent', 'pagecontentid'], ['story', 'storyid'], ['storyconsent', 'storyconsentid'], ['project', 'projectid']]) {
    before[t] = (await db(t).max({ m: id }).first()).m || 0;
  }
  before.business1 = await db('business').where('businessid', 1).first();
  before.business2 = await db('business').where('businessid', 2).first();
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  // Delete what the tests made; put back what they changed.
  const entries = await db('fieldentry').where('deviceentryid', 'like', 'test-%').pluck('fieldentryid');
  const photos = await db('entryphoto').whereIn('fieldentryid', entries).pluck('photoid');
  await db('storyphoto').whereIn('photoid', photos).del();
  await db('storyphoto').where('storyid', '>', before.story).del();
  await db('storyconsent').where('storyid', '>', before.story).del();
  await db('story').where('storyid', '>', before.story).del();
  await db('photoconsent').whereIn('photoid', photos).del();
  await db('entrymetric').whereIn('fieldentryid', entries).del();
  await db('entryphoto').whereIn('fieldentryid', entries).del();
  await db('photo').whereIn('photoid', photos).del();
  await db('fieldentry').whereIn('fieldentryid', entries).del();
  await db('pagecontent').where('pagecontentid', '>', before.pagecontent).del();
  await db('project').where('projectid', '>', before.project).del();
  await db('business').where('businessid', 1).update(before.business1);
  await db('business').where('businessid', 2).update(before.business2);
  fs.readdirSync(UPLOAD_DIR).filter((f) => f.startsWith('test-')).forEach((f) => fs.unlinkSync(path.join(UPLOAD_DIR, f)));
  await restoreStaff();
  await new Promise((resolve) => server.close(resolve));
  await db.destroy();
  setTimeout(() => process.exit(process.exitCode || 0), 100).unref();
});

test('field entries sync into the database once, even when the phone retries', async () => {
  const phone = await fieldSession();
  const id = deviceId('sync');
  const entry = {
    deviceEntryId: id, version: 1, projectId: 1, entryType: 'Visit', entryDate: today, createdOnDevice: new Date().toISOString(),
    latitude: -9.43, longitude: 159.94, note: 'Test visit', metrics: [{ metricTypeId: 1, value: 7 }],
    photo: { caption: 'Test tank', altText: 'A test water tank' },
    consents: [{ consentFirst: 'Ana', consentLast: 'Test', isMinor: true, guardianFirst: 'Joe', guardianLast: 'Test', consentMethod: 'Written', consentDate: today }],
  };
  const noGuardian = await phone.postJson('/api/field/entries', { ...entry, deviceEntryId: deviceId('noguardian'), consents: [{ ...entry.consents[0], guardianFirst: '' }] });
  assert.equal(noGuardian.status, 422, 'a child in a photo needs a guardian');

  const first = await phone.postJson('/api/field/entries', entry);
  assert.equal(first.status, 201);
  assert.equal(first.json.status, 'created');
  const again = await phone.postJson('/api/field/entries', entry);
  assert.equal(again.json.status, 'duplicate', 'a retried send does not duplicate');
  assert.equal((await db('fieldentry').where('deviceentryid', id).count({ n: '*' }).first()).n, '1');

  const row = await db('fieldentry as fe').join('reviewstatus as rs', 'rs.reviewstatusid', 'fe.reviewstatusid').where('fe.deviceentryid', id)
    .first('fe.fieldentryid', 'rs.reviewstatus', 'fe.recordedbystaffid', 'fe.version');
  assert.equal(row.reviewstatus, 'Pending');
  assert.equal(row.recordedbystaffid, (await db('staffuser').where('email', STAFF.FIELD).first('staffid')).staffid);
  assert.equal((await db('entrymetric').where('fieldentryid', row.fieldentryid).first('metricvalue')).metricvalue, 7);
  const photo = await db('entryphoto as ep').join('photo as p', 'p.photoid', 'ep.photoid').where('ep.fieldentryid', row.fieldentryid).first('p.photoid', 'p.uploadstatus', 'p.photofile');
  assert.equal(photo.uploadstatus, 'Pending');
  const consent = await db('photoconsent').where('photoid', photo.photoid).first();
  assert.equal(consent.isminor, true);
  assert.equal(consent.guardianfirst, 'Joe');

  const edit = await phone.postJson('/api/field/entries', { ...entry, version: 2, baseVersion: 1, note: 'Edited on phone', metrics: [{ metricTypeId: 1, value: 8 }] });
  assert.equal(edit.json.status, 'updated');
  assert.equal((await db('entrymetric').where('fieldentryid', row.fieldentryid).first('metricvalue')).metricvalue, 8);

  assert.equal((await phone.postJpeg(`/api/field/entries/${id}/photo`, JPEG)).status, 200);
  assert.equal((await db('photo').where('photoid', photo.photoid).first('uploadstatus')).uploadstatus, 'Uploaded');
  assert.ok(fs.existsSync(path.join(UPLOAD_DIR, photo.photofile)));
  assert.equal((await phone.postJpeg(`/api/field/entries/${deviceId('nobody')}/photo`, JPEG)).status, 404);
});

test('each entry type gets what it needs, and a rejected entry says what to fix in plain words', async () => {
  const phone = await fieldSession();
  const base = { version: 1, entryDate: today, createdOnDevice: new Date().toISOString(), note: '' };
  const send = (tag, body) => phone.postJson('/api/field/entries', { ...base, deviceEntryId: deviceId(tag), ...body });

  const bizOnProject = await send('bizproj', { projectId: 1, entryType: 'Business metrics', metrics: [{ metricTypeId: 3, value: 4 }] });
  assert.equal(bizOnProject.status, 422, 'business metrics belong to a business');
  assert.deepEqual(bizOnProject.json.errors, ['businessOnly']);
  assert.match(bizOnProject.json.message, /must be for a business/);

  const noNumbers = await send('nonum', { businessId: 1, entryType: 'Business metrics', metrics: [] });
  assert.equal(noNumbers.status, 422);
  assert.match(noNumbers.json.message, /at least one number/);
  assert.equal((await send('ppl0', { projectId: 1, entryType: 'People served', metrics: [] })).status, 422, 'people served needs a number');
  assert.equal((await send('ppl1', { projectId: 1, entryType: 'People served', metrics: [{ metricTypeId: 2, value: 12 }] })).status, 201);
  assert.equal((await send('pplbiz', { businessId: 1, entryType: 'People served', metrics: [{ metricTypeId: 1, value: 3 }] })).status, 201, 'people served can be at a business');

  assert.equal((await send('story0', { projectId: 1, entryType: 'Story', note: 'Too short' })).status, 422, 'a story needs words');
  assert.equal((await send('story1', { businessId: 2, entryType: 'Story', note: 'Mary opened her stall and now employs two cousins.' })).status, 201, 'stories need no photo');
  assert.equal((await send('visit', { projectId: 1, entryType: 'Visit' })).status, 201, 'a visit can be just a check-in');
});

test('Editors approve entries (audited); approved results reach the public site; phone edits after review become a conflict', async () => {
  const phone = await fieldSession();
  const id = deviceId('review');
  const entry = {
    deviceEntryId: id, version: 1, businessId: 1, entryType: 'Business metrics', entryDate: today, createdOnDevice: new Date().toISOString(),
    latitude: -9.44, longitude: 159.96, metrics: [{ metricTypeId: 3, value: 9 }, { metricTypeId: 5, value: 4200 }],
    note: 'Private field note for review',
    photo: { caption: 'Test café', altText: 'Test café counter' }, consents: [{ consentFirst: 'Lu', consentLast: 'Test', consentMethod: 'Verbal', consentDate: today }],
  };
  await phone.postJson('/api/field/entries', entry);
  await phone.postJpeg(`/api/field/entries/${id}/photo`, JPEG);
  const { fieldentryid: entryId } = await db('fieldentry').where('deviceentryid', id).first('fieldentryid');
  const pendingHome = await client().get('/');
  assert.equal(pendingHome.status, 200);
  assert.doesNotMatch(pendingHome.text, /class="stat-value">9<\/strong>\s*<span class="stat-label">employees at SR&amp;C businesses/, 'a pending headcount stays off the homepage');

  const viewer = client();
  await signIn(viewer, STAFF.VIEWER);
  assert.equal((await viewer.post(`/admin/field-entries/${entryId}`, { decision: 'approved' })).status, 403);

  const editor = client();
  await signIn(editor, STAFF.EDITOR);
  const list = await editor.get(`/admin/field-entries?tab=pending&id=${entryId}`);
  assert.ok(list.text.includes('Test café counter') && list.text.includes('Rise Café'));
  const ok = await follow(editor, await editor.post(`/admin/field-entries/${entryId}`, { decision: 'approved' }));
  assert.equal(ok.flash.type, 'success');
  const twice = await follow(editor, await editor.post(`/admin/field-entries/${entryId}`, { decision: 'rejected' }));
  assert.match(twice.flash.text, /already reviewed/);
  const audit = await db('auditlog').where({ auditaction: 'Approve', audittable: 'FIELDENTRY', auditrecord: String(entryId) }).first();
  assert.ok(audit, 'approval audited');

  const work = await client().get('/our-work');
  assert.match(work.text, /<dd>9<\/dd>/, 'people employed from the latest approved entry');
  assert.match(work.text, /SI\$4,200 \(about US\$\d+\)/, 'revenue in SBD with a USD estimate');
  const home = await client().get('/');
  assert.equal(home.status, 200);
  assert.match(home.text, /class="stat-value">9<\/strong>\s*<span class="stat-label">employees at SR&amp;C businesses<\/span>\s*<span class="stat-date">Approved through <time datetime="\d{4}-\d{2}-\d{2}"/, 'approved headcount and its review date reach the homepage');
  const map = await client().get('/impact-map');
  assert.ok(map.text.includes(`/uploads/field/${id}-1.jpg`), 'consented photo on the map');
  const profile = await client().get('/impact-map/business-1');
  assert.equal(profile.status, 200);
  assert.match(profile.text, /<dt>Employees<\/dt><dd>9<\/dd>/);
  assert.doesNotMatch(profile.text, /Private field note for review/);
  assert.ok(profile.text.includes(`/uploads/field/${id}-1.jpg`), 'consented photo on the location page');

  // Someone pictured withdraws consent: the photo comes off the public site; the row stays.
  const consent = await db('photoconsent as pc').join('entryphoto as ep', 'ep.photoid', 'pc.photoid').where('ep.fieldentryid', entryId).first('pc.photoconsentid');
  assert.equal((await viewer.post(`/admin/consent/photo/${consent.photoconsentid}/withdraw`)).status, 403);
  await editor.post(`/admin/consent/photo/${consent.photoconsentid}/withdraw`, { back: `/admin/field-entries?id=${entryId}` });
  assert.equal((await db('photoconsent').where('photoconsentid', consent.photoconsentid).first('withdrawn')).withdrawn, true);
  assert.ok(!(await client().get('/impact-map')).text.includes(`/uploads/field/${id}-1.jpg`), 'photo hidden after withdrawal');
  assert.ok(!(await client().get('/impact-map/business-1')).text.includes(`/uploads/field/${id}-1.jpg`), 'photo removed from location page after withdrawal');

  // The phone edits the entry after it was approved: nothing is overwritten; staff choose.
  const late = await phone.postJson('/api/field/entries', { ...entry, version: 2, baseVersion: 1, metrics: [{ metricTypeId: 3, value: 10 }] });
  assert.equal(late.json.status, 'conflict');
  assert.equal((await db('entrymetric').where({ fieldentryid: entryId, metrictypeid: 3 }).first('metricvalue')).metricvalue, 9);
  assert.ok((await editor.get(`/admin/field-entries?tab=approved&id=${entryId}`)).text.includes('Two versions of this entry'));
  await editor.post(`/admin/field-entries/${entryId}/conflict`, { keep: 'phone' });
  const after = await db('fieldentry').where('fieldentryid', entryId).first('version');
  assert.equal(after.version, 3, 'saved as Version + 1');
  assert.equal((await db('entrymetric').where({ fieldentryid: entryId, metrictypeid: 3 }).first('metricvalue')).metricvalue, 10);
});

test('page text: drafts stay private, publishing makes them live, history is kept', async () => {
  const editor = client();
  await signIn(editor, STAFF.EDITOR);
  const key = encodeURIComponent('Our work|Headline');
  const draftText = `Test draft headline ${Date.now()}`;
  const draft = await follow(editor, await editor.post(`/admin/content/Pages/${key}`, { content: draftText, action: 'draft' }));
  assert.match(draft.flash.text, /Draft saved as version \d+/);
  assert.ok(!(await client().get('/our-work')).text.includes(draftText), 'drafts are not public');

  const row = await db('pagecontent').where({ page: 'Our work', section: 'Headline', content: draftText }).first('version', 'status');
  assert.equal(row.status, 'Draft');
  await editor.post(`/admin/content/Pages/${key}`, { action: 'publish-version', version: row.version });
  assert.ok((await client().get('/our-work')).text.includes(draftText), 'published version is live');

  const newer = `Test published headline ${Date.now()}`;
  await editor.post(`/admin/content/Pages/${key}`, { content: newer, action: 'publish' });
  assert.ok((await client().get('/our-work')).text.includes(newer));
  await editor.post(`/admin/content/Pages/${key}`, { action: 'restore', version: row.version });
  const versions = await db('pagecontent').where({ page: 'Our work', section: 'Headline' }).orderBy('version').select('version', 'status', 'content');
  assert.equal(versions.at(-1).content, draftText, 'old version copied into a new draft');
  assert.equal(versions.at(-1).status, 'Draft');
  assert.ok((await client().get('/our-work')).text.includes(newer), 'restoring makes a draft; the live text is unchanged');
  assert.ok(await db('auditlog').where({ auditaction: 'Publish', audittable: 'PAGECONTENT' }).first());

  const viewer = client();
  await signIn(viewer, STAFF.VIEWER);
  assert.equal((await viewer.post(`/admin/content/Pages/${key}`, { content: 'nope', action: 'publish' })).status, 403);
  assert.ok((await viewer.get(`/admin/content?tab=Pages&edit=${key}`)).text.includes('View only'));
});

test('stories need consent to be published, and withdrawing consent takes them down', async () => {
  const editor = client();
  await signIn(editor, STAFF.EDITOR);
  const title = `Test story ${Date.now()}`;
  const created = await follow(editor, await editor.post('/admin/content/Stories/new', { title, body: 'A test story.\n\nSecond paragraph.', target: 'project:2' }));
  assert.match(created.flash.text, /draft/);
  const { storyid: id } = await db('story').where('storytitle', title).first('storyid');

  const blocked = await follow(editor, await editor.post(`/admin/content/Stories/${id}`, { title, body: 'A test story.', target: 'project:2', status: 'Published' }));
  assert.equal(blocked.flash.type, 'error');
  assert.match(blocked.flash.text, /consent/);
  assert.equal((await db('story').where('storyid', id).first('storystatus')).storystatus, 'Draft');

  const child = await follow(editor, await editor.post(`/admin/content/Stories/${id}/consent`, {
    consentFirst: 'Kid', consentLast: 'Test', isMinor: 'on', consentMethod: 'Written', consentDate: today,
  }));
  assert.match(child.flash.text, /guardian/);
  await editor.post(`/admin/content/Stories/${id}/consent`, {
    consentFirst: 'Kid', consentLast: 'Test', isMinor: 'on', guardianFirst: 'Mum', guardianLast: 'Test', consentMethod: 'Written', consentDate: today,
  });
  const published = await follow(editor, await editor.post(`/admin/content/Stories/${id}`, { title, body: 'A test story.\n\nSecond paragraph.', target: 'project:2', status: 'Published' }));
  assert.equal(published.flash.type, 'success');
  const page = await client().get('/our-work');
  assert.ok(page.text.includes(title) && page.text.includes('Second paragraph.'), 'published story on Our Work');

  const consent = await db('storyconsent').where('storyid', id).first('storyconsentid');
  await editor.post(`/admin/content/Stories/${id}/consent/${consent.storyconsentid}/withdraw`);
  const row = await db('story').where('storyid', id).first('storystatus');
  assert.equal(row.storystatus, 'Withdrawn');
  assert.equal((await db('storyconsent').where('storyconsentid', consent.storyconsentid).first('withdrawn')).withdrawn, true, 'row kept, marked withdrawn');
  assert.ok(!(await client().get('/our-work')).text.includes(title), 'off the public site');
  const again = await follow(editor, await editor.post(`/admin/content/Stories/${id}`, { title, body: 'A test story.', target: 'project:2', status: 'Published' }));
  assert.match(again.flash.text, /withdrawn consent/);
});

test('projects and businesses are edited (and added) without a developer', async () => {
  const editor = client();
  await signIn(editor, STAFF.EDITOR);
  const desc = `Test description ${Date.now()}`;
  const b = before.business1;
  await editor.post('/admin/content/Businesses/1', {
    name: b.businessname, description: desc, statusOrStage: 'Growing', locationId: b.locationid, startDate: '2026-10-01', endDate: '2027-03-31',
  });
  const work = await client().get('/our-work');
  assert.ok(work.text.includes(desc), 'new description on the public site');
  const bad = await follow(editor, await editor.post('/admin/content/Businesses/1', { name: 'Rise Farms', description: desc, statusOrStage: 'Growing', locationId: 1 }));
  assert.match(bad.flash.text, /already has that name/);

  const name = `Test project ${Date.now()}`;
  const added = await editor.post('/admin/content/Projects/new', { name, description: 'Test', pillar: 'education', statusOrStage: 'Planned', locationId: 3, startDate: today });
  assert.equal(added.status, 303);
  assert.ok((await client().get('/impact-map')).text.includes(name), 'new project pinned on the map');
  assert.ok(await db('auditlog').where({ auditaction: 'Create', audittable: 'PROJECT' }).first());
});

test('an Admin can end a pilot (hidden from the public site and field app) and restore it', async () => {
  const admin = client();
  await signIn(admin, STAFF.ADMIN);
  const b = before.business2;
  const form = { name: b.businessname, description: b.description, statusOrStage: 'Pilot', locationId: b.locationid, startDate: '2026-10-15', endDate: '2027-04-15' };
  assert.match((await admin.get('/admin/content?tab=Businesses&edit=2')).text, /End now and hide from site/);
  assert.ok((await client().get('/our-work')).text.includes(b.businessname));

  const ended = await follow(admin, await admin.post('/admin/content/Businesses/2', { ...form, action: 'end' }));
  assert.match(ended.flash.text, /^Ended/);
  assert.equal((await db('business').where('businessid', 2).first('enddate')).enddate.toISOString().slice(0, 10) <= today, true);
  assert.ok(!(await client().get('/our-work')).text.includes(b.businessname), 'hidden from Our Work');
  assert.ok(!(await client().get('/impact-map')).text.includes(b.businessname), 'hidden from the map');
  assert.match((await admin.get('/admin/content?tab=Businesses')).text, /Ended, hidden/);

  const restored = await follow(admin, await admin.post('/admin/content/Businesses/2', { ...form, action: 'restore' }));
  assert.match(restored.flash.text, /^Restored/);
  assert.ok((await client().get('/our-work')).text.includes(b.businessname), 'back on Our Work');
});

test('the public inquiry form is rate limited (spam protection)', async () => {
  const c = client();
  for (let i = 0; i < 5; i += 1) assert.equal((await c.post('/get-involved', { contactFirst: 'Spam' })).status, 422, 'invalid: nothing saved');
  const blocked = await c.post('/get-involved', { contactFirst: 'Spam', email: 'spam@example.org' });
  assert.equal(blocked.status, 429);
  assert.ok(blocked.text.includes('Please try again later'));
  assert.ok(blocked.text.includes('value="Spam"'), 'their answers are kept');
});

test('open university projects lead to a prefilled inquiry', async () => {
  const c = client();
  const board = await c.get('/university-projects');
  assert.equal(board.status, 200);
  assert.match(board.text, /Water tank sensor/);
  assert.doesNotMatch(board.text, /Café inventory system/, 'assigned projects stay off the board');
  const inquiry = await c.get('/get-involved?type=University&opportunity=2');
  assert.equal(inquiry.status, 200);
  assert.match(inquiry.text, /Our team is interested in the Water tank sensor project/);
  assert.match(inquiry.text, /name="support" value="Student projects" checked/);
  assert.match(inquiry.text, /name="pillars" value="basic-needs" checked/);
});

test('every admin page renders for each role', async () => {
  for (const who of [STAFF.ADMIN, STAFF.EDITOR, STAFF.VIEWER]) {
    const c = client();
    await signIn(c, who);
    for (const p of ['/admin', '/admin/field-entries', '/admin/field-entries?tab=approved', '/admin/field-entries?tab=rejected',
      '/admin/content', '/admin/content?tab=Pages&edit=Home%7CMission', '/admin/content?tab=Stories&edit=1', '/admin/content?tab=Stories&edit=new',
      '/admin/content?tab=Projects&edit=1', '/admin/content?tab=Businesses&edit=2', '/admin/content?tab=Projects&edit=new']) {
      assert.equal((await c.get(p)).status, 200, `${who} ${p}`);
    }
  }
  for (const p of ['/', '/about', '/our-work', '/impact-map', '/get-involved', '/field']) assert.equal((await client().get(p)).status, 200, p);
});
