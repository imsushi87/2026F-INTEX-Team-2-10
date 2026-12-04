/**
 * services/content.js — Site management in PostgreSQL.
 *
 *   PAGECONTENT   one row per version of a page section. Editing adds Version + 1 as a
 *                 Draft; publishing (Editor/Admin) marks a version Published. The public
 *                 site shows the highest published Version of each Page + Section.
 *   STORY         Draft / Published / Withdrawn, about a project or business (or neither).
 *   STORYCONSENT  one row per person in the story; a minor needs a guardian.
 *   STORYPHOTO    photos (PHOTO) shown with the story; each has its own PHOTOCONSENT rows.
 *   PROJECT / BUSINESS   names, descriptions, status / stage, place and dates.
 *
 * Consent rule (brief + database context doc): a story or photo is public only if
 * someone gave consent and nobody has withdrawn it. Withdrawing never deletes the row.
 * Every change writes an AUDITLOG row.
 */
const db = require('./db');
const { audit } = require('./auth');
const sections = require('../data/page-sections');
const { photoUrl } = require('./field-entries');

// Thrown for problems the staff member can fix (empty title, missing consent...). Routes
// show its message on the form; any other error is a bug and becomes a 500 page.
class ContentError extends Error {}
// Trim user input and cut it to the column's VARCHAR length so inserts never fail on length.
const clean = (v, max) => String(v == null ? '' : v).trim().slice(0, max);
// SQL for "First Last" of a joined STAFFUSER row, or NULL when nobody is linked.
const staffName = (alias) => db.raw(`CASE WHEN ${alias}.staffid IS NULL THEN NULL ELSE ${alias}.stafffirst || ' ' || ${alias}.stafflast END`);
// One string key per page section, e.g. "home|hero", used in forms and lookups.
const keyOf = (page, section) => `${page}|${section}`;

// ---- PAGECONTENT ------------------------------------------------------------------

// Every PAGECONTENT version with who edited and published it, newest version first per section.
async function versionRows(trx = db) {
  return trx('pagecontent as pc')
    .leftJoin('staffuser as e', 'e.staffid', 'pc.editedbystaffid')
    .leftJoin('staffuser as p', 'p.staffid', 'pc.publishedbystaffid')
    .orderBy([{ column: 'pc.page' }, { column: 'pc.section' }, { column: 'pc.version', order: 'desc' }])
    .select('pc.pagecontentid as id', 'pc.page', 'pc.section', 'pc.version', 'pc.content', 'pc.status',
      { editedBy: staffName('e') }, 'pc.editeddate as editedDate', { publishedBy: staffName('p') }, 'pc.publisheddate as publishedDate');
}

/** Every editable section: the known ones (data/page-sections.js) plus any others in the table. */
async function pageSections() {
  const rows = await versionRows();
  const known = sections.map((s) => keyOf(s.page, s.section));
  const extra = [...new Set(rows.map((r) => keyOf(r.page, r.section)))].filter((k) => !known.includes(k));
  return [...known, ...extra].map((key) => {
    const [page, section] = key.split('|');
    const def = sections.find((s) => keyOf(s.page, s.section) === key);
    const versions = rows.filter((r) => r.page === page && r.section === section);
    const live = versions.find((v) => v.status === 'Published') || null;
    return {
      key, page, section, where: def ? def.where : 'Not shown on the public site yet',
      versions, live, latest: versions[0] || null,
      current: versions[0] ? versions[0].content : def ? def.text : '',
      hasDraft: !!(versions[0] && versions[0].status === 'Draft' && (!live || versions[0].version > live.version)),
    };
  });
}

// One section (with its version history) for the edit panel, or null if the key is unknown.
async function getPageSection(key) {
  return (await pageSections()).find((s) => s.key === key) || null;
}

/** Text for the public site: highest published Version, else the built-in default. */
async function publishedText() {
  const rows = await db('pagecontent as pc')
    .where('pc.status', 'Published')
    .distinctOn('pc.page', 'pc.section')
    .orderBy([{ column: 'pc.page' }, { column: 'pc.section' }, { column: 'pc.version', order: 'desc' }])
    .select('pc.page', 'pc.section', 'pc.content');
  const map = new Map(sections.map((s) => [keyOf(s.page, s.section), s.text]));
  rows.forEach((r) => map.set(keyOf(r.page, r.section), r.content));
  return (page, section) => map.get(keyOf(page, section)) || '';
}

