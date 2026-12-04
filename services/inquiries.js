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
const { audit } = require('./auth');
const pillars = require('../data/pillars');
const options = require('../data/options');

// Form values are the lookup text itself ('Donor', 'Student projects'), so no
// mapping is needed. Pillars travel as slugs and are matched to PILLAR names.
const pillarSlug = (name) => (pillars.find((p) => p.name.toLowerCase() === String(name).toLowerCase()) || {}).slug || name;
const pillarName = (slug) => (pillars.find((p) => p.slug === slug) || {}).name;

/** Staff label used in owner dropdowns and lists, e.g. "Grace T." */
const STAFF_LABEL = "st.stafffirst || ' ' || LEFT(st.stafflast, 1) || '.'";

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
    .leftJoin('orgtype as ot', 'ot.orgtypeid', 'o.orgtypeid')
    .leftJoin('usstate as us', 'us.stateid', 'i.stateid')
    .leftJoin('givingrange as g', 'g.givingrangeid', 'i.givingrangeid')
    .leftJoin('staffuser as st', 'st.staffid', 'i.ownerstaffid')
    .select(
      'i.inquiryid', 'i.contactid', 'i.submitteddatetime', 'i.role', 'i.program', 'i.message',
      'i.newsletteroptin', 'i.consenttocontact', 'i.sourcepage', 'i.firstresponsedate', 'i.spamflag', 'i.archivedat',
      'c.email', 'c.contactfirst', 'c.contactlast', 'c.phone',
      't.inquirytype', 's.inquirystatus', 'co.country', 'us.state', 'o.orgname', 'ot.orgtype', 'g.givingrange',
      db.raw(`CASE WHEN st.staffid IS NULL THEN 'Unassigned' ELSE ${STAFF_LABEL} END AS owner`),
      // Many-to-many picks come back as arrays, so the list needs no extra queries.
      db.raw(`ARRAY(SELECT p.pillar FROM inquirypillar ip JOIN pillar p ON p.pillarid = ip.pillarid
                    WHERE ip.inquiryid = i.inquiryid ORDER BY p.pillarid) AS pillar_names`),
      db.raw(`ARRAY(SELECT x.supporttype FROM inquirysupport isu JOIN supporttype x ON x.supporttypeid = isu.supporttypeid
                    WHERE isu.inquiryid = i.inquiryid ORDER BY x.supporttypeid) AS support_names`)
    );
}

/** Turn a database row into the shape the views expect (names follow the columns). */
function toInquiry(r) {
  return {
    id: r.inquiryid,
    contactId: r.contactid,
    submittedAt: r.submitteddatetime,
    type: r.inquirytype,
    contact: { contactFirst: r.contactfirst || '', contactLast: r.contactlast || '' },
    name: [r.contactfirst, r.contactlast].filter(Boolean).join(' ') || r.email,
    email: r.email,
    phone: r.phone || '',
    orgName: r.orgname || '',
    orgType: r.orgtype || '',
    role: r.role || '',
    program: r.program || '',
    country: r.country,
    state: r.state || '',
    pillars: (r.pillar_names || []).map(pillarSlug),
    support: r.support_names || [],
    givingRange: r.givingrange || '',
    message: r.message,
    newsletterOptIn: r.newsletteroptin,
    consentToContact: r.consenttocontact,
    sourcePage: r.sourcepage || '',
    spamFlag: r.spamflag,
    archivedAt: r.archivedat,
    firstResponseDate: r.firstresponsedate,
    status: r.inquirystatus,
    owner: r.owner,
    notes: [],
    statusHistory: [],
  };
}

