/**
 * services/inquiries.js — the lite CRM, stored in PostgreSQL (DATA-11/12).
 *
 * Tables used (see database/srca_create.sql):
 *   CONTACT          one row per person, unique by lowercase email
 *   INQUIRY          one row per form submission (status, owner, message...)
 *   INQUIRYPILLAR    areas of interest picked on the form (many per inquiry)
 *   INQUIRYSUPPORT   ways they could help (many per inquiry)
 *   ORGANIZATION     shared list of organizations (funders, businesses, universities)
 *   NOTE             staff notes on an inquiry
 *   STATUSHISTORY    every status change, with date and staff member
 *   NEWSLETTERSUBSCRIBER  contacts who ticked the newsletter box
 *
 * Every function returns the same object shape the views already used with the
 * old in-memory store, so the EJS templates did not need to change.
 * All user input goes in as bound parameters (knex / `?` placeholders), never
 * pasted into SQL text, which blocks SQL injection.
 */
const db = require('./db');
const pillars = require('../data/pillars');
const options = require('../data/options');

// ---- Mapping between form values (slugs) and lookup table names ------------
// The form posts short slugs ('donor', 'basic-needs'); the database stores the
// lookup names. Names are matched without regard to capitals.
const TYPE_NAMES = {
  donor: 'Donor', funder: 'Funder', university: 'University',
  business: 'Business', volunteer: 'Volunteer/mentor', other: 'Other',
};
const SUPPORT_NAMES = {
  funding: 'Funding', 'student-projects': 'Student projects', mentoring: 'Mentoring',
  expertise: 'Expertise', 'in-kind': 'In-kind',
};
// Which ORGTYPE an organization typed on the form gets, by inquiry type.
const ORG_TYPE_FOR = { funder: 'Foundation', business: 'Business', university: 'University' };

const invert = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [v.toLowerCase(), k]));
const TYPE_SLUG = invert(TYPE_NAMES);
const SUPPORT_SLUG = invert(SUPPORT_NAMES);
const pillarSlug = (name) => (pillars.find((p) => p.name.toLowerCase() === String(name).toLowerCase()) || {}).slug || name;
const pillarName = (slug) => (pillars.find((p) => p.slug === slug) || {}).name;

/** Staff label used in owner dropdowns and lists, e.g. "Grace T." */
const STAFF_LABEL = "st.stafffirst || ' ' || LEFT(st.stafflast, 1) || '.'";

/** Split "Harbor Foundation, Program officer" into name + role at the first comma. */
function splitOrg(text) {
  const [name, ...rest] = String(text || '').split(',');
  return { name: name.trim().slice(0, 100), detail: rest.join(',').trim().slice(0, 100) || null };
}

/** "Mary Jane Smith" -> first "Mary Jane", last "Smith". One word -> first only. */
function splitName(full) {
  const parts = String(full || '').trim().split(/\s+/);
  const last = parts.length > 1 ? parts.pop() : null;
  return { first: parts.join(' ').slice(0, 50), last: last && last.slice(0, 50) };
}

// ---- Who is acting -----------------------------------------------------------
/**
 * Staff member recorded on notes and status changes.
 * TODO(APP-05): use the signed-in user's StaffID from the session instead.
 * Until login exists, actions are credited to the first active Admin.
 */
async function actingStaffId(trx = db) {
  const row = await trx('staffuser as s').join('staffrole as r', 'r.roleid', 's.roleid')
    .where({ 's.active': true, 'r.role': 'Admin' }).orderBy('s.staffid').first('s.staffid');
  return row ? row.staffid : null;
}

/** Owner dropdown values: "Unassigned" plus every active staff member. */
async function staffOptions() {
  const rows = await db('staffuser as st').where('st.active', true)
    .orderBy(['st.stafffirst', 'st.stafflast']).select(db.raw(`${STAFF_LABEL} AS label`));
  return ['Unassigned', ...rows.map((r) => r.label)];
}

