/**
 * test/ai.test.js — AI-assisted features: triage, draft replies, donor updates.
 *
 *   npm test
 *
 * The AI is replaced by a test double (AI_PROVIDER=fake) that records exactly what
 * would be sent, so these tests check the client requirements without AWS:
 *   - no beneficiary personal information, inquirer contact details or photos reach the AI
 *   - nothing is sent automatically: a reply goes out only when staff press Send
 *   - staff overrides are logged (AIOVERRIDE) and every donor-update figure has a source
 *   - when the AI fails, rules and templates take over and the site keeps working
 * One test also runs the real Bedrock SDK client against a local mock server.
 * Runs against your LOCAL database; every row it adds is removed afterwards.
 */
process.env.EMAIL_TRANSPORT = 'memory';
process.env.AI_PROVIDER = 'fake';
const http = require('http');
const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../app');
const db = require('../services/db');
const email = require('../services/email');
const notifications = require('../services/notifications');
const ai = require('../services/ai/client');
const aiAssist = require('../services/ai');
const { scrub } = require('../services/ai/privacy');
const donorUpdates = require('../services/ai/donor-updates');
const triage = require('../services/ai/triage');
const { STAFF, PASSWORD, makeClient, signIn, follow, saveStaff } = require('./helpers');

let server;
let base;
let restoreStaff;
const before = {};
const sentToAi = []; // every request the app made to the "AI"
const client = () => makeClient(base);
const stamp = Date.now();
const testEmail = (tag) => `ai.test.${stamp}.${tag}@example.org`;

// Canned answers per task, like a well-behaved model.
const answers = {
  triage: () => ({ spam: false, type: 'University', pillar: 'jobs', value: 'Medium', owner: 'owner2', reason: 'A professor offering a student project.' }),
  reply: () => ({ subject: 'Thank you for reaching out', body: 'Dear {{first_name}},\n\nThank you for offering a student project for our cafe. Could we set up a short call next week?\n\n{{signature}}' }),
  'donor-update': () => ({ title: 'A month of progress', body: 'Thanks to you, our teams filed {{F1}} approved reports. This month 99 families smiled. {{F3}} people now have clean water.' }),
};
const useAi = (overrides = {}) => ai.setFake(async (req) => {
  sentToAi.push(req);
  const fn = overrides[req.task] || answers[req.task];
  if (fn instanceof Error) throw fn;
  return fn(req);
});

const form = (overrides = {}) => ({
  type: 'Other', contactFirst: 'Kim', contactLast: 'Nguyenova', email: testEmail('a'), phone: '+1 801 555 0199', country: 'United States', state: 'Utah',
  orgName: 'Brigham Young University', orgType: 'University', pillars: 'jobs', support: 'Student projects',
  message: 'Our capstone students could build a sales dashboard for the cafe. Text me on 801-555-0199 or kim.n@byu.example.edu. My cousin Mary Tome says hi.',
  consentToContact: 'yes', ...overrides,
});
const latestInquiryFor = async (addr) => (await db('inquiry as i').join('contact as c', 'c.contactid', 'i.contactid')
  .where('c.email', addr).orderBy('i.inquiryid', 'desc').first('i.*')).inquiryid;

