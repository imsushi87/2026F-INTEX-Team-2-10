/**
 * services/catalog.js — projects, businesses, places and dropdown lists, read from
 * PostgreSQL (PROVINCE, LOCATION, PILLAR, PROJECT, PROJECTSTATUS, BUSINESS,
 * BUSINESSSTAGE, METRICTYPE, ENTRYTYPE, EXCHANGERATE).
 *
 * load() returns one object with the lists plus small lookup helpers
 * (getProject, placeName, fmtRevenue...). Routes call it once per request; the tables
 * are tiny, and it means an edit in Site management shows up on the next page view.
 *
 * Pillars travel through the app as slugs ('education', 'basic-needs', 'jobs')
 * matched to PILLAR names in data/pillars.js. A business always counts as Job creation.
 */
const db = require('./db');
const pillars = require('../data/pillars');
const extras = require('../data/programs');

// PILLAR text from the database ("Education") -> the slug the site uses in URLs ("education").
const pillarSlug = (name) => (pillars.find((p) => p.name.toLowerCase() === String(name || '').toLowerCase()) || {}).slug || null;
// Dates from PostgreSQL arrive as JS Dates; the site and forms use YYYY-MM-DD text.
const isoDate = (d) => (d ? (d instanceof Date ? d.toISOString() : String(d)).slice(0, 10) : null);

// Load every lookup list the screens need in one go (in parallel), plus helper functions
// such as getProject and activeProjects. Called once per request, so changes made in
// Site management show up immediately.
async function load() {
  const [provinces, locations, projects, businesses, metricTypes, entryTypes, projectStatuses, businessStages, rates, pillarRows] = await Promise.all([
    db('province').orderBy('provinceid').select('provinceid as id', 'province as name'),
    db('location').orderBy('locationid').select('locationid as id', 'location as name', 'provinceid as provinceId'),
    db('project as p').join('pillar as pl', 'pl.pillarid', 'p.pillarid').join('projectstatus as s', 's.projectstatusid', 'p.projectstatusid')
      .orderBy('p.projectid').select('p.projectid as id', 'p.projectname as name', 'p.description', 'pl.pillar as pillarName', 'p.locationid as locationId',
        's.projectstatus as status', 'p.startdate as startDate', 'p.enddate as endDate'),
    db('business as b').join('businessstage as s', 's.businessstageid', 'b.businessstageid')
      .orderBy('b.businessid').select('b.businessid as id', 'b.businessname as name', 'b.description', 'b.locationid as locationId',
        's.businessstage as stage', 'b.startdate as startDate', 'b.enddate as endDate'),
    db('metrictype').orderBy('metrictypeid').select('metrictypeid as id', 'metrictype as name', 'unit'),
    db('entrytype').orderBy('entrytypeid').pluck('entrytype'),
    db('projectstatus').orderBy('projectstatusid').pluck('projectstatus'),
    db('businessstage').orderBy('businessstageid').pluck('businessstage'),
    db('exchangerate').orderBy('effectivedate').select('exchangerateid as id', 'effectivedate as effectiveDate', 'sbdperusd as sbdPerUsd'),
    db('pillar').orderBy('pillarid').select('pillarid as id', 'pillar as name'),
  ]);

  const locs = locations.map((l) => ({ ...l, ...(extras.locationPins[l.id] || extras.HONIARA) }));
  const exchangeRates = rates.map((r) => ({ ...r, effectiveDate: isoDate(r.effectiveDate) }));
  const location = (id) => locs.find((l) => l.id === Number(id)) || null;
  const province = (id) => provinces.find((p) => p.id === Number(id)) || null;
  const placeName = (locationId) => {
    const l = location(locationId);
    return l ? `${l.name}, ${(province(l.provinceId) || {}).name}` : '';
  };
  const rateOn = (date) => {
    const d = isoDate(date instanceof Date ? date : date || new Date().toISOString());
    return exchangeRates.filter((x) => x.effectiveDate <= d).pop() || exchangeRates[0] || { sbdPerUsd: 1 };
  };
  const fmtRevenue = (sbd, date) => {
    const usd = Math.round(sbd / rateOn(date).sbdPerUsd);
    return `SI$${Math.round(sbd).toLocaleString('en-US')} (about US$${usd.toLocaleString('en-US')})`;
  };

  const out = {
    provinces,
    locations: locs,
    projects: projects.map((p) => ({ ...p, pillar: pillarSlug(p.pillarName), startDate: isoDate(p.startDate), endDate: isoDate(p.endDate) })),
    businesses: businesses.map((b) => ({ ...b, pillar: 'jobs', startDate: isoDate(b.startDate), endDate: isoDate(b.endDate), photo: extras.businessPhotos[b.id] || null })),
    metricTypes: metricTypes.map((m) => ({ ...m, showFor: extras.metricHints[m.name] || [] })),
    entryTypes,
    projectStatuses,
    businessStages,
    exchangeRates,
    pillarRows: pillarRows.map((p) => ({ ...p, slug: pillarSlug(p.name) })),
    location,
    province,
    placeName,
    rateOn,
    fmtRevenue,
  };
  out.getProject = (id) => out.projects.find((p) => p.id === Number(id)) || null;
  out.getBusiness = (id) => out.businesses.find((b) => b.id === Number(id)) || null;
  out.getMetricType = (id) => out.metricTypes.find((m) => m.id === Number(id)) || null;
  // A PROJECT or BUSINESS has ended once its EndDate is today or earlier. Ended programs stay
  // in the database (field entries point to them) but the public site and field app hide them.
  out.today = () => new Date().toISOString().slice(0, 10);
  out.hasEnded = (item) => !!(item && item.endDate) && item.endDate <= out.today();
  out.activeProjects = () => out.projects.filter((p) => !out.hasEnded(p));
  out.activeBusinesses = () => out.businesses.filter((b) => !out.hasEnded(b));
  return out;
}

function openUniversityProjects() {
  return db('openproblem as o')
    .leftJoin('project as p', 'p.projectid', 'o.projectid')
    .leftJoin('business as b', 'b.businessid', 'o.businessid')
    .leftJoin('pillar as pl', 'pl.pillarid', 'p.pillarid')
    .where('o.problemstatus', 'Open')
    .where((query) => query.whereNull('p.enddate').orWhere('p.enddate', '>', db.raw('CURRENT_DATE')))
    .where((query) => query.whereNull('b.enddate').orWhere('b.enddate', '>', db.raw('CURRENT_DATE')))
    .orderBy([{ column: 'o.posteddate', order: 'desc' }, 'o.problemid'])
    .select('o.problemid as id', 'o.problemtitle as title', 'o.problemdescription as description',
      'pl.pillar as pillar', 'o.businessid as businessId',
      db.raw('COALESCE(p.projectname, b.businessname) AS "targetName"'));
}

module.exports = { load, pillarSlug, openUniversityProjects };