// ---- Reading -----------------------------------------------------------------
/** Base query: one row per inquiry with everything the list, detail and CSV need. */
function baseQuery() {
  return db('inquiry as i')
    .join('contact as c', 'c.contactid', 'i.contactid')
    .join('inquirytype as t', 't.inquirytypeid', 'i.inquirytypeid')
    .join('inquirystatus as s', 's.inquirystatusid', 'i.inquirystatusid')
    .join('country as co', 'co.countryid', 'i.countryid')
    .leftJoin('organization as o', 'o.orgid', 'i.orgid')
    .leftJoin('givingrange as g', 'g.givingrangeid', 'i.givingrangeid')
    .leftJoin('staffuser as st', 'st.staffid', 'i.ownerstaffid')
    .select(
      'i.inquiryid', 'i.contactid', 'i.submitteddatetime', 'i.role', 'i.program', 'i.message',
      'i.newsletteroptin', 'i.sourcepage', 'i.firstresponsedate',
      'c.email', 'c.contactfirst', 'c.contactlast', 'c.phone',
      't.inquirytype', 's.inquirystatus', 'co.country', 'o.orgname', 'g.givingrange',
      db.raw(`CASE WHEN st.staffid IS NULL THEN 'Unassigned' ELSE ${STAFF_LABEL} END AS owner`),
      // Many-to-many picks come back as arrays, so the list needs no extra queries.
      db.raw(`ARRAY(SELECT p.pillar FROM inquirypillar ip JOIN pillar p ON p.pillarid = ip.pillarid
                    WHERE ip.inquiryid = i.inquiryid ORDER BY p.pillarid) AS pillar_names`),
      db.raw(`ARRAY(SELECT x.supporttype FROM inquirysupport isu JOIN supporttype x ON x.supporttypeid = isu.supporttypeid
                    WHERE isu.inquiryid = i.inquiryid ORDER BY x.supporttypeid) AS support_names`)
    );
}

/** Turn a database row into the shape the views expect. */
function toInquiry(r) {
  const type = TYPE_SLUG[String(r.inquirytype).toLowerCase()] || 'other';
  const orgText = [r.orgname, type === 'university' ? r.program : r.role].filter(Boolean).join(', ');
  return {
    id: r.inquiryid,
    contactId: r.contactid,
    createdAt: r.submitteddatetime,
    type,
    name: [r.contactfirst, r.contactlast].filter(Boolean).join(' ') || r.email,
    email: r.email,
    emailNormalized: r.email, // emails are stored lowercase (CHECK constraint)
    phone: r.phone || '',
    organization: type === 'university' ? '' : orgText,
    university: type === 'university' ? orgText : '',
    country: r.country,
    pillars: (r.pillar_names || []).map(pillarSlug),
    support: (r.support_names || []).map((n) => SUPPORT_SLUG[n.toLowerCase()] || n),
    givingRange: r.givingrange || '',
    message: r.message,
    newsletter: r.newsletteroptin,
    sourcePage: r.sourcepage || '',
    status: r.inquirystatus,
    owner: r.owner,
    lastStaffResponseAt: r.firstresponsedate,
    notes: [],
  };
}

