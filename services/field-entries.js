/**
 * services/field-entries.js — field app entries in PostgreSQL.
 *
 *   FIELDENTRY    one report from the field app (exactly one PROJECT or BUSINESS)
 *   ENTRYMETRIC   one row per number (METRICTYPE gives the name and unit)
 *   PHOTO         the picture (PhotoFile is unique: named after the DeviceEntryID)
 *   ENTRYPHOTO    links a photo to its entry (PhotoNum = order)
 *   PHOTOCONSENT  one row per person pictured; a minor needs a guardian
 *
 * Sync rules (database context doc): the phone makes DeviceEntryID, so a retried
 * sync never creates a duplicate. Version starts at 1. If the phone edits an entry
 * that changed here (or was already reviewed), nothing is overwritten: staff see
 * both versions and choose, and the result is saved as Version + 1.
 *
 * The phone's competing copy has no column in the approved schema, so it is held in
 * server memory until staff choose (see `conflicts`). The phone keeps its own copy
 * too, so nothing is lost if the server restarts: the next sync raises it again.
 *
 * Only Approved entries count toward public results; a photo is public only if
 * none of its consent rows is withdrawn.
 */
const fs = require('fs');
const path = require('path');
const db = require('./db');
const { audit } = require('./auth');

// Photos are saved on the web server's disk for now. On Elastic Beanstalk each deploy
// starts a fresh disk, so these files are lost on deploy (docs/runbook.md); S3 is the fix.
const UPLOAD_DIR = path.join(__dirname, '..', 'uploads', 'field');
const conflicts = new Map(); // FieldEntryID -> phone version waiting for a staff decision

// URL tab names (lowercase) -> REVIEWSTATUS lookup values in the database.
const REVIEW = { pending: 'Pending', approved: 'Approved', rejected: 'Rejected' };
const slug = (status) => String(status || '').toLowerCase();

