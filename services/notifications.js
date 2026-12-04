/**
 * services/notifications.js — the CRM's automatic emails (client requirements):
 *
 *   1. Auto-reply to the person who sent the inquiry form.
 *   2. Email the staff member an inquiry is assigned to.
 *   3. Reminder when an inquiry has had no staff response for more than
 *      5 business days (the same rule as the dashboard's "Needs a reply" card):
 *      to the owner, or to every active Admin when nobody owns it. Sent once per
 *      inquiry; checked every hour.
 *
 * Every email sent is recorded in EMAILLOG (InquiryID, EmailType, EmailSentDate),
 * which is also how reminders and repeat auto-replies are never sent twice.
 *
 * Emails never hold up or break a page: routes start them without waiting, and a
 * failure is logged (Beanstalk web.stdout.log) while the inquiry stays saved.
 * Auto-replies never repeat the visitor's message, so the public form can't be used
 * to send someone else spam, and one address gets at most one auto-reply a day.
 */
const db = require('./db');
const email = require('./email');
const site = require('../data/site');
const { businessDaysSince } = require('./inquiries');

const TYPES = { autoReply: 'Auto-reply', owner: 'Owner notification', reminder: 'Overdue reminder' };
const REMINDER_LOCK = 404210; // any fixed number: only one server sends reminders at a time
const HOUR = 60 * 60 * 1000;

const siteUrl = () => (process.env.SITE_URL || 'https://srca.2-10.is404.net').replace(/\/+$/, '');
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clip = (s, n) => { const t = String(s || '').replace(/\s+/g, ' ').trim(); return t.length > n ? `${t.slice(0, n - 1)}…` : t; };

// ---- Background work tracking (lets tests wait for emails to finish) -----------
const pending = new Set();
function inBackground(label, fn) {
  const p = Promise.resolve().then(fn).catch((err) => console.error(`[email] ${label} failed:`, err.message));
  pending.add(p);
  p.finally(() => pending.delete(p));
  return p;
}
/** Resolves once every email started so far has finished (tests). */
const idle = async () => { while (pending.size) await Promise.all([...pending]); };

async function logEmail(inquiryId, type, trx = db) {
  await trx('emaillog').insert({ inquiryid: inquiryId, emailtype: type });
}

/** Simple branded HTML around plain paragraphs (each already escaped). */
function layout(paragraphs) {
  return `<!DOCTYPE html><html><body style="margin:0;padding:24px;background:#f6f4ef;font-family:Arial,Helvetica,sans-serif;color:#1f2a2e">
<div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px;padding:24px">
<p style="margin:0 0 16px;font-size:18px;font-weight:bold;color:#1d4e5f">${esc(site.name)}</p>
${paragraphs.map((p) => `<p style="margin:0 0 14px;line-height:1.5">${p}</p>`).join('\n')}
</div></body></html>`;
}

// ---- 1. Auto-reply to the submitter ------------------------------------------
function autoReplyContent({ id, firstName, type }) {
  const hello = firstName ? `Dear ${clip(firstName, 50)},` : 'Hello,';
  const c = site.contact;
  const text = [
    hello,
    '',
    `Thank you for contacting ${site.name}. We have received your ${String(type).toLowerCase()} inquiry (reference #${id}).`,
    `A member of our team will reply within 5 business days.`,
    '',
    `If your message is urgent, you can reach us at ${c.email} or ${c.phones.join(' / ')}.`,
    '',
    `${site.motto}`,
    `${site.name}`,
    `${c.location}`,
    '',
    `You are receiving this because this address was entered on the inquiry form at ${siteUrl()}. If that wasn't you, you can ignore this email.`,
  ].join('\n');
  const html = layout([
    esc(hello),
    `Thank you for contacting ${esc(site.name)}. We have received your ${esc(String(type).toLowerCase())} inquiry (reference #${esc(id)}).`,
    'A member of our team will reply within 5 business days.',
    `If your message is urgent, you can reach us at <a href="mailto:${esc(c.email)}">${esc(c.email)}</a> or ${esc(c.phones.join(' / '))}.`,
    `<em>${esc(site.motto)}</em><br>${esc(site.name)}<br>${esc(c.location)}`,
    `<span style="font-size:12px;color:#5f6b70">You are receiving this because this address was entered on the inquiry form at ${esc(siteUrl())}. If that wasn't you, you can ignore this email.</span>`,
  ]);
  return { subject: `We received your inquiry (#${id})`, text, html };
}