test.before(async () => {
  assert.ok(PASSWORD, 'Set DEMO_STAFF_PASSWORD in .env and run `npm run seed:staff` first.');
  restoreStaff = await saveStaff();
  before.emaillog = (await db('emaillog').max({ m: 'emaillogid' }).first()).m || 0;
  before.audit = (await db('auditlog').max({ m: 'auditlogid' }).first()).m || 0;
  before.donorupdate = (await db('donorupdate').max({ m: 'donorupdateid' }).first()).m || 0;
  before.aioverride = (await db('aioverride').max({ m: 'aioverrideid' }).first()).m || 0;
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

test.after(async () => {
  await aiAssist.idle();
  await notifications.idle();
  const contacts = await db('contact').where('email', 'like', `ai.test.${stamp}.%`).pluck('contactid');
  const ids = await db('inquiry').whereIn('contactid', contacts).pluck('inquiryid');
  for (const t of ['aioverride', 'emaillog', 'inquirypillar', 'inquirysupport', 'statushistory', 'note']) await db(t).whereIn('inquiryid', ids).del();
  await db('inquiry').whereIn('inquiryid', ids).del();
  await db('newslettersubscriber').whereIn('contactid', contacts).del();
  await db('organization').where('orgname', 'like', `AI Test Org ${stamp}%`).del();
  await db('contact').whereIn('contactid', contacts).del();
  await db('donorupdate').where('donorupdateid', '>', before.donorupdate).del();
  await db('aioverride').where('aioverrideid', '>', before.aioverride).del();
  await db('emaillog').where('emaillogid', '>', before.emaillog).del();
  await db('auditlog').where('auditlogid', '>', before.audit).del();
  await restoreStaff();
  await new Promise((resolve) => server.close(resolve));
  await db.destroy();
});

test('privacy scrub removes emails, phones and named people', () => {
  const out = scrub('Email kim@x.org, call +677 715 0132 or (801) 555-0144. My cousin Mary Tome lives in Honiara. Gift of $2,500 on 2026-12-04.',
    [{ name: 'Kim Nguyenova', with: '[name]' }]);
  assert.doesNotMatch(out, /kim@x\.org|715 0132|555-0144|Mary|Tome/);
  assert.match(out, /\$2,500/); // amounts and dates are kept: they help triage
  assert.match(out, /2026-12-04/);
});

test('a new inquiry gets AI triage and a draft reply in the background, and nothing is sent to the person but the auto-reply', async () => {
  useAi();
  sentToAi.length = 0;
  email.sent.length = 0;
  const r = await client().post('/get-involved', form());
  assert.equal(r.status, 303);
  await aiAssist.idle();
  await notifications.idle();
  const id = await latestInquiryFor(testEmail('a'));
  const row = await db('inquiry').where('inquiryid', id).first();
  assert.equal(row.aitriagesource, 'AI');
  assert.equal(row.ailikelyvalue, 'Medium');
  assert.equal(row.aispamlikely, false);
  assert.match(row.aidraftreply, /^Subject: Thank you/);
  assert.match(row.aidraftreply, /Dear Kim,/); // first name filled in on our server
  assert.equal(row.inquirytypeid, 6, 'the suggestion alone never changes the inquiry');
  // Only the automatic acknowledgement went out; the AI draft waits for staff.
  assert.deepEqual(email.sent.map((m) => m.subject).filter((s) => /Thank you for reaching out/.test(s)), []);
  assert.equal((await db('emaillog').where({ inquiryid: id, emailtype: 'Reply' })).length, 0);
  // What the AI received: no email, phone, last name or named relatives.
  assert.equal(sentToAi.length, 2);
  for (const req of sentToAi) {
    const text = req.messages[0].content;
    assert.doesNotMatch(text, /Nguyenova|example\.org|byu\.example|801|555|Mary|Tome/, `${req.task} payload leaks personal data`);
    assert.doesNotMatch(text, /Kim/, 'first name is replaced by a placeholder');
  }
});

test('staff accept or override the triage; every field is logged to measure accuracy', async () => {
  useAi();
  const id = await latestInquiryFor(testEmail('a'));
  const editor = client();
  await signIn(editor, STAFF.EDITOR);
  const page = await editor.get(`/admin/inquiries/${id}`);
  assert.match(page.text, /AI triage/);
  assert.match(page.text, /form said Other/);

  const res = await follow(editor, await editor.post(`/admin/inquiries/${id}/ai/review`, { type: 'University', pillar: 'education', value: 'Medium', owner: 'Daniel F.' }));
  assert.equal(res.flash.type, 'success');
  assert.match(res.flash.text, /pillar/i);
  const logs = await db('aioverride').where('inquiryid', id).orderBy('field');
  assert.equal(logs.length, 5);
  assert.deepEqual(logs.filter((l) => !l.accepted).map((l) => l.field), ['Pillar']);
  const row = await db('inquiry').where('inquiryid', id).first();
  assert.equal(row.aioverridden, true);
  assert.equal(row.inquirytypeid, 3, 'staff choice of type is applied');
  assert.ok(row.ownerstaffid);

  const viewer = client();
  await signIn(viewer, STAFF.VIEWER);
  assert.equal((await viewer.post(`/admin/inquiries/${id}/ai/review`, { type: 'Donor' })).status, 403);
  const aiPage = await viewer.get('/admin/ai');
  assert.equal(aiPage.status, 200);
  assert.match(aiPage.text, /Accuracy from staff reviews/);
  assert.equal((await viewer.post('/admin/ai/eval')).status, 403, 'only Admins run the paid accuracy test');
});

test('a reply is sent only when staff tick the box and press Send', async () => {
  const id = await latestInquiryFor(testEmail('a'));
  const editor = client();
  await signIn(editor, STAFF.EDITOR);
  email.sent.length = 0;
  const body = 'Dear Kim,\n\nThanks so much for the offer. Could we talk on Tuesday?\n\nWarm regards,\nEmily';
  let res = await follow(editor, await editor.post(`/admin/inquiries/${id}/ai/reply`, { subject: 'Your project idea', body, action: 'send' }));
  assert.equal(res.flash.type, 'error');
  assert.equal(email.sent.length, 0, 'not sent without the confirmation tick');

  res = await follow(editor, await editor.post(`/admin/inquiries/${id}/ai/reply`, { subject: 'Your project idea', body: 'Dear {{first_name}}, hello there friend', action: 'send', confirm: 'yes' }));
  assert.match(res.flash.text, /placeholders/);
  assert.equal(email.sent.length, 0);

  res = await follow(editor, await editor.post(`/admin/inquiries/${id}/ai/reply`, { subject: 'Your project idea', body, action: 'send', confirm: 'yes' }));
  assert.equal(res.flash.type, 'success', res.flash.text);
  assert.equal(email.sent.length, 1);
  assert.equal(email.sent[0].to, testEmail('a'));
  assert.equal(email.sent[0].text, body);
  const row = await db('inquiry').where('inquiryid', id).first();
  assert.ok(row.replysentdate && row.firstresponsedate);
  assert.equal((await db('emaillog').where({ inquiryid: id, emailtype: 'Reply' })).length, 1);
});

test('when the AI fails, rules and a template take over and the form still works', async () => {
  useAi({ triage: new Error('ThrottlingException'), reply: new Error('ThrottlingException') });
  const r = await client().post('/get-involved', form({ email: testEmail('b'), type: 'Donor', orgName: '', orgType: '', givingRange: '$25,000+', message: 'We plan a gift of $50,000 for school fees.' }));
  assert.equal(r.status, 303);
  await aiAssist.idle();
  const id = await latestInquiryFor(testEmail('b'));
  const row = await db('inquiry').where('inquiryid', id).first();
  assert.equal(row.aitriagesource, 'Rules');
  assert.equal(row.ailikelyvalue, 'High');
  assert.match(row.aitriagereason, /AI unavailable/);
  assert.match(row.aidraftreply, /Dear Kim/); // template draft
  assert.equal(ai.status().paused, true, 'pauses the AI after a failure so pages stay fast');
});

test('donor update: figures come from approved entries, each links to its source, and approval needs every figure sourced', async () => {
  useAi();
  sentToAi.length = 0;
  const editor = client();
  await signIn(editor, STAFF.EDITOR);
  // The period already approved in the sample data can't be overwritten.
  let res = await follow(editor, await editor.post('/admin/donor-updates', { start: '2026-11-01', end: '2026-11-30' }));
  assert.match(res.flash.text, /already approved/);

  const gen = await editor.post('/admin/donor-updates', { start: '2026-11-15', end: '2026-11-30' });
  const id = Number(/donor-updates\/(\d+)$/.exec(gen.location)[1]);
  res = await follow(editor, gen);
  assert.equal(res.flash.type, 'success', res.flash.text);
  const u = await donorUpdates.get(id);
  // Entries 1 and 3 are approved in the period; entry 4 was rejected and entry 2 is pending.
  assert.deepEqual(u.entries.map((e) => e.id).sort(), [1, 3]);
  assert.match(u.text, /2 \[#1, #3\] approved reports/);
  assert.deepEqual(u.check.unsourced, ['99'], 'a number the AI typed itself is caught');
  assert.match(res.text, /<mark title="This figure has no source">99<\/mark>/);
  assert.match(res.text, /href="\/admin\/field-entries\?tab=approved&amp;id=1"/);

  // What the AI received: totals only. No entry notes (they name families), photos or GPS.
  const payload = sentToAi.find((x) => x.task === 'donor-update').messages[0].content;
  assert.doesNotMatch(payload, /Tome|tank\.jpg|photo|-9\.4|159\.9|Installed tank/i);

  res = await follow(editor, await editor.post(`/admin/donor-updates/${id}`, { action: 'approve' }));
  assert.equal(res.flash.type, 'error');
  assert.match(res.flash.text, /99/);
  const fixed = u.text.replace(' This month 99 families smiled.', '');
  await editor.post(`/admin/donor-updates/${id}`, { action: 'save', text: fixed });
  res = await follow(editor, await editor.post(`/admin/donor-updates/${id}`, { action: 'approve' }));
  assert.equal(res.flash.type, 'success', res.flash.text);
  const saved = await db('donorupdate').where('donorupdateid', id).first();
  assert.equal(saved.status, 'Approved');
  assert.ok(saved.approvedbystaffid);
  assert.deepEqual((await db('donorupdatesource').where('donorupdateid', id).orderBy('fieldentryid').pluck('fieldentryid')), [1, 3]);
  assert.doesNotMatch(res.text.match(/id="du-export"[^>]*>([\s\S]*?)<\/textarea>/)[1], /\[#/, 'newsletter text has no source markers');

  const viewer = client();
  await signIn(viewer, STAFF.VIEWER);
  assert.equal((await viewer.post(`/admin/donor-updates/${id}`, { action: 'sent' })).status, 403);
});

test('the accuracy test runs all 36 inquiries and reports per-field accuracy', async () => {
  useAi({ triage: (req) => {
    const { inquiry } = JSON.parse(req.messages[0].content);
    return { spam: false, type: inquiry.formType, pillar: 'none', value: 'Low', owner: 'none', reason: 'x' };
  } });
  const r = await require('../services/ai/eval').run();
  assert.equal(r.result.total, 36);
  assert.equal(r.aiCalls, 36);
  assert.deepEqual(r.privacyLeaks, []);
  assert.ok(r.rules.fieldAccuracy > 0.7, 'the rules fallback is a sensible baseline');
  assert.equal(triage.FIELDS.length, 5);
});

test('the real Bedrock client sends a signed Messages API request and reads the JSON answer', async () => {
  const seen = [];
  const mock = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      seen.push({ url: req.url, auth: req.headers.authorization || '', body: JSON.parse(body) });
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ id: 'msg_test', type: 'message', role: 'assistant', model: 'x', stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 },
        content: [{ type: 'thinking', thinking: '', signature: 's' }, { type: 'text', text: '{"ok":true}' }] }));
    });
  });
  await new Promise((resolve) => mock.listen(0, resolve));
  const env = { ...process.env };
  Object.assign(process.env, {
    AI_PROVIDER: 'bedrock', AI_MODEL: 'anthropic.claude-opus-5-5', AWS_ACCESS_KEY_ID: 'AKIDTEST', AWS_SECRET_ACCESS_KEY: 'test-secret',
    ANTHROPIC_BEDROCK_MANTLE_BASE_URL: `http://127.0.0.1:${mock.address().port}/anthropic`,
  });
  delete process.env.AWS_SESSION_TOKEN;
  try {
    ai.setFake(null);
    const r = await ai.askJson({ task: 'test', system: 'sys', input: 'hello', schema: { type: 'object' } });
    assert.deepEqual(r, { ok: true, data: { ok: true }, model: 'anthropic.claude-opus-5-5' });
    assert.equal(seen[0].url, '/anthropic/v1/messages');
    assert.match(seen[0].auth, /^AWS4-HMAC-SHA256 .*bedrock-mantle/, 'signed with SigV4 for bedrock-mantle');
    assert.equal(seen[0].body.output_config.format.type, 'json_schema');
  } finally {
    process.env = env;
    await new Promise((resolve) => mock.close(resolve));
  }
});

