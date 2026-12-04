/**
 * test/health.test.js — the two health checks the runbook (docs/runbook.md) relies on.
 *
 *   /health     answers without touching the database (used by the load balancer).
 *   /health/db  proves the app can reach PostgreSQL (used by people troubleshooting).
 */
require('dotenv').config();
const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../app');
const db = require('../services/db');

let server;
let base;

test.before(async () => {
  // Port 0 = any free port, so the test never clashes with `npm run dev`.
  server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  base = `http://localhost:${server.address().port}`;
});

test.after(async () => {
  server.close();
  await db.destroy();
});

test('/health answers ok and is never cached', async () => {
  const res = await fetch(`${base}/health`);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.equal((await res.json()).status, 'ok');
});

test('/health/db confirms the database without leaking connection details', async () => {
  const res = await fetch(`${base}/health/db`);
  const body = await res.json();
  assert.equal(res.status, 200);
  assert.equal(body.database, 'ok');
  assert.deepEqual(Object.keys(body).sort(), ['database', 'ms']);
});