/** Save new text as Version + 1, either as a Draft or straight to Published. */
async function savePageSection(key, text, action, staffId) {
  const [page, section] = String(key).split('|');
  const content = clean(text, 5000);
  if (!page || !section) throw new ContentError('Unknown page section.');
  if (!content) throw new ContentError('The text can’t be empty.');
  return db.transaction(async (trx) => {
    await trx.raw('SELECT pg_advisory_xact_lock(hashtext(?))', [key]); // two people saving at once get versions in turn
    const max = await trx('pagecontent').where({ page, section }).max({ v: 'version' }).first();
    const publish = action === 'publish';
    const [row] = await trx('pagecontent').insert({
      page, section, version: (max.v || 0) + 1, content, status: publish ? 'Published' : 'Draft',
      editedbystaffid: staffId, editeddate: trx.fn.now(),
      publishedbystaffid: publish ? staffId : null, publisheddate: publish ? trx.fn.now() : null,
    }).returning(['pagecontentid', 'version']);
    await audit(staffId, publish ? 'Publish' : 'Create', 'PAGECONTENT', `${row.pagecontentid} ${page}/${section} v${row.version}`, trx);
    return row;
  });
}

/** Publish an existing Draft version as it is (e.g. an Editor publishes a Viewer's... or their own draft). */
async function publishVersion(key, version, staffId) {
  const [page, section] = String(key).split('|');
  return db.transaction(async (trx) => {
    const row = await trx('pagecontent').where({ page, section, version: Number(version) || 0 }).forUpdate().first('pagecontentid', 'status');
    if (!row) throw new ContentError('That version no longer exists.');
    if (row.status === 'Published') throw new ContentError('That version is already published.');
    await trx('pagecontent').where('pagecontentid', row.pagecontentid).update({ status: 'Published', publishedbystaffid: staffId, publisheddate: trx.fn.now() });
    await audit(staffId, 'Publish', 'PAGECONTENT', `${row.pagecontentid} ${page}/${section} v${version}`, trx);
    return row;
  });
}

// ---- STORY ---------------------------------------------------------------------

// Base query for stories: joins what the list and edit screens show (project or business
// name, pillar, writer) and counts consent rows so the UI can warn before publishing.
const storyQuery = (trx = db) => trx('story as s')
  .leftJoin('project as p', 'p.projectid', 's.projectid')
  .leftJoin('pillar as pl', 'pl.pillarid', 'p.pillarid')
  .leftJoin('business as b', 'b.businessid', 's.businessid')
  .leftJoin('staffuser as w', 'w.staffid', 's.writtenbystaffid')
  .select('s.storyid as id', 's.storytitle as title', 's.storybody as body', 's.projectid as projectId', 's.businessid as businessId',
    's.fieldentryid as fieldEntryId', 's.storystatus as status', 's.publisheddate as publishedDate', { writtenBy: staffName('w') },
    db.raw('COALESCE(p.projectname, b.businessname) AS "targetName"'), 'pl.pillar as pillarName',
    db.raw('(SELECT COUNT(*)::int FROM storyconsent c WHERE c.storyid = s.storyid) AS "consentCount"'),
    db.raw('(SELECT COUNT(*)::int FROM storyconsent c WHERE c.storyid = s.storyid AND c.withdrawn) AS "withdrawnCount"'));

// All stories for the admin Stories tab, newest first.
async function listStories() {
  return (await storyQuery().orderBy('s.storyid', 'desc')).map((s) => ({ ...s, targetName: s.targetName || 'General' }));
}

// Photos for the given stories with their PHOTOCONSENT rows. isPublic = uploaded, at least
// one consent, and nobody withdrawn: the only photos the public site may show.
async function storyPhotos(storyIds, trx = db) {
  if (!storyIds.length) return [];
  const photos = await trx('storyphoto as sp').join('photo as ph', 'ph.photoid', 'sp.photoid').whereIn('sp.storyid', storyIds)
    .orderBy('sp.storyphotoid')
    .select('sp.storyid as storyId', 'ph.photoid as id', 'ph.photofile as file', 'ph.photocaption as caption', 'ph.photoalttext as altText', 'ph.uploadstatus as uploadStatus');
  const consents = photos.length ? await trx('photoconsent').whereIn('photoid', photos.map((p) => p.id)).orderBy('photoconsentid')
    .select('photoconsentid as id', 'photoid as photoId', 'consentfirst as consentFirst', 'consentlast as consentLast', 'isminor as isMinor',
      'guardianfirst as guardianFirst', 'guardianlast as guardianLast', 'consentdate as consentDate', 'consentmethod as consentMethod',
      'withdrawn', 'withdrawndate as withdrawnDate') : [];
  return photos.map((p) => {
    const rows = consents.filter((c) => c.photoId === p.id);
    return { ...p, photoFile: photoUrl(p.file), consents: rows, isPublic: p.uploadStatus === 'Uploaded' && rows.length > 0 && !rows.some((c) => c.withdrawn) };
  });
}