/** CRM list with optional search and filters (all values already validated by the route). */
async function listInquiries({ q, status, type, owner } = {}) {
  const query = baseQuery().orderBy('i.submitteddatetime', 'desc');
  if (status) query.where('s.inquirystatus', status);
  if (type && TYPE_NAMES[type]) query.where('t.inquirytype', TYPE_NAMES[type]);
  if (owner === 'Unassigned') query.whereNull('i.ownerstaffid');
  else if (owner) query.whereRaw(`${STAFF_LABEL} = ?`, [owner]);
  if (q) {
    const like = `%${q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    query.where((w) => w
      .whereRaw("c.contactfirst || ' ' || COALESCE(c.contactlast, '') ILIKE ?", [like])
      .orWhere('c.email', 'ilike', like)
      .orWhere('o.orgname', 'ilike', like)
      .orWhere('i.message', 'ilike', like));
  }
  return (await query).map(toInquiry);
}

const allInquiries = () => listInquiries();

/** One inquiry with its notes and status history (newest first). */
async function getInquiry(id) {
  const inquiryId = Number(id);
  if (!Number.isInteger(inquiryId)) return null;
  const row = await baseQuery().where('i.inquiryid', inquiryId).first();
  if (!row) return null;
  const inquiry = toInquiry(row);
  const [notes, history] = await Promise.all([
    db('note as n').join('staffuser as st', 'st.staffid', 'n.authorstaffid')
      .where('n.inquiryid', inquiryId)
      .select('n.noteid as seq', 'n.notedate as at', 'n.notetext as text', db.raw(`${STAFF_LABEL} AS author`)),
    db('statushistory as h').join('inquirystatus as s', 's.inquirystatusid', 'h.inquirystatusid')
      .leftJoin('staffuser as st', 'st.staffid', 'h.changedbystaffid')
      .where('h.inquiryid', inquiryId)
      // The automatic "New" row written when the form arrives is shown as "Inquiry received" instead.
      .whereNot((w) => w.where('s.inquirystatus', 'New').whereNull('h.changedbystaffid'))
      .select('h.statushistoryid as seq', 'h.historydate as at', 's.inquirystatus as status',
        db.raw(`COALESCE(${STAFF_LABEL}, 'System') AS author`)),
  ]);
  inquiry.notes = [
    ...notes.map((n) => ({ at: n.at, author: n.author, text: n.text, seq: n.seq, kind: 1 })),
    ...history.map((h) => ({ at: h.at, author: h.author, text: `Status set to ${h.status}.`, system: true, seq: h.seq, kind: 0 })),
  ].sort((a, b) => new Date(b.at) - new Date(a.at) || b.kind - a.kind || b.seq - a.seq);
  return inquiry;
}

/** Other inquiries from the same contact (repeat submitters, ADM-07). */
async function otherInquiries(inquiry) {
  const rows = await baseQuery().where('i.contactid', inquiry.contactId).whereNot('i.inquiryid', inquiry.id)
    .orderBy('i.submitteddatetime', 'desc');
  return rows.map(toInquiry);
}

// ---- Writing -----------------------------------------------------------------
/**
 * Save a Get Involved form submission. One transaction: the contact, the
 * organization, the inquiry and its picks are saved together or not at all.
 */
async function addInquiry(v) {
  return db.transaction(async (trx) => {
    const email = v.email.trim().toLowerCase();
    const { first, last } = splitName(v.name);

    // A returning visitor keeps one CONTACT row; their latest name and phone win.
    const [{ contactid }] = await trx('contact')
      .insert({ email, contactfirst: first || null, contactlast: last, phone: v.phone ? v.phone.slice(0, 30) : null })
      .onConflict('email')
      .merge({ contactfirst: trx.raw('EXCLUDED.contactfirst'), contactlast: trx.raw('EXCLUDED.contactlast'),
        phone: trx.raw('COALESCE(EXCLUDED.phone, contact.phone)') })
      .returning('contactid');

    // Organization: funders and businesses type "Organization, role";
    // universities type "University, program". Other types keep the text as their role.
    let orgId = null; let role = null; let program = null;
    const orgText = v.type === 'university' ? v.university : v.organization;
    if (ORG_TYPE_FOR[v.type] && orgText) {
      const { name, detail } = splitOrg(orgText);
      const orgType = await trx('orgtype').where('orgtype', ORG_TYPE_FOR[v.type]).first('orgtypeid');
      const [org] = await trx('organization').insert({ orgname: name, orgtypeid: orgType.orgtypeid })
        .onConflict('orgname').merge(['orgname']) // keeps the existing row and returns its ID
        .returning('orgid');
      orgId = org.orgid;
      if (v.type === 'university') program = detail; else role = detail;
    } else if (v.organization) {
      role = v.organization.slice(0, 100);
    }

    const lookup = (table, col, idCol, value) => trx.raw(`(SELECT ${idCol} FROM ${table} WHERE ${col} = ?)`, [value]);
    const [{ inquiryid }] = await trx('inquiry').insert({
      contactid,
      inquirytypeid: lookup('inquirytype', 'inquirytype', 'inquirytypeid', TYPE_NAMES[v.type]),
      inquirystatusid: lookup('inquirystatus', 'inquirystatus', 'inquirystatusid', 'New'),
      orgid: orgId,
      role,
      program,
      // Unknown countries fall back to "Other" so a form is never lost.
      countryid: trx.raw(`COALESCE((SELECT countryid FROM country WHERE country = ?),
                                   (SELECT countryid FROM country WHERE country = 'Other'))`, [v.country]),
      givingrangeid: v.givingRange ? lookup('givingrange', 'givingrange', 'givingrangeid', v.givingRange) : null,
      message: v.message,
      newsletteroptin: !!v.newsletter,
      consenttocontact: !!v.consent,
      sourcepage: (v.sourcePage || '/get-involved').slice(0, 255),
    }).returning('inquiryid');

    const pillarNames = v.pillars.map(pillarName).filter(Boolean).map((n) => n.toLowerCase());
    if (pillarNames.length) {
      await trx.raw(`INSERT INTO inquirypillar (inquiryid, pillarid)
                     SELECT ?, pillarid FROM pillar WHERE LOWER(pillar) = ANY(?)`, [inquiryid, pillarNames]);
    }
    const supportNames = v.support.map((s) => SUPPORT_NAMES[s]).filter(Boolean);
    if (supportNames.length) {
      await trx.raw(`INSERT INTO inquirysupport (inquiryid, supporttypeid)
                     SELECT ?, supporttypeid FROM supporttype WHERE supporttype = ANY(?)`, [inquiryid, supportNames]);
    }
    // First entry in the status history: the inquiry arrived as "New".
    await trx('statushistory').insert({ inquiryid, inquirystatusid: lookup('inquirystatus', 'inquirystatus', 'inquirystatusid', 'New') });

    if (v.newsletter) {
      await trx('newslettersubscriber').insert({ contactid, sourcepage: (v.sourcePage || '/get-involved').slice(0, 255) })
        .onConflict('contactid').merge({ unsubscribeddate: null }); // re-subscribing clears an old opt-out
    }
    return { id: inquiryid };
  });
}

/**
 * Staff update from the Inquiry Details form: status, owner and/or a note.
 * Returns { id } or null when the inquiry doesn't exist.
 */
async function updateInquiry(id, { status, owner, note }) {
  const inquiryId = Number(id);
  if (!Number.isInteger(inquiryId)) return null;
  return db.transaction(async (trx) => {
    const current = await trx('inquiry as i').join('inquirystatus as s', 's.inquirystatusid', 'i.inquirystatusid')
      .where('i.inquiryid', inquiryId).first('i.inquiryid', 's.inquirystatus', 'i.ownerstaffid').forUpdate();
    if (!current) return null;
    const staffId = await actingStaffId(trx);

    if (status && status !== current.inquirystatus) {
      const { inquirystatusid } = await trx('inquirystatus').where('inquirystatus', status).first('inquirystatusid');
      await trx('inquiry').where('inquiryid', inquiryId).update({
        inquirystatusid,
        // The first move away from "New" counts as the first staff response (5-business-day metric).
        firstresponsedate: trx.raw('COALESCE(firstresponsedate, CURRENT_DATE)'),
      });
      await trx('statushistory').insert({ inquiryid: inquiryId, inquirystatusid, changedbystaffid: staffId });
    }

    if (owner) {
      const ownerRow = owner === 'Unassigned' ? null
        : await trx('staffuser as st').whereRaw(`${STAFF_LABEL} = ?`, [owner]).first('st.staffid');
      const ownerId = ownerRow ? ownerRow.staffid : null;
      if (ownerId !== current.ownerstaffid) await trx('inquiry').where('inquiryid', inquiryId).update({ ownerstaffid: ownerId });
    }

    if (note && note.trim()) {
      if (!staffId) throw new Error('No active Admin staff member to record the note under.');
      await trx('note').insert({ inquiryid: inquiryId, authorstaffid: staffId, notetext: note.trim() });
    }
    return { id: inquiryId };
  });
}

// ---- Metrics -----------------------------------------------------------------
/** Count business days (Mon–Fri) between a date and now. */
function businessDaysSince(date) {
  let count = 0;
  const d = new Date(date);
  const now = new Date();
  while (d < now) {
    d.setDate(d.getDate() + 1);
    const day = d.getDay();
    if (day !== 0 && day !== 6 && d <= now) count++;
  }
  return count;
}

/** Inquiries still "New" after 5 business days (client requirement, IS 403 metric). */
const overdueFrom = (rows) => rows.filter((i) => i.status === 'New' && businessDaysSince(i.createdAt) >= 5);

module.exports = {
  listInquiries, allInquiries, getInquiry, otherInquiries, addInquiry, updateInquiry,
  staffOptions, businessDaysSince, overdueFrom,
  // exported for tests
  _splitName: splitName, _splitOrg: splitOrg, statuses: options.statuses,
};