test('an inference-profile model ID uses InvokeModel on bedrock-runtime, and falls back to a schema-in-prompt retry', async () => {
  const seen = [];
  let rejectFormat = true;
  const mock = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      const parsed = JSON.parse(body);
      seen.push({ url: req.url, auth: req.headers.authorization || '', body: parsed });
      res.setHeader('content-type', 'application/json');
      if (rejectFormat && parsed.output_config) {
        res.statusCode = 400;
        res.end(JSON.stringify({ message: 'Malformed input request: extraneous key [output_config] is not permitted' }));
        return;
      }
      res.end(JSON.stringify({ id: 'msg_test', type: 'message', role: 'assistant', model: 'x', stop_reason: 'end_turn', usage: { input_tokens: 1, output_tokens: 1 },
        content: [{ type: 'text', text: '```json\n{"ok":true}\n```' }] }));
    });
  });
  await new Promise((resolve) => mock.listen(0, resolve));
  const env = { ...process.env };
  Object.assign(process.env, {
    AI_PROVIDER: 'bedrock', AI_MODEL: 'us.anthropic.claude-opus-5-5', AWS_ACCESS_KEY_ID: 'AKIDTEST', AWS_SECRET_ACCESS_KEY: 'test-secret',
    ANTHROPIC_BEDROCK_BASE_URL: `http://127.0.0.1:${mock.address().port}`,
  });
  delete process.env.AWS_SESSION_TOKEN;
  try {
    ai.setFake(null);
    const r = await ai.askJson({ task: 'test', system: 'sys', input: 'hello', schema: { type: 'object' } });
    assert.deepEqual(r, { ok: true, data: { ok: true }, model: 'us.anthropic.claude-opus-5-5' });
    assert.equal(seen[0].url, '/model/us.anthropic.claude-opus-5-5/invoke');
    assert.match(seen[0].auth, /^AWS4-HMAC-SHA256 .*\/bedrock\/aws4_request/, 'signed with SigV4 for bedrock');
    assert.equal(seen[0].body.output_config.format.type, 'json_schema');
    assert.equal(seen[1].body.output_config, undefined, 'retry drops the rejected setting');
    assert.match(seen[1].body.system, /JSON schema/);
    assert.ok(!('model' in seen[1].body), 'model goes in the path, not the body');
  } finally {
    process.env = env;
    await new Promise((resolve) => mock.close(resolve));
  }
});