async function sendAutoReply(inquiryId) {
  if (!email.enabled()) return { sent: false, reason: 'email off' };
  const row = await db('inquiry as i').join('contact as c', 'c.contactid', 'i.contactid')
    .join('inquirytype as t', 't.inquirytypeid', 'i.inquirytypeid')
    .where('i.inquiryid', inquiryId)
    .first('i.inquiryid', 'i.contactid', 'i.spamflag', 'c.email', 'c.contactfirst', 't.inquirytype');
  if (!row || row.spamflag) return { sent: false, reason: 'not found or spam' };
  const alreadyToday = await db('emaillog as e').join('inquiry as i', 'i.inquiryid', 'e.inquiryid')
    .where({ 'i.contactid': row.contactid, 'e.emailtype': TYPES.autoReply })
    .where('e.emailsentdate', '>=', db.raw("CURRENT_DATE - INTERVAL '1 day'")).first('e.emaillogid');
  if (alreadyToday) return { sent: false, reason: 'auto-reply already sent to this address in the last day' };

  const result = await email.send({ to: row.email, ...autoReplyContent({ id: row.inquiryid, firstName: row.contactfirst, type: row.inquirytype }) });
  if (result.sent) await logEmail(inquiryId, TYPES.autoReply);
  return result;
}

// ---- 2. Owner notification ---------------------------------------------------
function inquiryLines(rows) {
  return rows.map((r) => {
    const who = clip([r.contactfirst, r.contactlast].filter(Boolean).join(' ') || r.contactemail, 80);
    const org = r.orgname ? ` (${clip(r.orgname, 80)})` : '';
    return { id: r.inquiryid, label: `#${r.inquiryid} ${r.inquirytype}: ${who}${org}`, url: `${siteUrl()}/admin/inquiries/${r.inquiryid}`, days: r.days };
  });
}

const staffInquiryQuery = (conn = db) => conn('inquiry as i')
  .join('contact as c', 'c.contactid', 'i.contactid')
  .join('inquirytype as t', 't.inquirytypeid', 'i.inquirytypeid')
  .leftJoin('organization as o', 'o.orgid', 'i.orgid')
  .select('i.inquiryid', 'i.submitteddatetime', 'i.ownerstaffid', 'c.contactfirst', 'c.contactlast', 'c.email as contactemail', 't.inquirytype', 'o.orgname');

async function sendOwnerNotification(inquiryId, ownerStaffId, assignedByStaffId) {
  if (!email.enabled()) return { sent: false, reason: 'email off' };
  const [owner, by, inquiry] = await Promise.all([
    db('staffuser').where({ staffid: ownerStaffId, active: true }).first('email', 'stafffirst'),
    assignedByStaffId ? db('staffuser').where({ staffid: assignedByStaffId }).first('stafffirst', 'stafflast') : null,
    staffInquiryQuery().where('i.inquiryid', inquiryId).first(),
  ]);
  if (!owner || !inquiry) return { sent: false, reason: 'owner or inquiry not found' };
  const [line] = inquiryLines([inquiry]);
  const byName = by ? `${by.stafffirst} ${by.stafflast}` : 'A colleague';
  const text = [
    `Hi ${owner.stafffirst},`,
    '',
    `${byName} assigned you an inquiry in the SR&C staff portal:`,
    `  ${line.label}`,
    `  ${line.url}`,
    '',
    'Please reply within 5 business days of when it arrived, then mark it "I\'ve replied" or move its status on.',
  ].join('\n');
  const html = layout([
    `Hi ${esc(owner.stafffirst)},`,
    `${esc(byName)} assigned you an inquiry in the SR&amp;C staff portal:`,
    `<a href="${esc(line.url)}">${esc(line.label)}</a>`,
    'Please reply within 5 business days of when it arrived, then mark it &ldquo;I&rsquo;ve replied&rdquo; or move its status on.',
  ]);
  const result = await email.send({ to: owner.email, subject: `Inquiry #${inquiryId} assigned to you`, text, html });
  if (result.sent) await logEmail(inquiryId, TYPES.owner);
  return result;
}

// ---- 3. Overdue reminders ----------------------------------------------------
let reminderTypeReady = null;
/** EMAILLOG's CHECK allows 'Overdue reminder' only after database/003_email_overdue_reminder.sql. */
async function remindersSupported() {
  if (reminderTypeReady === null) {
    const r = await db.raw("SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'ck_emaillog_type'");
    reminderTypeReady = !r.rows.length || r.rows[0].def.includes(TYPES.reminder);
    if (!reminderTypeReady) console.warn('[email] Overdue reminders are off until database/003_email_overdue_reminder.sql is run.');
  }
  return reminderTypeReady;
}

/** Inquiries over 5 business days with no staff response and no reminder yet. */
async function overdueWithoutReminder(trx = db) {
  const candidates = await staffInquiryQuery(trx)
    .where('i.spamflag', false).whereNull('i.archivedat').whereNull('i.firstresponsedate')
    .where('i.submitteddatetime', '<', db.raw("NOW() - INTERVAL '5 days'")) // 5 business days are at least 5 days
    .whereNotExists(db('emaillog as e').whereRaw('e.inquiryid = i.inquiryid').where('e.emailtype', TYPES.reminder))
    .orderBy('i.submitteddatetime');
  return candidates.map((r) => ({ ...r, days: businessDaysSince(r.submitteddatetime) })).filter((r) => r.days > 5);
}