// One story with its consent records and photos, for the edit screen.
async function getStory(id) {
  const story = await storyQuery().where('s.storyid', Number(id) || 0).first();
  if (!story) return null;
  const consents = await db('storyconsent as c').leftJoin('staffuser as w', 'w.staffid', 'c.withdrawnbystaffid').where('c.storyid', story.id)
    .orderBy('c.storyconsentid')
    .select('c.storyconsentid as id', 'c.consentfirst as consentFirst', 'c.consentlast as consentLast', 'c.isminor as isMinor',
      'c.guardianfirst as guardianFirst', 'c.guardianlast as guardianLast', 'c.consentdate as consentDate', 'c.consentmethod as consentMethod',
      'c.withdrawn', 'c.withdrawndate as withdrawnDate', { withdrawnBy: staffName('w') });
  return { ...story, targetName: story.targetName || 'General', consents, photos: await storyPhotos([story.id]) };
}

/** "project:3" / "business:1" / "" -> { projectid, businessid } (a story is about at most one). */
async function parseTarget(target, trx) {
  const [kind, raw] = String(target || '').split(':');
  const id = Number(raw) || 0;
  if (kind === 'project' && await trx('project').where('projectid', id).first('projectid')) return { projectid: id, businessid: null };
  if (kind === 'business' && await trx('business').where('businessid', id).first('businessid')) return { projectid: null, businessid: id };
  return { projectid: null, businessid: null };
}

// New stories always start as Drafts; publishing is a separate, consent-checked step.
async function createStory({ title, body, target }, staffId) {
  const storytitle = clean(title, 100);
  const storybody = clean(body, 8000);
  if (!storytitle || !storybody) throw new ContentError('A story needs a title and some text.');
  return db.transaction(async (trx) => {
    const [row] = await trx('story').insert({
      storytitle, storybody, ...(await parseTarget(target, trx)), storystatus: 'Draft', writtenbystaffid: staffId,
    }).returning('storyid');
    await audit(staffId, 'Create', 'STORY', row.storyid, trx);
    return row.storyid;
  });
}

/** Edit a story; publishing needs at least one consent and none withdrawn. */
async function saveStory(id, { title, body, target, status }, staffId) {
  const storytitle = clean(title, 100);
  const storybody = clean(body, 8000);
  if (!storytitle || !storybody) throw new ContentError('A story needs a title and some text.');
  if (!['Draft', 'Published', 'Withdrawn'].includes(status)) throw new ContentError('Choose Draft, Published or Withdrawn.');
  return db.transaction(async (trx) => {
    const current = await trx('story').where('storyid', Number(id) || 0).forUpdate().first('storyid', 'storystatus', 'publisheddate');
    if (!current) throw new ContentError('That story no longer exists.');
    if (status === 'Published') {
      const c = await trx('storyconsent').where('storyid', current.storyid)
        .select(trx.raw('COUNT(*)::int AS n'), trx.raw('COUNT(*) FILTER (WHERE withdrawn)::int AS w')).first();
      if (!c.n) throw new ContentError('Add the consent of everyone in the story before publishing it.');
      if (c.w) throw new ContentError('Someone in this story has withdrawn consent, so it can’t be published.');
    }
    await trx('story').where('storyid', current.storyid).update({
      storytitle, storybody, ...(await parseTarget(target, trx)), storystatus: status,
      publisheddate: status === 'Published' ? (current.storystatus === 'Published' && current.publisheddate ? current.publisheddate : trx.fn.now()) : current.publisheddate,
    });
    const action = status === 'Published' && current.storystatus !== 'Published' ? 'Publish' : 'Update';
    await audit(staffId, action, 'STORY', `${current.storyid}${status !== current.storystatus ? ` ${current.storystatus} to ${status}` : ''}`, trx);
    return { id: current.storyid, published: action === 'Publish' };
  });
}

