/**
 * test/email.test.js — automatic emails: auto-reply, owner notification, and the
 * reminder for inquiries with no staff response after 5 business days.
 *
 *   npm test
 *
 * Emails go to an in-memory outbox (EMAIL_TRANSPORT=memory), never to SES. Runs
 * against your LOCAL database like the other tests; every row it adds is removed
 * afterwards and the sample inquiries are put back.
 */
process.env.EMAIL_TRANSPORT = 'memory';
const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../app');
const db = require('../services/db');
const email = require('../services/email');
const notifications = require('../services/notifications');
const { STAFF, PASSWORD, makeClient, signIn, saveStaff } = require('./helpers');

let server;
let base;
let restoreStaff;
const before = {};
const client = () => makeClient(base);
const stamp = Date.now();
const testEmail = (tag) => `email.test.${stamp}.${tag}@example.org`;

const form = (overrides = {}) => ({
  type: 'Donor', contactFirst: 'Mele', contactLast: 'Tuhaika', email: testEmail('a'), country: 'Australia',
  pillars: 'education', support: 'Funding', message: 'SECRET-MESSAGE-TEXT that must never be echoed back.',
  consentToContact: 'yes', ...overrides,
});
const outbox = () => email.sent;
const clearOutbox = () => { email.sent.length = 0; };
const latestInquiryFor = async (addr) => (await db('inquiry as i').join('contact as c', 'c.contactid', 'i.contactid')
  .where('c.email', addr).orderBy('i.inquiryid', 'desc').first('i.inquiryid')).inquiryid;
const logRows = (inquiryId) => db('emaillog').where('inquiryid', inquiryId).orderBy('emaillogid').pluck('emailtype');

test.before(async () => {
  assert.ok(PASSWORD, 'Set DEMO_STAFF_PASSWORD in .env and run `npm run seed:staff` first.');
  restoreStaff = await saveStaff();
  before.emaillog = (await db('emaillog').max({ m: 'emaillogid' }).first()).m || 0;
  before.inquiries = await db('inquiry').select('inquiryid', 'ownerstaffid', 'submitteddatetime', 'firstresponsedate', 'inquirystatusid', 'spamflag', 'archivedat');
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await notifications.idle();
  const contacts = await db('contact').where('email', 'like', `email.test.${stamp}.%`).pluck('contactid');
  const ids = await db('inquiry').whereIn('contactid', contacts).pluck('inquiryid');
  for (const t of ['emaillog', 'inquirypillar', 'inquirysupport', 'statushistory', 'note']) await db(t).whereIn('inquiryid', ids).del();
  await db('inquiry').whereIn('inquiryid', ids).del();
  await db('newslettersubscriber').whereIn('contactid', contacts).del();
  await db('contact').whereIn('contactid', contacts).del();
  await db('emaillog').where('emaillogid', '>', before.emaillog).del();
  for (const { inquiryid, ...row } of before.inquiries) await db('inquiry').where({ inquiryid }).update(row);
  await restoreStaff();
  await new Promise((resolve) => server.close(resolve));
  await db.destroy();
});

