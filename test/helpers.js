/**
 * test/helpers.js — shared pieces for the integration tests: a tiny cookie-keeping
 * client, full sign-in (password + MFA), and saving/restoring the sample staff
 * accounts so a local authenticator setup survives `npm test`.
 */
require('dotenv').config();
const assert = require('node:assert/strict');
const db = require('../services/db');
const totp = require('../services/totp');

const PASSWORD = process.env.DEMO_STAFF_PASSWORD;
const STAFF = {
  ADMIN: 'gtuhaika@srca.org', EDITOR: 'ecarter@srca.org', EDITOR2: 'dfiu@srca.org', VIEWER: 'rkwaiga@srca.org', FIELD: 'psade@srca.org',
};
const SAMPLE = Object.values(STAFF);
const nowCode = (secret) => totp.codeAt(secret, Math.floor(Date.now() / 30000));

function makeClient(base) {
  const jar = new Map();
  const request = async (method, path, body, type) => {
    const headers = { cookie: [...jar].map(([k, v]) => `${k}=${v}`).join('; ') };
    let payload;
    if (type === 'json') { headers['content-type'] = 'application/json'; payload = JSON.stringify(body); }
    else if (type === 'jpeg') { headers['content-type'] = 'image/jpeg'; payload = body; }
    else if (body) { headers['content-type'] = 'application/x-www-form-urlencoded'; payload = new URLSearchParams(body).toString(); }
    const res = await fetch(base + path, { method, redirect: 'manual', headers, body: payload });
    for (const c of res.headers.getSetCookie()) {
      const [pair] = c.split(';');
      const i = pair.indexOf('=');
      if (/expires=Thu, 01 Jan 1970/i.test(c) || pair.slice(i + 1) === '') jar.delete(pair.slice(0, i)); else jar.set(pair.slice(0, i), pair.slice(i + 1));
    }
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: res.status, location: res.headers.get('location'), text, json };
  };
  return {
    jar,
    get: (p) => request('GET', p),
    post: (p, form) => request('POST', p, form || {}),
    postJson: (p, body) => request('POST', p, body, 'json'),
    postJpeg: (p, buf) => request('POST', p, buf, 'jpeg'),
  };
}

/** Password, then MFA setup (first time) or the current code. */
async function signIn(c, email, password = PASSWORD) {
  const step1 = await c.post('/admin/login', { email, password });
  assert.equal(step1.status, 303, `password step for ${email}`);
  if (step1.location === '/admin/login/setup') {
    const page = await c.get('/admin/login/setup');
    const key = /class="mfa-key">([A-Z2-7 ]+)</.exec(page.text)[1].replace(/ /g, '');
    return c.post('/admin/login/setup', { code: nowCode(key) });
  }
  const { mfasecret } = await db('staffuser').where('email', email).first('mfasecret');
  return c.post('/admin/login/verify', { code: nowCode(mfasecret) });
}

/** Read the one-time message on the page a redirect leads to. */
async function follow(c, res) {
  assert.equal(res.status, 303, `expected a redirect, got ${res.status}`);
  const page = await c.get(res.location);
  const m = /class="alert alert-(success|error)"[^>]*>([^<]*)</.exec(page.text);
  return { ...page, flash: m ? { type: m[1], text: m[2] } : null };
}

const SAVED_COLUMNS = ['staffid', 'mfaenabled', 'mfasecret', 'active', 'roleid', 'passwordhash', 'cansubmitfieldentries', 'lastlogin'];
async function saveStaff() {
  const saved = await db('staffuser').whereIn('email', SAMPLE).select(SAVED_COLUMNS);
  await db('staffuser').whereIn('email', SAMPLE).update({ active: true });
  return async () => { for (const { staffid, ...row } of saved) await db('staffuser').where({ staffid }).update(row); };
}

module.exports = { PASSWORD, STAFF, nowCode, makeClient, signIn, follow, saveStaff };