// Validate one consent form and turn it into STORYCONSENT columns. Children (IsMinor)
// must have a guardian's name; adults never store guardian names.
function checkConsent(form) {
  const c = {
    consentfirst: clean(form.consentFirst, 50), consentlast: clean(form.consentLast, 50), isminor: !!form.isMinor,
    guardianfirst: clean(form.guardianFirst, 50) || null, guardianlast: clean(form.guardianLast, 50) || null,
    consentmethod: ['Verbal', 'Written'].includes(form.consentMethod) ? form.consentMethod : null,
    consentdate: /^\d{4}-\d{2}-\d{2}$/.test(String(form.consentDate || '')) ? form.consentDate : null,
  };
  if (!c.consentfirst || !c.consentlast) throw new ContentError('Enter the first and last name of the person who gave consent.');
  if (!c.consentmethod) throw new ContentError('Choose how consent was given (verbal or written).');
  if (!c.consentdate || c.consentdate > new Date().toISOString().slice(0, 10)) throw new ContentError('Enter the date consent was given (not in the future).');
  if (c.isminor && (!c.guardianfirst || !c.guardianlast)) throw new ContentError('This person is a child: enter their parent or guardian’s name. The guardian gives consent.');
  if (!c.isminor) { c.guardianfirst = null; c.guardianlast = null; }
  return c;
}

// Record that one more person in the story agreed to it being shared.
async function addStoryConsent(storyId, form, staffId) {
  const c = checkConsent(form);
  return db.transaction(async (trx) => {
    const story = await trx('story').where('storyid', Number(storyId) || 0).first('storyid');
    if (!story) throw new ContentError('That story no longer exists.');
    const [row] = await trx('storyconsent').insert({ ...c, storyid: story.storyid, withdrawn: false }).returning('storyconsentid');
    await audit(staffId, 'Create', 'STORYCONSENT', `${row.storyconsentid} story ${story.storyid}`, trx);
    return row.storyconsentid;
  });
}

/** Someone withdraws consent: the story comes off the public site straight away (status Withdrawn). */
async function withdrawStoryConsent(consentId, staffId) {
  return db.transaction(async (trx) => {
    const row = await trx('storyconsent').where('storyconsentid', Number(consentId) || 0).forUpdate().first('storyconsentid', 'storyid', 'withdrawn');
    if (!row) throw new ContentError('That consent record no longer exists.');
    if (!row.withdrawn) {
      await trx('storyconsent').where('storyconsentid', row.storyconsentid).update({ withdrawn: true, withdrawndate: trx.fn.now(), withdrawnbystaffid: staffId });
      await audit(staffId, 'Update', 'STORYCONSENT', `${row.storyconsentid} withdrawn`, trx);
      const story = await trx('story').where('storyid', row.storyid).first('storystatus');
      if (story.storystatus === 'Published') {
        await trx('story').where('storyid', row.storyid).update({ storystatus: 'Withdrawn' });
        await audit(staffId, 'Update', 'STORY', `${row.storyid} Published to Withdrawn (consent withdrawn)`, trx);
      }
    }
    return row.storyid;
  });
}

/** Photos staff can add to a story: uploaded photos from approved field entries. */
async function photoChoices() {
  return db('photo as ph').join('entryphoto as ep', 'ep.photoid', 'ph.photoid')
    .join('fieldentry as fe', 'fe.fieldentryid', 'ep.fieldentryid').join('reviewstatus as rs', 'rs.reviewstatusid', 'fe.reviewstatusid')
    .where('rs.reviewstatus', 'Approved').orderBy('ph.photoid', 'desc')
    .distinct('ph.photoid as id', 'ph.photocaption as caption', 'ph.photoalttext as altText', 'fe.entrydate as entryDate');
}

// Attach a photo to a story. Adding the same photo twice is ignored (unique StoryID + PhotoID).
async function addStoryPhoto(storyId, photoId, staffId) {
  return db.transaction(async (trx) => {
    const story = await trx('story').where('storyid', Number(storyId) || 0).first('storyid');
    const photo = await trx('photo').where('photoid', Number(photoId) || 0).first('photoid');
    if (!story || !photo) throw new ContentError('Choose a photo to add.');
    const [row] = await trx('storyphoto').insert({ storyid: story.storyid, photoid: photo.photoid })
      .onConflict(['storyid', 'photoid']).ignore().returning('storyphotoid');
    if (row) await audit(staffId, 'Create', 'STORYPHOTO', `${row.storyphotoid} story ${story.storyid} photo ${photo.photoid}`, trx);
  });
}