function reminderContent(firstName, lines, unassigned) {
  const intro = unassigned
    ? `These inquiries have had no staff response for more than 5 business days and nobody owns them yet. Please assign each one to someone:`
    : `These inquiries assigned to you have had no staff response for more than 5 business days:`;
  const text = [`Hi ${firstName},`, '', intro, '',
    ...lines.map((l) => `  ${l.label}, ${l.days} business days\n  ${l.url}`), '',
    'SRCA promises a reply within 5 business days. Once you have replied, mark it "I\'ve replied" or move its status on.'].join('\n');
  const html = layout([`Hi ${esc(firstName)},`, esc(intro),
    `<ul style="padding-left:18px;margin:0">${lines.map((l) => `<li style="margin-bottom:6px"><a href="${esc(l.url)}">${esc(l.label)}</a>, ${esc(l.days)} business days</li>`).join('')}</ul>`,
    'SRCA promises a reply within 5 business days. Once you have replied, mark it &ldquo;I&rsquo;ve replied&rdquo; or move its status on.']);
  const subject = lines.length === 1 ? `Inquiry #${lines[0].id} is waiting for a reply` : `${lines.length} inquiries are waiting for a reply`;
  return { subject, text, html };
}

/**
 * Send any reminders that are due. Safe to run as often as you like and on every
 * server: a database lock lets one run at a time and EMAILLOG stops repeats.
 * Returns { sent, inquiries } (how many emails, how many inquiries covered).
 */
async function runOverdueReminders() {
  if (!email.enabled() || !(await remindersSupported())) return { sent: 0, inquiries: 0, skipped: true };
  return db.transaction(async (trx) => {
    const { rows: [lock] } = await trx.raw('SELECT pg_try_advisory_xact_lock(?) AS ok', [REMINDER_LOCK]);
    if (!lock.ok) return { sent: 0, inquiries: 0, skipped: true };
    const due = await overdueWithoutReminder(trx);
    if (!due.length) return { sent: 0, inquiries: 0 };

    const staff = await trx('staffuser as s').join('staffrole as r', 'r.roleid', 's.roleid')
      .where('s.active', true).select('s.staffid', 's.email', 's.stafffirst', 'r.role as rolename');
    const byId = new Map(staff.map((s) => [s.staffid, s]));
    const admins = staff.filter((s) => s.rolename === 'Admin');

    // Group by recipient: the owner, or every Admin when unowned (or the owner left).
    const groups = new Map(); // email -> { person, unassigned, rows }
    const add = (person, unassigned, row) => {
      const key = `${person.email}|${unassigned}`;
      if (!groups.has(key)) groups.set(key, { person, unassigned, rows: [] });
      groups.get(key).rows.push(row);
    };
    for (const row of due) {
      const owner = row.ownerstaffid && byId.get(row.ownerstaffid);
      if (owner) add(owner, false, row); else admins.forEach((a) => add(a, true, row));
    }

    let sentCount = 0;
    const covered = new Set();
    for (const { person, unassigned, rows } of groups.values()) {
      try {
        const result = await email.send({ to: person.email, ...reminderContent(person.stafffirst, inquiryLines(rows), unassigned) });
        if (!result.sent) continue;
        sentCount++;
        rows.forEach((r) => covered.add(r.inquiryid));
      } catch (err) {
        console.error(`[email] reminder to staff ${person.staffid} failed:`, err.message);
      }
    }
    for (const id of covered) await logEmail(id, TYPES.reminder, trx);
    return { sent: sentCount, inquiries: covered.size };
  });
}

let timer = null;
/** Check for due reminders shortly after start-up, then every hour. */
function startReminderSchedule() {
  if (timer || !email.enabled()) {
    if (!email.enabled()) console.log('[email] Emails are off (set EMAIL_FROM to turn them on).');
    return;
  }
  const tick = () => inBackground('overdue reminders', async () => {
    const r = await runOverdueReminders();
    if (r.sent) console.log(`[email] Sent ${r.sent} overdue reminder(s) covering ${r.inquiries} inquiry(ies).`);
  });
  setTimeout(tick, 60 * 1000).unref();
  timer = setInterval(tick, HOUR);
  timer.unref();
}

module.exports = {
  TYPES,
  // Routes call these and don't wait: the page answers straight away.
  inquiryReceived: (inquiryId) => inBackground(`auto-reply for inquiry ${inquiryId}`, () => sendAutoReply(inquiryId)),
  inquiryAssigned: (inquiryId, ownerStaffId, byStaffId) =>
    inBackground(`owner email for inquiry ${inquiryId}`, () => sendOwnerNotification(inquiryId, ownerStaffId, byStaffId)),
  sendAutoReply, sendOwnerNotification, runOverdueReminders, overdueWithoutReminder, startReminderSchedule, idle,
  _resetForTests: () => { reminderTypeReady = null; },
};
