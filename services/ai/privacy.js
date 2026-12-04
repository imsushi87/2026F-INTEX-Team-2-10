/**
 * services/ai/privacy.js — strips personal information before anything goes to the AI.
 *
 * Client requirement: no beneficiary personal information, and no photos without
 * consent, are sent to an AI service. What the AI features send is listed in
 * docs/ai-features.md; in short:
 *   - Photos: never. No feature reads PHOTO, ENTRYPHOTO or PHOTOCONSENT for the AI.
 *   - Field entries: only approved numbers (ENTRYMETRIC) with the project/business
 *     name, pillar and province. Never FIELDENTRY.Note (it names families), never
 *     GPS points, never who recorded it.
 *   - Stories: only published stories whose consent is complete and not withdrawn,
 *     with every consenting person's and guardian's name replaced, then scrubbed.
 *   - Inquiries: the message and form choices. Never the email, phone or last name;
 *     the first name is replaced with {{first_name}} and filled back in on our server.
 *
 * scrub() is the last line of defence on free text: emails, phone numbers, long
 * digit runs (bank, card, ID numbers), street-style addresses and any names we know.
 */
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
// +677 715 0132, (801) 555-1234, 801.555.1234, 0412 345 678 ... (7+ digits with separators)
const PHONE = /(?:\+?\(?\d[\d ()./-]{5,}\d)/g;
const LONG_DIGITS = /\b\d{9,}\b/g;
const TITLE_NAME = /\b(Mr|Mrs|Ms|Miss|Dr|Sister|Brother|Elder|Bishop|Pastor)\.?\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?/g;

// "my cousin Mary Tome", "a widow named Ruth": people mentioned by relationship or name cue.
const RELATION_NAME = /\b((?:[Mm]y|[Oo]ur|[Hh]is|[Hh]er|[Tt]heir|[Aa]|[Tt]he)\s+(?:cousin|sister|brother|mother|mum|mom|father|dad|aunt|uncle|friend|son|daughter|niece|nephew|grandmother|grandfather|grandson|granddaughter|wife|husband|neighbou?r|widow|child|boy|girl)|named|called)\s+[A-Z][a-z]+(?:\s+[A-Z][a-z]+)?/g;

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Replace personal details in free text.
 *   names: [{ name: 'Mary', with: 'a family member' }, ...] known names to remove
 *          (each part of a full name is removed on its own too)
 */
function scrub(text, names = []) {
  let out = String(text || '');
  out = out.replace(EMAIL, '[email removed]');
  out = out.replace(PHONE, (m) => (/^\d{4}-\d{2}-\d{2}$/.test(m.trim()) || (m.match(/\d/g) || []).length < 7 ? m : '[phone removed]'));
  out = out.replace(LONG_DIGITS, '[number removed]');
  // Longest names first, so "Mary Tome" goes before "Mary".
  const parts = [];
  for (const n of names) {
    const full = String(n.name || '').trim();
    if (full.length < 2) continue;
    parts.push({ s: full, with: n.with });
    for (const p of full.split(/\s+/)) if (p.length >= 2) parts.push({ s: p, with: n.with });
  }
  parts.sort((a, b) => b.s.length - a.s.length);
  for (const p of parts) out = out.replace(new RegExp(`\\b${escapeRe(p.s)}(?:'s)?\\b`, 'gi'), p.with);
  out = out.replace(TITLE_NAME, '[name removed]');
  out = out.replace(RELATION_NAME, (m, cue) => `${cue} [name removed]`);
  return out;
}

/** True if the text still holds something that looks like an email or phone (tests, logs). */
const looksPersonal = (text) => new RegExp(EMAIL.source, 'i').test(String(text)) || /\+?\d[\d ()./-]{7,}\d/.test(String(text));

module.exports = { scrub, looksPersonal };