// Detach a photo from a story. The PHOTO row itself is kept (it belongs to a field entry).
async function removeStoryPhoto(storyId, photoId, staffId) {
  return db.transaction(async (trx) => {
    const n = await trx('storyphoto').where({ storyid: Number(storyId) || 0, photoid: Number(photoId) || 0 }).del();
    if (n) await audit(staffId, 'Delete', 'STORYPHOTO', `story ${storyId} photo ${photoId}`, trx);
  });
}

/** Published stories for the public site: consent given, none withdrawn; only public photos. */
async function publicStories() {
  const stories = await storyQuery().where('s.storystatus', 'Published')
    .whereExists(db('storyconsent as c').whereRaw('c.storyid = s.storyid'))
    .whereNotExists(db('storyconsent as c').whereRaw('c.storyid = s.storyid').andWhere('c.withdrawn', true))
    .orderBy([{ column: 's.publisheddate', order: 'desc' }, { column: 's.storyid', order: 'desc' }]);
  const photos = await storyPhotos(stories.map((s) => s.id));
  return stories.map((s) => ({ ...s, photo: photos.find((p) => p.storyId === s.id && p.isPublic && p.photoFile) || null }));
}

// ---- PROJECT / BUSINESS ----------------------------------------------------------

// Validate the project/business form against the dropdown lists loaded from the
// database (services/catalog.js), so only real locations, pillars and statuses are saved.
function checkProgram(form, kind, lookups) {
  const out = { name: clean(form.name, 100), description: clean(form.description, 2000) || null };
  if (!out.name) throw new ContentError('Enter a name.');
  out.locationid = lookups.locations.some((l) => l.id === Number(form.locationId)) ? Number(form.locationId) : null;
  if (!out.locationid) throw new ContentError('Choose a location.');
  const date = (v) => (/^\d{4}-\d{2}-\d{2}$/.test(String(v || '')) ? v : null);
  out.startdate = date(form.startDate);
  out.enddate = date(form.endDate);
  if (out.startdate && out.enddate && out.enddate < out.startdate) throw new ContentError('The end date is before the start date.');
  if (kind === 'project') {
    out.status = lookups.projectStatuses.includes(form.statusOrStage) ? form.statusOrStage : null;
    out.pillarid = (lookups.pillarRows.find((p) => p.slug === form.pillar) || {}).id || null;
    if (!out.status) throw new ContentError('Choose a project status.');
    if (!out.pillarid) throw new ContentError('Choose a pillar.');
  } else {
    out.stage = lookups.businessStages.includes(form.statusOrStage) ? form.statusOrStage : null;
    if (!out.stage) throw new ContentError('Choose a business stage.');
  }
  return out;
}

/** Create (id = null) or update a PROJECT or BUSINESS. Names are unique. */
async function saveProgram(kind, id, form, lookups, staffId) {
  const v = checkProgram(form, kind, lookups);
  const table = kind === 'project' ? 'project' : 'business';
  const idCol = `${table}id`;
  const nameCol = `${table}name`;
  return db.transaction(async (trx) => {
    const taken = await trx(table).whereRaw(`LOWER(${nameCol}) = LOWER(?)`, [v.name]).whereNot(idCol, Number(id) || 0).first(idCol);
    if (taken) throw new ContentError(`Another ${kind} already has that name.`);
    const row = {
      [nameCol]: v.name, description: v.description, locationid: v.locationid, startdate: v.startdate, enddate: v.enddate,
    };
    if (kind === 'project') {
      row.pillarid = v.pillarid;
      row.projectstatusid = (await trx('projectstatus').where('projectstatus', v.status).first('projectstatusid')).projectstatusid;
    } else {
      row.businessstageid = (await trx('businessstage').where('businessstage', v.stage).first('businessstageid')).businessstageid;
    }
    if (id) {
      const n = await trx(table).where(idCol, Number(id) || 0).update(row);
      if (!n) throw new ContentError(`That ${kind} no longer exists.`);
      await audit(staffId, 'Update', table.toUpperCase(), id, trx);
      return Number(id);
    }
    const [created] = await trx(table).insert(row).returning(idCol);
    await audit(staffId, 'Create', table.toUpperCase(), created[idCol], trx);
    return created[idCol];
  });
}

module.exports = {
  ContentError,
  pageSections, getPageSection, publishedText, savePageSection, publishVersion,
  listStories, getStory, createStory, saveStory, addStoryConsent, withdrawStoryConsent,
  photoChoices, addStoryPhoto, removeStoryPhoto, publicStories,
  saveProgram,
};
