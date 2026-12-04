/**
 * services/ai/client.js — the only file that talks to the AI service.
 *
 * Decisions:
 * - Claude on Amazon Bedrock (bedrock-mantle endpoint, Messages API) in us-east-2,
 *   the same region and AWS account as the rest of the site. On Elastic Beanstalk
 *   the SDK signs requests with the instance role (srca-beanstalk-ec2-role), so no
 *   API key is stored anywhere. The role needs bedrock-mantle:CreateInference
 *   (docs/ai-features.md).
 * - Off unless AI_MODEL is set (like EMAIL_FROM for email). When it is off, slow or
 *   failing, every feature falls back to rules and templates (services/ai/*.js), so
 *   staff can always work; nothing in the site waits on the AI to save an inquiry.
 * - Answers are JSON constrained by a schema (structured outputs), then checked
 *   again in code. Nothing the AI returns is ever sent to anyone by this file.
 * - Guard rails on cost: a daily call cap (AI_DAILY_LIMIT, default 150) and, after
 *   a failure, a 5-minute pause before trying again (fast fallback, no pile-up).
 *
 * Environment properties:
 *   AI_MODEL        e.g. anthropic.claude-opus-5-5 (Messages API, bedrock-mantle) or
 *                   us.anthropic.claude-opus-5-5 (InvokeModel through a US inference
 *                   profile, bedrock-runtime); unset = AI off
 *   AI_REGION       default us-east-2
 *   AI_DAILY_LIMIT  default 150 calls per server per day
 *   AI_PROVIDER     bedrock (default) | fake (automated tests: canned answers)
 */
const PAUSE_AFTER_FAILURE_MS = 5 * 60 * 1000;
const TIMEOUT_MS = 40 * 1000; // under the load balancer's 60 s idle timeout

const state = { day: '', calls: 0, pausedUntil: 0, lastError: null, lastOkAt: null };
let fake = null; // tests: (request) => object | throws

const settings = () => ({
  model: process.env.AI_MODEL || '',
  region: process.env.AI_REGION || 'us-east-2',
  provider: process.env.AI_PROVIDER || 'bedrock',
  dailyLimit: Number(process.env.AI_DAILY_LIMIT) || 150,
});

/** True when the AI service is configured (it may still fail on a given call). */
const configured = () => settings().provider === 'fake' || Boolean(settings().model);

/** For the admin pages: is AI on, which model, and what went wrong last. */
function status() {
  const s = settings();
  const today = new Date().toISOString().slice(0, 10);
  return {
    on: configured(),
    model: s.provider === 'fake' ? 'test double' : s.model,
    region: s.region,
    paused: Date.now() < state.pausedUntil,
    lastError: state.lastError,
    lastOkAt: state.lastOkAt,
    callsToday: state.day === today ? state.calls : 0,
    dailyLimit: s.dailyLimit,
  };
}

/**
 * Which Bedrock API a model ID belongs to:
 * - 'anthropic.claude-…'                    → Messages API endpoint (bedrock-mantle)
 * - 'us.anthropic.…', 'global.anthropic.…'  → InvokeModel on bedrock-runtime, through a
 *   cross-region inference profile (the IDs the Bedrock console lists for each model)
 */
const usesRuntime = (model) => /^(us|global|eu|apac|jp|au)\.|^arn:/.test(model);

const clients = {};
function bedrock(region, model) {
  const kind = usesRuntime(model) ? 'runtime' : 'mantle';
  if (!clients[kind]) {
    // Loaded only when AI is on, so laptops and tests don't need AWS at all.
    const sdk = require('@anthropic-ai/bedrock-sdk');
    const Client = kind === 'runtime' ? sdk.AnthropicBedrock : sdk.AnthropicBedrockMantle;
    clients[kind] = new Client({ awsRegion: region, timeout: TIMEOUT_MS, maxRetries: 1 });
  }
  return clients[kind];
}

/**
 * Ask Claude for one JSON object matching `schema`.
 * Resolves { ok: true, data, model } or { ok: false, reason } and never throws,
 * so callers can fall back without try/catch.
 *   task       short label for logs ("triage", "reply", "donor-update")
 *   system     instructions (fixed text)
 *   input      the data, already stripped of personal information (privacy.js)
 *   schema     JSON schema for the answer
 */
async function askJson({ task, system, input, schema, maxTokens = 4000, effort = 'low' }) {
  const s = settings();
  if (!configured()) return { ok: false, reason: 'AI is off (AI_MODEL is not set)' };
  if (Date.now() < state.pausedUntil) return { ok: false, reason: `AI paused after an error: ${state.lastError}` };
  const today = new Date().toISOString().slice(0, 10);
  if (state.day !== today) { state.day = today; state.calls = 0; }
  if (state.calls >= s.dailyLimit) return { ok: false, reason: `Daily AI limit reached (${s.dailyLimit} calls)` };
  state.calls += 1;

  const request = {
    model: s.model || 'fake',
    max_tokens: maxTokens,
    system,
    messages: [{ role: 'user', content: input }],
    output_config: { effort, format: { type: 'json_schema', schema } },
  };
  try {
    let data;
    if (s.provider === 'fake') {
      if (!fake) throw new Error('no fake AI set');
      data = await fake({ task, ...request });
    } else {
      const res = await createMessage(bedrock(s.region, s.model), request, schema);
      if (res.stop_reason === 'refusal') return { ok: false, reason: 'The AI declined this request' };
      if (res.stop_reason === 'max_tokens') throw new Error('answer was cut off (max_tokens)');
      const text = res.content.filter((b) => b.type === 'text').map((b) => b.text).join('');
      data = JSON.parse(text.replace(/^\s*```(?:json)?\s*|\s*```\s*$/g, ''));
    }
    state.lastOkAt = new Date();
    state.lastError = null;
    return { ok: true, data, model: s.provider === 'fake' ? 'test double' : s.model };
  } catch (err) {
    state.lastError = `${err.name || 'Error'}: ${String(err.message || err).slice(0, 200)}`;
    state.pausedUntil = Date.now() + PAUSE_AFTER_FAILURE_MS;
    console.error(`[ai] ${task} failed, using fallback:`, state.lastError);
    return { ok: false, reason: state.lastError };
  }
}

/**
 * Send the request. If the API rejects the structured-output setting (older Bedrock
 * APIs may not accept it), retry once with the schema in the instructions instead;
 * the answer is still parsed and checked in code by every caller.
 */
async function createMessage(api, request, schema) {
  try {
    return await api.messages.create(request);
  } catch (err) {
    if (err.status !== 400 || !/output_config|format|schema|effort/i.test(String(err.message))) throw err;
    console.error('[ai] structured output not accepted, retrying with the schema in the prompt:', String(err.message).slice(0, 200));
    const { output_config: _ignored, ...rest } = request;
    return api.messages.create({
      ...rest,
      system: `${request.system}\n\nAnswer with one JSON object only, no other text, matching this JSON schema:\n${JSON.stringify(schema)}`,
    });
  }
}

/** Tests only: set the canned-answer function and clear the pause. */
function setFake(fn) { fake = fn; state.pausedUntil = 0; state.lastError = null; state.calls = 0; }

module.exports = { askJson, configured, status, setFake, settings };