/** Public URL for a PHOTO.PhotoFile, or null if the file isn't on this server (yet). */
function photoUrl(file) {
  if (!file) return null;
  if (/^\/|^https?:\/\//.test(file)) return file;
  const safe = path.basename(file);
  return fs.existsSync(path.join(UPLOAD_DIR, safe)) ? `/uploads/field/${safe}` : null;
}

// Base query for the review screen: joins who recorded and reviewed the entry, its type,
// status, project or business, pillar and place, so each entry is one row.
const baseQuery = (trx = db) => trx('fieldentry as fe')
  .join('staffuser as rec', 'rec.staffid', 'fe.recordedbystaffid')
  .join('entrytype as et', 'et.entrytypeid', 'fe.entrytypeid')
  .join('reviewstatus as rs', 'rs.reviewstatusid', 'fe.reviewstatusid')
  .leftJoin('staffuser as rev', 'rev.staffid', 'fe.reviewedbystaffid')
  .leftJoin('project as p', 'p.projectid', 'fe.projectid')
  .leftJoin('pillar as pl', 'pl.pillarid', 'p.pillarid')
  .leftJoin('business as b', 'b.businessid', 'fe.businessid')
  .leftJoin('location as l', 'l.locationid', db.raw('COALESCE(p.locationid, b.locationid)'))
  .leftJoin('province as pr', 'pr.provinceid', 'l.provinceid')
  .select(
    'fe.fieldentryid as id', 'fe.deviceentryid as deviceEntryId', 'fe.entrydate as entryDate', 'fe.recordedbystaffid as recordedById',
    db.raw("rec.stafffirst || ' ' || rec.stafflast AS \"recordedBy\""),
    'fe.projectid as projectId', 'fe.businessid as businessId', 'et.entrytype as entryType',
    'fe.latitude', 'fe.longitude', 'fe.note', 'rs.reviewstatus as reviewStatusName',
    db.raw("CASE WHEN rev.staffid IS NULL THEN NULL ELSE rev.stafffirst || ' ' || rev.stafflast END AS \"reviewedBy\""),
    'fe.revieweddate as reviewedDate', 'fe.rejectionreason as rejectionReason',
    'fe.createdondevice as createdOnDevice', 'fe.syncedat as syncedAt', 'fe.version',
    db.raw('COALESCE(p.projectname, b.businessname) AS "targetName"'), 'pl.pillar as pillarName',
    db.raw("CASE WHEN l.locationid IS NULL THEN '' ELSE l.location || ', ' || pr.province END AS place"),
  );

/** Adds metrics, photos (with consent rows) and any waiting conflict to entry rows. */
async function attachDetails(rows, trx = db) {
  if (!rows.length) return [];
  const ids = rows.map((r) => r.id);
  const [metrics, photos] = await Promise.all([
    trx('entrymetric as em').join('metrictype as mt', 'mt.metrictypeid', 'em.metrictypeid').whereIn('em.fieldentryid', ids)
      .orderBy('mt.metrictypeid').select('em.fieldentryid as entryId', 'em.metrictypeid as metricTypeId', 'em.metricvalue as value', 'mt.metrictype as name', 'mt.unit'),
    trx('entryphoto as ep').join('photo as ph', 'ph.photoid', 'ep.photoid').whereIn('ep.fieldentryid', ids)
      .orderBy(['ep.fieldentryid', 'ep.photonum']).select('ep.fieldentryid as entryId', 'ph.photoid as id', 'ph.photofile as file',
        'ph.photocaption as caption', 'ph.photoalttext as altText', 'ph.uploadstatus as uploadStatus'),
  ]);
  const consents = photos.length ? await trx('photoconsent as pc').leftJoin('staffuser as w', 'w.staffid', 'pc.withdrawnbystaffid')
    .whereIn('pc.photoid', photos.map((p) => p.id)).orderBy('pc.photoconsentid')
    .select('pc.photoconsentid as id', 'pc.photoid as photoId', 'pc.consentfirst as consentFirst', 'pc.consentlast as consentLast',
      'pc.isminor as isMinor', 'pc.guardianfirst as guardianFirst', 'pc.guardianlast as guardianLast', 'pc.consentdate as consentDate',
      'pc.consentmethod as consentMethod', 'pc.withdrawn', 'pc.withdrawndate as withdrawnDate',
      db.raw("CASE WHEN w.staffid IS NULL THEN NULL ELSE w.stafffirst || ' ' || w.stafflast END AS \"withdrawnBy\"")) : [];

  return rows.map((r) => {
    const { pillarName, reviewStatusName, ...rest } = r;
    const metricRows = metrics.filter((m) => m.entryId === r.id).map((m) => ({ metricTypeId: m.metricTypeId, value: m.value, type: { name: m.name, unit: m.unit } }));
    return {
      ...rest,
      reviewStatus: slug(reviewStatusName),
      targetKind: r.projectId ? 'Project' : 'Business',
      pillarName: r.projectId ? pillarName : 'Job creation', // businesses always count as Job creation
      metrics: metricRows.map(({ metricTypeId, value }) => ({ metricTypeId, value })),
      metricRows,
      photos: photos.filter((p) => p.entryId === r.id).map((p) => ({
        ...p, photoFile: photoUrl(p.file), consents: consents.filter((c) => c.photoId === p.id),
      })),
      conflict: conflicts.get(r.id) || null,
    };
  });
}

// Entries for one review tab (Pending / Approved / Rejected), newest first.
async function listFieldEntries(status) {
  const q = baseQuery().orderBy([{ column: 'fe.entrydate', order: 'desc' }, { column: 'fe.fieldentryid', order: 'desc' }]);
  if (REVIEW[status]) q.where('rs.reviewstatus', REVIEW[status]);
  return attachDetails(await q);
}

// One entry with all its details, or null.
async function getFieldEntry(id) {
  const row = await baseQuery().where('fe.fieldentryid', Number(id) || 0).first();
  return row ? (await attachDetails([row]))[0] : null;
}

// Numbers for the review tabs and the dashboard tile, e.g. { pending: 3, approved: 10, rejected: 1 }.
async function countByStatus() {
  const rows = await db('fieldentry as fe').join('reviewstatus as rs', 'rs.reviewstatusid', 'fe.reviewstatusid')
    .groupBy('rs.reviewstatus').select('rs.reviewstatus as status').count({ n: '*' });
  const counts = { pending: 0, approved: 0, rejected: 0 };
  rows.forEach((r) => { counts[slug(r.status)] = Number(r.n); });
  return counts;
}

// Look up a REVIEWSTATUS id by its text ('Pending', 'Approved', 'Rejected').
const reviewStatusId = async (name, trx) => (await trx('reviewstatus').where('reviewstatus', name).first('reviewstatusid')).reviewstatusid;

/** Approve or reject a Pending entry (Editor/Admin). Returns null if it isn't Pending. */
async function reviewFieldEntry(id, decision, reason, staffId) {
  if (!['approved', 'rejected'].includes(decision)) return null;
  return db.transaction(async (trx) => {
    const row = await trx('fieldentry as fe').join('reviewstatus as rs', 'rs.reviewstatusid', 'fe.reviewstatusid')
      .where('fe.fieldentryid', Number(id) || 0).forUpdate('fe').first('fe.fieldentryid', 'rs.reviewstatus');
    if (!row || row.reviewstatus !== 'Pending') return null;
    await trx('fieldentry').where('fieldentryid', row.fieldentryid).update({
      reviewstatusid: await reviewStatusId(REVIEW[decision], trx),
      reviewedbystaffid: staffId,
      revieweddate: trx.fn.now(),
      rejectionreason: decision === 'rejected' ? reason || 'No reason given' : null,
    });
    await audit(staffId, decision === 'approved' ? 'Approve' : 'Reject', 'FIELDENTRY', row.fieldentryid, trx);
    return { id: row.fieldentryid };
  });
}

function approvedMetrics() {
  return db('entrymetric as em')
    .join('fieldentry as fe', 'fe.fieldentryid', 'em.fieldentryid')
    .join('reviewstatus as rs', 'rs.reviewstatusid', 'fe.reviewstatusid')
    .join('metrictype as mt', 'mt.metrictypeid', 'em.metrictypeid')
    .where('rs.reviewstatus', 'Approved');
}

/** Latest approved value of a metric for a business (people employed, monthly revenue). */
async function latestBusinessMetric(businessId, metricName) {
  return approvedMetrics()
    .where({ 'fe.businessid': businessId, 'mt.metrictype': metricName })
    .orderBy([{ column: 'fe.entrydate', order: 'desc' }, { column: 'fe.fieldentryid', order: 'desc' }])
    .first('em.metricvalue as value', 'fe.entrydate as date');
}

/** Service counts add across reports; employment uses one headcount per business. */
async function approvedPillarResults(projectIds, businessIds) {
  const latestHeadcounts = approvedMetrics()
    .distinctOn('fe.businessid')
    .whereIn('fe.businessid', businessIds)
    .where('mt.metrictype', 'Employees')
    .orderBy(['fe.businessid', { column: 'fe.entrydate', order: 'desc' }, { column: 'fe.fieldentryid', order: 'desc' }])
    .select('em.metricvalue as value', 'fe.revieweddate');

  const [projects, employment] = await Promise.all([
    approvedMetrics()
      .join('project as p', 'p.projectid', 'fe.projectid')
      .whereIn('fe.projectid', projectIds)
      .whereIn('mt.metrictype', ['Students served', 'People served'])
      .groupBy('p.pillarid', 'mt.metrictype')
      .select('p.pillarid as pillarId', 'mt.metrictype as metric', db.raw('MAX(fe.revieweddate)::text AS "asOf"'))
      .sum({ value: 'em.metricvalue' }),
    db.from(latestHeadcounts.as('headcounts'))
      .select(db.raw('MAX(revieweddate)::text AS "asOf"'))
      .sum('value as value')
      .first(),
  ]);
  return { projects, employment };
}

/** Public report dates and counts. Private field notes and staff details stay in the portal. */
async function latestPublicReport(kind, targetId) {
  const report = await db('fieldentry as fe')
    .join('reviewstatus as rs', 'rs.reviewstatusid', 'fe.reviewstatusid')
    .where('rs.reviewstatus', 'Approved')
    .where(kind === 'business' ? 'fe.businessid' : 'fe.projectid', targetId)
    .orderBy([{ column: 'fe.entrydate', order: 'desc' }, { column: 'fe.fieldentryid', order: 'desc' }])
    .first('fe.fieldentryid as id', db.raw('fe.entrydate::text AS "entryDate", fe.revieweddate::text AS "reviewedDate"'));
  if (!report) return null;

  const metrics = await db('entrymetric as em')
    .join('metrictype as mt', 'mt.metrictypeid', 'em.metrictypeid')
    .where('em.fieldentryid', report.id)
    .orderBy('mt.metrictypeid')
    .select('mt.metrictype as name', 'mt.unit', 'em.metricvalue as value');
  return { entryDate: report.entryDate, reviewedDate: report.reviewedDate, metrics };
}

/**
 * Where to pin each project and business on the Impact Map: GPS and first public photo
 * from its latest APPROVED entry. A photo is public only if no consent row is withdrawn.
 */
async function approvedSites() {
  const rows = await db('fieldentry as fe').join('reviewstatus as rs', 'rs.reviewstatusid', 'fe.reviewstatusid')
    .where('rs.reviewstatus', 'Approved').whereNotNull('fe.latitude').whereNotNull('fe.longitude')
    .orderBy([{ column: 'fe.entrydate', order: 'desc' }, { column: 'fe.fieldentryid', order: 'desc' }])
    .select('fe.fieldentryid as id', 'fe.projectid as projectId', 'fe.businessid as businessId', 'fe.latitude', 'fe.longitude',
      db.raw('fe.revieweddate::text AS "reviewedDate"'),
      db.raw(`(SELECT json_build_object('file', ph.photofile, 'alt', ph.photoalttext)
               FROM entryphoto ep JOIN photo ph ON ph.photoid = ep.photoid
               WHERE ep.fieldentryid = fe.fieldentryid AND ph.uploadstatus = 'Uploaded'
                 AND EXISTS (SELECT 1 FROM photoconsent c WHERE c.photoid = ph.photoid)
                 AND NOT EXISTS (SELECT 1 FROM photoconsent c WHERE c.photoid = ph.photoid AND c.withdrawn)
               ORDER BY ep.photonum LIMIT 1) AS publicphoto`));
  const latest = (key, id) => {
    const row = rows.find((r) => r[key] === id);
    if (!row) return null;
    const { publicphoto, ...site } = row;
    return { ...site, photo: photoUrl(publicphoto?.file), photoAlt: publicphoto?.alt || '' };
  };
  return {
    forProject: (id) => latest('projectId', id),
    forBusiness: (id) => latest('businessId', id),
  };
}

// ---- Field app sync ------------------------------------------------------------

// One photo per entry, named after the phone-made ID, so a retried upload replaces
// the same file instead of creating a second one.
const photoFileName = (deviceEntryId) => `${deviceEntryId}-1.jpg`;

// Replace the entry's ENTRYMETRIC rows with the numbers from the phone.
async function writeMetrics(trx, entryId, metrics) {
  await trx('entrymetric').where('fieldentryid', entryId).del();
  // One row per metric type (UNIQUE (FieldEntryID, MetricTypeID)); the last value wins.
  const byType = new Map(metrics.map((m) => [m.metricTypeId, m.value]));
  if (byType.size) await trx('entrymetric').insert([...byType].map(([metrictypeid, metricvalue]) => ({ fieldentryid: entryId, metrictypeid, metricvalue })));
}

// Create or update the entry's PHOTO row (caption, alt text) and replace its
// PHOTOCONSENT rows. The image file itself arrives separately (attachFieldPhoto).
async function writePhoto(trx, entryId, deviceEntryId, photo, consents) {
  const existing = await trx('entryphoto').where({ fieldentryid: entryId }).orderBy('photonum').first('photoid');
  if (!photo) return;
  const fields = { photocaption: photo.caption || null, photoalttext: photo.altText || 'Photo from an SR&C field visit' };
  let photoId = existing && existing.photoid;
  if (photoId) {
    await trx('photo').where('photoid', photoId).update(fields);
    await trx('photoconsent').where('photoid', photoId).del();
  } else {
    [{ photoid: photoId }] = await trx('photo')
      .insert({ ...fields, photofile: photoFileName(deviceEntryId), uploadstatus: 'Pending', uploaddate: null })
      .returning('photoid');
    await trx('entryphoto').insert({ fieldentryid: entryId, photoid: photoId, photonum: 1 });
  }
  if (consents.length) {
    await trx('photoconsent').insert(consents.map((c) => ({
      photoid: photoId, consentfirst: c.consentFirst, consentlast: c.consentLast, isminor: c.isMinor,
      guardianfirst: c.isMinor ? c.guardianFirst : null, guardianlast: c.isMinor ? c.guardianLast : null,
      consentdate: c.consentDate, consentmethod: c.consentMethod, withdrawn: false,
    })));
  }
}

/**
 * Save an entry from the field app. Returns { entry: {id, version}, status }:
 *   'created'   new entry, now Pending review
 *   'duplicate' already had this exact Version (a retried send)
 *   'updated'   an edit made on the phone to an entry still Pending
 *   'conflict'  the entry changed here since the phone last saw it; staff choose
 */
async function saveFieldEntry(input, staffId) {
  return db.transaction(async (trx) => {
    const entryTypeId = (await trx('entrytype').where('entrytype', input.entryType).first('entrytypeid')).entrytypeid;
    const fields = {
      entrydate: input.entryDate, projectid: input.projectId, businessid: input.businessId, entrytypeid: entryTypeId,
      latitude: input.latitude, longitude: input.longitude, note: input.note || null,
    };
    const existing = await trx('fieldentry as fe').join('reviewstatus as rs', 'rs.reviewstatusid', 'fe.reviewstatusid')
      .where('fe.deviceentryid', input.deviceEntryId).forUpdate('fe')
      .first('fe.fieldentryid as id', 'fe.version', 'fe.recordedbystaffid', 'rs.reviewstatus');

    if (!existing) {
      const [row] = await trx('fieldentry').insert({
        ...fields, deviceentryid: input.deviceEntryId, recordedbystaffid: staffId,
        reviewstatusid: await reviewStatusId('Pending', trx), createdondevice: input.createdOnDevice, syncedat: trx.fn.now(), version: input.version || 1,
      }).onConflict('deviceentryid').ignore().returning(['fieldentryid', 'version']);
      if (!row) return { entry: null, status: 'duplicate' }; // a parallel retry got there first
      await writeMetrics(trx, row.fieldentryid, input.metrics);
      await writePhoto(trx, row.fieldentryid, input.deviceEntryId, input.photo, input.consents);
      await audit(staffId, 'Create', 'FIELDENTRY', row.fieldentryid, trx);
      return { entry: { id: row.fieldentryid, version: row.version }, status: 'created' };
    }
    if (existing.recordedbystaffid !== staffId) return { entry: null, status: 'forbidden' }; // someone else's DeviceEntryID
    const version = input.version || 1;
    if (version === existing.version) return { entry: existing, status: 'duplicate' };
    if (existing.reviewstatus !== 'Pending' || (input.baseVersion || 1) !== existing.version) {
      conflicts.set(existing.id, {
        receivedAt: new Date(), version, input,
        entryType: input.entryType, metrics: input.metrics, note: input.note,
      });
      return { entry: existing, status: 'conflict' };
    }
    await trx('fieldentry').where('fieldentryid', existing.id).update({ ...fields, version, syncedat: trx.fn.now() });
    await writeMetrics(trx, existing.id, input.metrics);
    await writePhoto(trx, existing.id, input.deviceEntryId, input.photo, input.consents);
    await audit(staffId, 'Update', 'FIELDENTRY', existing.id, trx);
    return { entry: { id: existing.id, version }, status: 'updated' };
  });
}

/** Is there an entry with this DeviceEntryID, recorded by this person? */
async function ownsDeviceEntry(deviceEntryId, staffId) {
  return !!(await db('fieldentry').where({ deviceentryid: deviceEntryId, recordedbystaffid: staffId }).first('fieldentryid'));
}

/** The photo file has been saved: mark PHOTO Uploaded (creating the row if the entry had none). */
async function attachFieldPhoto(deviceEntryId, staffId) {
  return db.transaction(async (trx) => {
    const entry = await trx('fieldentry').where('deviceentryid', deviceEntryId).first('fieldentryid');
    if (!entry) return null;
    const link = await trx('entryphoto').where('fieldentryid', entry.fieldentryid).orderBy('photonum').first('photoid');
    const fields = { uploadstatus: 'Uploaded', uploaddate: trx.fn.now(), uploadedbystaffid: staffId };
    if (link) {
      await trx('photo').where('photoid', link.photoid).update(fields);
    } else {
      const [{ photoid }] = await trx('photo')
        .insert({ ...fields, photofile: photoFileName(deviceEntryId), photoalttext: 'Photo from an SR&C field visit' })
        .onConflict('photofile').merge(fields).returning('photoid');
      await trx('entryphoto').insert({ fieldentryid: entry.fieldentryid, photoid, photonum: 1 }).onConflict(['fieldentryid', 'photoid']).ignore();
    }
    return entry.fieldentryid;
  });
}

/** Staff pick which version wins after a sync conflict; saved with Version + 1. */
async function resolveFieldConflict(id, keep, staffId) {
  const entryId = Number(id) || 0;
  const waiting = conflicts.get(entryId);
  if (!waiting) return null;
  await db.transaction(async (trx) => {
    const current = await trx('fieldentry').where('fieldentryid', entryId).forUpdate().first('version', 'deviceentryid');
    if (!current) return;
    const version = Math.max(current.version, waiting.version || 0) + 1;
    if (keep === 'phone') {
      const p = waiting.input;
      const entryTypeId = (await trx('entrytype').where('entrytype', p.entryType).first('entrytypeid')).entrytypeid;
      await trx('fieldentry').where('fieldentryid', entryId).update({
        entrydate: p.entryDate, projectid: p.projectId, businessid: p.businessId, entrytypeid: entryTypeId,
        latitude: p.latitude, longitude: p.longitude, note: p.note || null, version, syncedat: trx.fn.now(),
      });
      await writeMetrics(trx, entryId, p.metrics);
      await writePhoto(trx, entryId, current.deviceentryid, p.photo, p.consents);
    } else {
      await trx('fieldentry').where('fieldentryid', entryId).update({ version });
    }
    await audit(staffId, 'Update', 'FIELDENTRY', `${entryId} conflict: kept ${keep === 'phone' ? 'phone' : 'server'} version`, trx);
  });
  conflicts.delete(entryId);
  return getFieldEntry(entryId);
}

/** Someone pictured withdraws consent: the photo comes off the public site. Never deleted. */
async function withdrawPhotoConsent(consentId, staffId) {
  return db.transaction(async (trx) => {
    const row = await trx('photoconsent as pc').join('entryphoto as ep', 'ep.photoid', 'pc.photoid')
      .where('pc.photoconsentid', Number(consentId) || 0).first('pc.photoconsentid', 'pc.withdrawn', 'ep.fieldentryid');
    if (!row) return null;
    if (!row.withdrawn) {
      await trx('photoconsent').where('photoconsentid', row.photoconsentid)
        .update({ withdrawn: true, withdrawndate: trx.fn.now(), withdrawnbystaffid: staffId });
      await audit(staffId, 'Update', 'PHOTOCONSENT', `${row.photoconsentid} withdrawn`, trx);
    }
    return { entryId: row.fieldentryid };
  });
}

module.exports = {
  UPLOAD_DIR, photoUrl, photoFileName,
  listFieldEntries, getFieldEntry, countByStatus, reviewFieldEntry, latestBusinessMetric,
  approvedPillarResults, latestPublicReport, approvedSites,
  saveFieldEntry, ownsDeviceEntry, attachFieldPhoto, resolveFieldConflict, withdrawPhotoConsent,
};
