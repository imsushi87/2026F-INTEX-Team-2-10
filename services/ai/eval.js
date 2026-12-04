/**
 * services/ai/eval.js — accuracy test for AI triage on the 36-inquiry test set
 * (data/ai-eval-inquiries.js). Client requirement: test accuracy on at least 30
 * real or realistic inquiries and report the results.
 *
 * Each inquiry goes through exactly the same path as a live one (privacy scrub,
 * then the AI, with rules as fallback) and each field is compared with the expected
 * answer. The rules-only result is computed alongside as a baseline. Also checks
 * that no email or phone number survived the scrub.
 *
 * Runs: Admin > AI > "Run accuracy test" (in the background on the live server, so
 * it uses the real Bedrock model) or `npm run ai:eval` on a laptop.
 */
const cases = require('../../data/ai-eval-inquiries');
const triage = require('./triage');
const ai = require('./client');
const { looksPersonal } = require('./privacy');

const FIELDS = ['type', 'pillar', 'value', 'spam', 'owner'];
let last = null; // latest run on this server (admin page)
let running = null;

function score(results) {
  const by = {};
  for (const f of FIELDS) by[f] = { right: results.filter((r) => r.right[f]).length, total: results.length };
  const allRight = results.filter((r) => FIELDS.every((f) => r.right[f])).length;
  const fieldTotal = FIELDS.reduce((n, f) => n + by[f].right, 0);
  return { by, allRight, total: results.length, fieldAccuracy: fieldTotal / (FIELDS.length * results.length) };
}

/** Run the test set. Returns { at, model, ai: {...}, rules: {...}, mismatches, privacyLeaks, aiCalls, fallbacks }. */
async function run({ concurrency = 4 } = {}) {
  const owners = await triage.ownerChoices();
  const emailOf = (key) => (owners.choices.find((o) => o.key === key) || {}).email || null;
  const results = new Array(cases.length);
  const rules = new Array(cases.length);
  let next = 0;
  const started = Date.now();
  async function worker() {
    while (next < cases.length) {
      const n = next++;
      const c = cases[n];
      const input = triage.triageInput(c.inquiry);
      const got = await triage.classify(input, owners);
      const rb = triage.rulesTriage(input, owners);
      const view = (s) => ({ type: s.type, pillar: s.pillar || 'none', value: s.value, spam: s.spam, owner: emailOf(s.ownerKey) });
      const compare = (g) => Object.fromEntries(FIELDS.map((f) => [f, g[f] === c.expect[f]]));
      const g = view(got);
      results[n] = { id: c.id, source: got.source, got: g, expect: c.expect, right: compare(g), reason: got.reason, leak: looksPersonal(input.message) };
      rules[n] = { right: compare(view(rb)) };
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, cases.length) }, worker));
  const aiCount = results.filter((r) => r.source === 'AI').length;
  return {
    at: new Date(),
    seconds: Math.round((Date.now() - started) / 1000),
    model: ai.status().on ? ai.status().model : null,
    aiCalls: aiCount,
    fallbacks: results.length - aiCount,
    result: score(results),
    rules: score(rules),
    mismatches: results.filter((r) => FIELDS.some((f) => !r.right[f])).map((r) => ({
      id: r.id, source: r.source, reason: r.reason,
      fields: FIELDS.filter((f) => !r.right[f]).map((f) => ({ field: f, got: r.got[f], expected: r.expect[f] })),
    })),
    privacyLeaks: results.filter((r) => r.leak).map((r) => r.id),
  };
}

/** Start a run in the background (admin button). Only one at a time per server. */
function start() {
  if (running) return false;
  running = run().then((r) => { last = r; }).catch((err) => { last = { error: err.message, at: new Date() }; })
    .finally(() => { running = null; });
  return true;
}

module.exports = { run, start, isRunning: () => Boolean(running), last: () => last, cases, FIELDS };
