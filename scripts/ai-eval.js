/**
 * scripts/ai-eval.js — run the AI triage accuracy test from a terminal.
 *
 *   npm run ai:eval              uses AI_MODEL from .env (or rules only if unset)
 *
 * Prints a Markdown table you can paste into docs/ai-features.md. Needs the local
 * database (for the staff list used to suggest owners) and, for AI results, AWS
 * credentials allowed to call Bedrock in AI_REGION.
 */
require('dotenv').config();
const evalSet = require('../services/ai/eval');
const db = require('../services/db');

const pct = (a, b) => `${Math.round((a / b) * 1000) / 10}%`;

(async () => {
  const r = await evalSet.run();
  const label = r.model ? `AI (${r.model})` : 'AI off: rules fallback';
  console.log(`\n## Triage accuracy: ${r.result.total} test inquiries, ${new Date(r.at).toISOString().slice(0, 16)} UTC\n`);
  console.log(`Model: ${label}. AI answered ${r.aiCalls}, fallback ${r.fallbacks}. Took ${r.seconds}s.\n`);
  console.log(`| Field | ${r.model ? 'AI' : 'Result'} | Rules baseline |`);
  console.log('|---|---|---|');
  for (const f of evalSet.FIELDS) {
    console.log(`| ${f} | ${r.result.by[f].right}/${r.result.total} (${pct(r.result.by[f].right, r.result.total)}) | ${r.rules.by[f].right}/${r.rules.total} (${pct(r.rules.by[f].right, r.rules.total)}) |`);
  }
  console.log(`| all five right | ${r.result.allRight}/${r.result.total} (${pct(r.result.allRight, r.result.total)}) | ${r.rules.allRight}/${r.rules.total} (${pct(r.rules.allRight, r.rules.total)}) |`);
  console.log(`\nPrivacy: ${r.privacyLeaks.length ? `email/phone left in #${r.privacyLeaks.join(', #')}` : 'no email or phone number reached the AI input'}.`);
  console.log('\nMisses:');
  for (const m of r.mismatches) console.log(`- #${m.id} (${m.source}): ${m.fields.map((x) => `${x.field} ${x.got} (expected ${x.expected})`).join('; ')}`);
  await db.destroy();
})().catch(async (err) => { console.error(err); await db.destroy(); process.exit(1); });