test('the inquiry form sends one auto-reply, logged in EMAILLOG, without echoing the message', async () => {
  clearOutbox();
  const r = await client().post('/get-involved', form());
  assert.equal(r.status, 303);
  await notifications.idle();

  assert.equal(outbox().length, 1);
  const [mail] = outbox();
  assert.equal(mail.to, testEmail('a'));
  assert.match(mail.subject, /^We received your inquiry \(#\d+\)$/);
  assert.match(mail.text, /Dear Mele,/);
  assert.match(mail.text, /within 5 business days/);
  assert.ok(!mail.text.includes('SECRET-MESSAGE-TEXT') && !mail.html.includes('SECRET-MESSAGE-TEXT'), 'message is never echoed');
  assert.deepEqual(await logRows(await latestInquiryFor(testEmail('a'))), ['Auto-reply']);
});

test('a second inquiry from the same address the same day gets no second auto-reply', async () => {
  clearOutbox();
  assert.equal((await client().post('/get-involved', form({ message: 'A second message from the same person.' }))).status, 303);
  await notifications.idle();
  assert.equal(outbox().length, 0);
  assert.deepEqual(await logRows(await latestInquiryFor(testEmail('a'))), []);
});

test('bots caught by the honeypot get no email; names cannot inject headers or HTML', async () => {
  clearOutbox();
  await client().post('/get-involved', form({ email: testEmail('bot'), website: 'http://spam.example' }));
  await notifications.idle();
  assert.equal(outbox().length, 0, 'honeypot');

  await client().post('/get-involved', form({ email: testEmail('b'), contactFirst: '<b>Ann</b>' }));
  await notifications.idle();
  assert.equal(outbox().length, 1);
  assert.ok(outbox()[0].html.includes('&lt;b&gt;Ann&lt;/b&gt;'), 'HTML is escaped');
});

test('an email failure never loses the inquiry or breaks the thank-you page', async () => {
  clearOutbox();
  const realSend = email.send;
  email.send = async () => { throw new Error('SES is down'); };
  const errors = [];
  const realError = console.error;
  console.error = (...a) => errors.push(a.join(' '));
  try {
    const r = await client().post('/get-involved', form({ email: testEmail('c') }));
    assert.equal(r.status, 303);
    assert.equal(r.location, '/get-involved/thanks');
    await notifications.idle();
  } finally {
    email.send = realSend;
    console.error = realError;
  }
  const id = await latestInquiryFor(testEmail('c'));
  assert.ok(id, 'inquiry saved');
  assert.deepEqual(await logRows(id), [], 'nothing logged as sent');
  assert.ok(errors.some((e) => e.includes('SES is down')), 'failure written to the log');
});

test('assigning an inquiry emails the new owner a link; assigning yourself sends nothing', async () => {
  const id = await latestInquiryFor(testEmail('b'));
  const admin = client();
  await signIn(admin, STAFF.ADMIN);

  clearOutbox();
  assert.equal((await admin.post(`/admin/inquiries/${id}`, { owner: 'Emily C.' })).status, 303);
  await notifications.idle();
  assert.equal(outbox().length, 1);
  const [mail] = outbox();
  assert.equal(mail.to, STAFF.EDITOR);
  assert.equal(mail.subject, `Inquiry #${id} assigned to you`);
  assert.match(mail.text, /Grace Tuhaika assigned you an inquiry/);
  assert.ok(mail.text.includes(`/admin/inquiries/${id}`), 'links to the inquiry');
  assert.ok(!mail.text.includes('SECRET-MESSAGE-TEXT'));
  assert.deepEqual(await logRows(id), ['Auto-reply', 'Owner notification']);

  clearOutbox();
  await admin.post(`/admin/inquiries/${id}`, { owner: 'Emily C.', note: 'same owner again' }); // no change
  await admin.post(`/admin/inquiries/${id}`, { owner: 'Grace T.' }); // assigned to herself
  await notifications.idle();
  assert.equal(outbox().length, 0);
});

test('overdue inquiries (over 5 business days, no response) remind the owner once, or the Admins when unowned', async () => {
  const owned = await latestInquiryFor(testEmail('b'));
  const unowned = await latestInquiryFor(testEmail('c'));
  const fresh = await latestInquiryFor(testEmail('a'));
  const longAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
  const staffId = async (e) => (await db('staffuser').where('email', e).first('staffid')).staffid;
  await db('inquiry').whereIn('inquiryid', [owned, unowned]).update({ submitteddatetime: longAgo, firstresponsedate: null });
  await db('inquiry').where('inquiryid', owned).update({ ownerstaffid: await staffId(STAFF.EDITOR) });
  await db('inquiry').where('inquiryid', unowned).update({ ownerstaffid: null });
  // Keep the sample inquiries out of this test.
  await db('inquiry').whereNotIn('inquiryid', [owned, unowned]).whereNull('firstresponsedate').update({ firstresponsedate: db.fn.now() });

  clearOutbox();
  const first = await notifications.runOverdueReminders();
  assert.deepEqual(first, { sent: 2, inquiries: 2 });
  const toEditor = outbox().find((m) => m.to === STAFF.EDITOR);
  const toAdmin = outbox().find((m) => m.to === STAFF.ADMIN);
  assert.ok(toEditor && toEditor.text.includes(`#${owned} `) && !toEditor.text.includes(`#${unowned} `), 'owner hears about their own');
  assert.ok(toAdmin && toAdmin.text.includes(`#${unowned} `) && /nobody owns them/.test(toAdmin.text), 'Admins hear about unowned');
  assert.ok(!outbox().some((m) => m.text.includes(`#${fresh} `)), 'new inquiries are not overdue');
  assert.ok((await logRows(owned)).includes('Overdue reminder'));

  clearOutbox();
  assert.deepEqual(await notifications.runOverdueReminders(), { sent: 0, inquiries: 0 }, 'never repeated');
  assert.equal(outbox().length, 0);
});

test('replied, spam and archived inquiries are never reminded', async () => {
  const longAgo = new Date(Date.now() - 14 * 24 * 60 * 60 * 1000);
  const [a, b, c] = await Promise.all(['a', 'b', 'c'].map((t) => latestInquiryFor(testEmail(t))));
  await db('emaillog').whereIn('inquiryid', [a, b, c]).where('emailtype', 'Overdue reminder').del();
  await db('inquiry').whereIn('inquiryid', [a, b, c]).update({ submitteddatetime: longAgo, firstresponsedate: null, spamflag: false, archivedat: null });
  await db('inquiry').where('inquiryid', a).update({ firstresponsedate: db.fn.now() });
  await db('inquiry').where('inquiryid', b).update({ spamflag: true });
  await db('inquiry').where('inquiryid', c).update({ archivedat: db.fn.now() });
  assert.deepEqual((await notifications.overdueWithoutReminder()).map((r) => r.inquiryid).filter((id) => [a, b, c].includes(id)), []);
});

test('emails stay off (and nothing breaks) until EMAIL_FROM is set', async () => {
  const saved = { from: process.env.EMAIL_FROM, transport: process.env.EMAIL_TRANSPORT };
  try {
    delete process.env.EMAIL_FROM;
    process.env.EMAIL_TRANSPORT = 'ses';
    assert.equal(email.enabled(), false);
    assert.deepEqual(await email.send({ to: 'x@example.org', subject: 's', text: 't' }), { sent: false, reason: 'EMAIL_FROM is not set' });
    assert.equal((await notifications.runOverdueReminders()).skipped, true);
  } finally {
    if (saved.from === undefined) delete process.env.EMAIL_FROM; else process.env.EMAIL_FROM = saved.from;
    process.env.EMAIL_TRANSPORT = saved.transport;
  }
});