/** CRM list with optional search and filters (all values already validated by the route). */
async function listInquiries({ q, status, type, owner, pillar, spam, archived = false } = {}) {
  const query = baseQuery().orderBy('i.submitteddatetime', 'desc');
  if (archived === true) query.whereNotNull('i.archivedat');
  if (archived === false) query.whereNull('i.archivedat');
  if (!spam && archived !== true) query.where('i.spamflag', false);
  if (status) query.where('s.inquirystatus', status);
  if (type) query.where('t.inquirytype', type);
  if (pillar && pillarName(pillar)) {
    query.whereExists(db('inquirypillar as ip').join('pillar as p', 'p.pillarid', 'ip.pillarid')
      .whereRaw('ip.inquiryid = i.inquiryid').where('p.pillar', pillarName(pillar)));
  }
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

/** List inquiries with the caller’s visibility filters. */
const allInquiries = (opts = {}) => listInquiries(opts);

// InquiryID is a positive PostgreSQL INTEGER.
function parseInquiryId(id) {
  if (!/^\d+$/.test(String(id))) return null;
  const value = Number(id);
  return value >= 1 && value <= 2147483647 ? value : null;
}

/** One inquiry with its notes and status history (newest first). */
async function getInquiry(id) {
  const inquiryId = parseInquiryId(id);
  if (inquiryId === null) return null;
  const row = await baseQuery().where('i.inquiryid', inquiryId).first();
  if (!row) return null;
  const inquiry = toInquiry(row);
  const [notes, history] = await Promise.all([
    db('note as n').join('staffuser as st', 'st.staffid', 'n.authorstaffid')
      .where('n.inquiryid', inquiryId).orderBy([{ column: 'n.notedate', order: 'desc' }, { column: 'n.noteid', order: 'desc' }])
      .select('n.notedate as date', 'n.notetext as text', db.raw(`${STAFF_LABEL} AS author`)),
    db('statushistory as h').join('inquirystatus as s', 's.inquirystatusid', 'h.inquirystatusid')
      .leftJoin('staffuser as st', 'st.staffid', 'h.changedbystaffid')
      .where('h.inquiryid', inquiryId)
      .orderBy([{ column: 'h.historydate', order: 'desc' }, { column: 'h.statushistoryid', order: 'desc' }])
      .select('h.historydate as date', 's.inquirystatus as status', db.raw(`COALESCE(${STAFF_LABEL}, 'Website form') AS "changedBy"`)),
  ]);
  inquiry.notes = notes;
  inquiry.statusHistory = history;
  return inquiry;
}

/** Other inquiries from the same contact (repeat submitters, ADM-07). */
async function otherInquiries(inquiry) {
  const rows = await baseQuery().where('i.contactid', inquiry.contactId).whereNot('i.inquiryid', inquiry.id)
    .orderBy('i.submitteddatetime', 'desc');
  return rows.map(toInquiry);
}

// ---- Writing -----------------------------------------------------------------
// The application can roll out independently of the optional retry migration.
const supportsSubmissionTokens = () => db.schema.hasColumn('inquiry', 'submissiontoken');

/**
 * Save a Get Involved form submission. One transaction: the contact, the
 * organization, the inquiry and its picks are saved together or not at all.
 */
async function addInquiry(v) {
  return db.transaction(async (trx) => {
    const email = v.email.trim().toLowerCase();

    if (v.submissionToken) {
      // Serialize retries of the same submission before touching contacts or history.
      await trx.raw('SELECT pg_advisory_xact_lock(hashtextextended(?, 0))', [v.submissionToken]);
      const existing = await trx('inquiry').where('submissiontoken', v.submissionToken).first('inquiryid');
      if (existing) return { id: existing.inquiryid, created: false }; // a retry: no second auto-reply
    }

    // A returning visitor keeps one CONTACT row; their latest name and phone win.
    const [{ contactid }] = await trx('contact')
      .insert({ email, contactfirst: v.contactFirst || null, contactlast: v.contactLast || null, phone: v.phone || null })
      .onConflict('email')
      .merge({ contactfirst: trx.raw('EXCLUDED.contactfirst'), contactlast: trx.raw('EXCLUDED.contactlast'),
        phone: trx.raw('COALESCE(EXCLUDED.phone, contact.phone)') })
      .returning('contactid');

    // ORGANIZATION is a shared list: reuse the row when the name already exists.
    let orgId = null;
    if (v.orgName) {
      const orgType = await trx('orgtype').where('orgtype', v.orgType).first('orgtypeid');
      if (orgType) {
        const [org] = await trx('organization').insert({ orgname: v.orgName, orgtypeid: orgType.orgtypeid })
          .onConflict('orgname').merge(['orgname']) // keeps the existing row and returns its ID
          .returning('orgid');
        orgId = org.orgid;
      }
    }

    // USSTATE: add the state to the lookup the first time someone picks it.
    let stateId = null;
    if (v.state) {
      const [st] = await trx('usstate').insert({ state: v.state }).onConflict('state').merge(['state']).returning('stateid');
      stateId = st.stateid;
    }

    const lookup = (table, col, idCol, value) => trx.raw(`(SELECT ${idCol} FROM ${table} WHERE ${col} = ?)`, [value]);
    const [{ inquiryid }] = await trx('inquiry').insert({
      contactid,
      ...(v.submissionToken ? { submissiontoken: v.submissionToken } : {}),
      inquirytypeid: lookup('inquirytype', 'inquirytype', 'inquirytypeid', v.type),
      inquirystatusid: lookup('inquirystatus', 'inquirystatus', 'inquirystatusid', 'New'),
      orgid: orgId,
      role: v.role || null,
      program: v.program || null,
      // Unknown countries fall back to "Other" so a form is never lost.
      countryid: trx.raw(`COALESCE((SELECT countryid FROM country WHERE country = ?),
                                   (SELECT countryid FROM country WHERE country = 'Other'))`, [v.country]),
      stateid: stateId,
      givingrangeid: v.givingRange ? lookup('givingrange', 'givingrange', 'givingrangeid', v.givingRange) : null,
      message: v.message,
      newsletteroptin: !!v.newsletterOptIn,
      consenttocontact: !!v.consentToContact,
      sourcepage: (v.sourcePage || '/get-involved').slice(0, 255),
    }).returning('inquiryid');

    const pillarNames = v.pillars.map(pillarName).filter(Boolean).map((n) => n.toLowerCase());
    if (pillarNames.length) {
      await trx.raw(`INSERT INTO inquirypillar (inquiryid, pillarid)
                     SELECT ?, pillarid FROM pillar WHERE LOWER(pillar) = ANY(?)`, [inquiryid, pillarNames]);
    }
    if (v.support.length) {
      await trx.raw(`INSERT INTO inquirysupport (inquiryid, supporttypeid)
                     SELECT ?, supporttypeid FROM supporttype WHERE supporttype = ANY(?)`, [inquiryid, v.support]);
    }
    // First entry in the status history: the inquiry arrived as "New".
    await trx('statushistory').insert({ inquiryid, inquirystatusid: lookup('inquirystatus', 'inquirystatus', 'inquirystatusid', 'New') });

    if (v.newsletterOptIn) {
      await trx('newslettersubscriber').insert({ contactid, sourcepage: (v.sourcePage || '/get-involved').slice(0, 255) })
        .onConflict('contactid').merge({ unsubscribeddate: null }); // re-subscribing clears an old opt-out
    }
    return { id: inquiryid, created: true };
  });
}

/**
 * Staff update from the Inquiry Details form: status, owner and/or a note.
 * `staffId` is the signed-in staff member (from the session), credited on
 * STATUSHISTORY and NOTE rows. Every change also writes an AUDITLOG row in the same
 * transaction. Returns { id, assignedTo } (assignedTo = the new owner's StaffID when
 * the owner changed to a person, so the route can email them) or null when the
 * inquiry doesn't exist.
 */
async function updateInquiry(id, { status, owner, note, spamFlag, replied }, staffId) {
  const inquiryId = parseInquiryId(id);
  if (inquiryId === null) return null;
  if (!staffId) throw new Error('updateInquiry needs the signed-in StaffID');
  return db.transaction(async (trx) => {
    const current = await trx('inquiry as i').join('inquirystatus as s', 's.inquirystatusid', 'i.inquirystatusid')
      .where('i.inquiryid', inquiryId).first('i.inquiryid', 's.inquirystatus', 'i.ownerstaffid', 'i.spamflag').forUpdate();
    if (!current) return null;
    let assignedTo = null;

    if (status && status !== current.inquirystatus) {
      const { inquirystatusid } = await trx('inquirystatus').where('inquirystatus', status).first('inquirystatusid');
      await trx('inquiry').where('inquiryid', inquiryId).update({
        inquirystatusid,
        // The first move away from "New" counts as the first staff response (5-business-day metric).
        firstresponsedate: trx.raw('COALESCE(firstresponsedate, CURRENT_DATE)'),
      });
      await trx('statushistory').insert({ inquiryid: inquiryId, inquirystatusid, changedbystaffid: staffId });
      await audit(staffId, 'Update', 'INQUIRY', `${inquiryId} status ${current.inquirystatus} to ${status}`, trx);
    }

    if (owner) {
      const ownerRow = owner === 'Unassigned' ? null
        : await trx('staffuser as st').whereRaw(`${STAFF_LABEL} = ?`, [owner]).first('st.staffid');
      const ownerId = ownerRow ? ownerRow.staffid : null;
      if (ownerId !== current.ownerstaffid) {
        assignedTo = ownerId;
        await trx('inquiry').where('inquiryid', inquiryId).update({ ownerstaffid: ownerId });
        await audit(staffId, 'Update', 'INQUIRY', `${inquiryId} owner to ${ownerId ? owner : 'Unassigned'}`, trx);
      }
    }

    // "I've replied" sets the first reply date once (5-business-day metric).
    if (replied) {
      await trx('inquiry').where('inquiryid', inquiryId).update({ firstresponsedate: trx.raw('COALESCE(firstresponsedate, CURRENT_DATE)') });
      await audit(staffId, 'Update', 'INQUIRY', `${inquiryId} marked replied`, trx);
    }
    if (typeof spamFlag === 'boolean' && spamFlag !== current.spamflag) {
      await trx('inquiry').where('inquiryid', inquiryId).update({ spamflag: spamFlag });
      await audit(staffId, 'Update', 'INQUIRY', `${inquiryId} ${spamFlag ? 'marked spam' : 'not spam'}`, trx);
    }

    if (note && note.trim()) {
      const [{ noteid }] = await trx('note').insert({ inquiryid: inquiryId, authorstaffid: staffId, notetext: note.trim() }).returning('noteid');
      // The note text itself stays in NOTE; the log records who added which note to which inquiry.
      await audit(staffId, 'Create', 'NOTE', `${noteid} on inquiry ${inquiryId}`, trx);
    }
    return { id: inquiryId, assignedTo };
  });
}

/** Set archive state and audit the change atomically. Repeated requests are harmless. */
async function setInquiryArchived(id, archived, staffId) {
  const inquiryId = parseInquiryId(id);
  if (inquiryId === null) return null;

  return db.transaction(async (trx) => {
    const inquiry = await trx('inquiry').where({ inquiryid: inquiryId }).forUpdate().first('archivedat');
    if (!inquiry) return null;
    if (Boolean(inquiry.archivedat) !== archived) {
      await trx('inquiry').where({ inquiryid: inquiryId }).update({ archivedat: archived ? trx.fn.now() : null });
      await audit(staffId, 'Update', 'INQUIRY', `${inquiryId} ${archived ? 'archived' : 'restored'}`, trx);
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

/** Inquiries with no first reply after more than 5 business days (client requirement, IS 403 metric). */
const overdueFrom = (rows) => rows.filter((i) => !i.spamFlag && !i.firstResponseDate && businessDaysSince(i.submittedAt) > 5);

module.exports = {
  listInquiries, allInquiries, getInquiry, otherInquiries, addInquiry, updateInquiry, setInquiryArchived, supportsSubmissionTokens,
  staffOptions, businessDaysSince, overdueFrom,
  statuses: options.statuses,
};
