/**
 * services/ai/index.js — what happens when a new inquiry arrives.
 *
 * In the background (the visitor never waits): triage it, then draft a reply unless
 * it looks like spam. Both are only suggestions stored on INQUIRY for staff to
 * review; nothing is sent. A failure is logged and staff can press "Ask again".
 */
const triage = require('./triage');
const replies = require('./replies');

const pending = new Set();
function inBackground(label, fn) {
  const p = Promise.resolve().then(fn).catch((err) => console.error(`[ai] ${label} failed:`, err.message));
  pending.add(p);
  p.finally(() => pending.delete(p));
  return p;
}
/** Resolves once all background AI work started so far has finished (tests). */
const idle = async () => { while (pending.size) await Promise.all([...pending]); };

function inquiryReceived(inquiryId) {
  return inBackground(`new inquiry ${inquiryId}`, async () => {
    const s = await triage.triageInquiry(inquiryId);
    if (!s || !s.spam) await replies.draftReply(inquiryId);
  });
}

module.exports = { inquiryReceived, idle };
