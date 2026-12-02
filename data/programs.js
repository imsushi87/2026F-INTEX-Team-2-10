/**
 * data/programs.js — where SRCA works and what it runs, shaped like the database:
 * PROVINCE -> LOCATION -> PROJECT (has a pillar + PROJECTSTATUS) and BUSINESS
 * (has a BUSINESSSTAGE; a business is always Job creation, so it has no pillar).
 * METRICTYPE (with Unit) and EXCHANGERATE are here too.
 *
 * SAMPLE DATA copied from database/srca_populate.sql (same IDs, names and dates),
 * so the site matches the database. lat/lng are app-only map pins (approximate
 * town centres); `photo` is display-only. Replaced by SELECTs later.
 */
const provinces = [
  { id: 1, name: 'Guadalcanal' },
  { id: 2, name: 'Malaita' },
  { id: 3, name: 'Makira-Ulawa' },
];

const locations = [
  { id: 1, name: 'White River', provinceId: 1, lat: -9.428, lng: 159.931 },
  { id: 2, name: 'Point Cruz', provinceId: 1, lat: -9.431, lng: 159.952 },
  { id: 3, name: 'Auki', provinceId: 2, lat: -8.768, lng: 160.703 },
  { id: 4, name: 'Tenaru', provinceId: 1, lat: -9.417, lng: 160.082 },
  { id: 5, name: 'Kirakira', provinceId: 3, lat: -10.4544, lng: 161.9205 },
];

// PillarID 1 = Clean water & shelter (slug basic-needs), 3 = Education.
const projects = [
  { id: 1, name: 'Honiara WASH Stations', pillar: 'basic-needs', locationId: 1, status: 'Active', startDate: '2026-01-15',
    description: 'Water tanks, toilets, showers and sinks at members’ homes' },
  { id: 2, name: 'Auki School Fees Program', pillar: 'education', locationId: 3, status: 'Active', startDate: '2025-02-01',
    description: 'School fees, uniforms and supplies for Auki families' },
  { id: 3, name: 'Cyclone Home Reinforcement', pillar: 'basic-needs', locationId: 5, status: 'Active', startDate: '2026-08-01',
    description: 'Repairing and reinforcing homes for widows, the elderly and single parents' },
];

const businesses = [
  { id: 1, name: 'Rise Café & Shave Ice', locationId: 2, stage: 'Pilot', startDate: '2026-10-01', endDate: '2027-03-31',
    description: 'SR&C-owned café and shave ice shop run by the women’s team',
    photo: { src: '/img/photos/cafe.webp', alt: 'SR&C team members meeting around a long table in a café', width: 675, height: 1071 } },
  { id: 2, name: 'Rise Farms', locationId: 4, stage: 'Pilot', startDate: '2026-10-15', endDate: '2027-04-15',
    description: 'Chickens, pigs and crops sold at local markets',
    photo: null },
];

// METRICTYPE. `showFor` is only an app hint (which numbers to offer first for
// each entry type); it is not a database column. Metrics stay a flexible list.
const metricTypes = [
  { id: 1, name: 'People served', unit: 'people', showFor: ['Visit', 'People served', 'Story'] },
  { id: 2, name: 'Students served', unit: 'students', showFor: ['People served'] },
  { id: 3, name: 'Employees', unit: 'people', showFor: ['Business metrics'] },
  { id: 4, name: 'Hours', unit: 'hours', showFor: ['Business metrics'] },
  { id: 5, name: 'Monthly revenue', unit: 'SBD', showFor: ['Business metrics'] },
];

// EXCHANGERATE (rows are only added, never overwritten).
const exchangeRates = [
  { id: 1, effectiveDate: '2026-09-01', sbdPerUsd: 8.45, enteredBy: 'Grace Tuhaika' },
  { id: 2, effectiveDate: '2026-11-01', sbdPerUsd: 8.4, enteredBy: 'Emily Carter' },
];

const location = (id) => locations.find((l) => l.id === id) || null;
const province = (id) => provinces.find((p) => p.id === id) || null;
const placeName = (locationId) => {
  const l = location(locationId);
  return l ? `${l.name}, ${(province(l.provinceId) || {}).name}` : '';
};
const getProject = (id) => projects.find((p) => p.id === Number(id)) || null;
const getBusiness = (id) => businesses.find((b) => b.id === Number(id)) || null;
const getMetricType = (id) => metricTypes.find((m) => m.id === Number(id)) || null;

/** Rate in effect on a date: latest EffectiveDate on or before it. */
function rateOn(date) {
  const d = String(date || new Date().toISOString()).slice(0, 10);
  const r = exchangeRates.filter((x) => x.effectiveDate <= d).sort((a, b) => b.effectiveDate.localeCompare(a.effectiveDate))[0];
  return r || exchangeRates[0];
}
/** "SI$3,200 (about US$381)" — revenue is stored in SBD, USD is calculated. */
function fmtRevenue(sbd, date) {
  const usd = Math.round(sbd / rateOn(date).sbdPerUsd);
  return `SI$${Math.round(sbd).toLocaleString('en-US')} (about US$${usd.toLocaleString('en-US')})`;
}

/** Today's date as YYYY-MM-DD (matches the DATE columns). */
const today = () => new Date().toISOString().slice(0, 10);
/** A PROJECT or BUSINESS has ended once its EndDate has passed (or is today). Ended programs
 *  stay in the database for history and reports, but the public site and field app hide them. */
const hasEnded = (item) => !!item.endDate && item.endDate <= today();
const activeProjects = () => projects.filter((p) => !hasEnded(p));
const activeBusinesses = () => businesses.filter((b) => !hasEnded(b));

module.exports = {
  provinces, locations, projects, businesses, metricTypes, exchangeRates,
  location, province, placeName, getProject, getBusiness, getMetricType, rateOn, fmtRevenue,
  today, hasEnded, activeProjects, activeBusinesses,
};
