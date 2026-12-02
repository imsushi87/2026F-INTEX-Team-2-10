/**
 * data/programs.js — where SRCA works and what it runs, shaped like the database:
 * PROVINCE -> LOCATION -> PROJECT (has a pillar + PROJECTSTATUS) and BUSINESS
 * (has a BUSINESSSTAGE; a business is always Job creation, so it has no pillar).
 * METRICTYPE (with Unit) and EXCHANGERATE are here too.
 *
 * SAMPLE DATA: "Honiara WASH Stations", "Rise Café & Shave Ice" and "Rise Farms"
 * come from the team's database sample data; the other projects come from SRCA's
 * presentation. Locations are real towns but not confirmed project sites.
 * Replaced by SELECTs from these tables once PostgreSQL is connected.
 */
const provinces = [
  { id: 1, name: 'Guadalcanal' },
  { id: 2, name: 'Malaita' },
  { id: 3, name: 'Makira-Ulawa' },
];

const locations = [
  { id: 1, name: 'Honiara', provinceId: 1, lat: -9.4319, lng: 159.9556 },
  { id: 2, name: 'Tenaru', provinceId: 1, lat: -9.4167, lng: 160.0667 },
  { id: 3, name: 'Auki', provinceId: 2, lat: -8.7676, lng: 160.7034 },
  { id: 4, name: 'Kirakira', provinceId: 3, lat: -10.4544, lng: 161.9205 },
];

const projects = [
  { id: 1, name: 'Honiara WASH Stations', pillar: 'basic-needs', locationId: 1, status: 'Active', startDate: '2025-06-01',
    description: 'Water tank, toilet, shower and sink installed at members’ homes by local SR&C crews.' },
  { id: 2, name: 'Home Repairs & Cyclone Reinforcing', pillar: 'basic-needs', locationId: 3, status: 'Active', startDate: '2025-08-01',
    description: 'Repairing and cyclone-proofing homes for widows, the elderly and single parents.' },
  { id: 3, name: 'Food Support for Widows & Single Mothers', pillar: 'basic-needs', locationId: 1, status: 'Active', startDate: '2025-06-01',
    description: 'Regular food support for 65 widows and single mothers.' },
  { id: 4, name: 'School Fees Support', pillar: 'education', locationId: 1, status: 'Active', startDate: '2025-06-01',
    description: 'School fees from nursery to Form 7, plus uniforms and books.' },
  { id: 5, name: 'Student Mentoring', pillar: 'education', locationId: 3, status: 'Active', startDate: '2025-09-01',
    description: 'Mentoring and BYU Pathway support for students.' },
  { id: 6, name: 'HER Project', pillar: 'jobs', locationId: 4, status: 'Planned', startDate: null,
    description: 'Proposed with World Vision: women make and sell reusable pads, paired with menstrual health education.' },
];

const businesses = [
  { id: 1, name: 'Rise Café & Shave Ice', locationId: 1, stage: 'Pilot', startDate: '2026-11-01',
    description: 'Led by the SRCA women’s team. Looking for a location outside the hotels, such as Pematina Plaza or the port.',
    photo: { src: '/img/photos/cafe.webp', alt: 'SRCA team members meeting around a long table in a café', width: 675, height: 1071 } },
  { id: 2, name: 'Rise Farms', locationId: 2, stage: 'Pilot', startDate: '2026-11-01',
    description: 'Raising chickens, pigs and crops to sell in local markets. Poultry demand is high: one supplier imports all the day-old chicks.',
    photo: null },
];

// METRICTYPE. `showFor` is only an app hint (which numbers to offer first for
// each entry type); it is not a database column. Metrics stay a flexible list.
const metricTypes = [
  { id: 1, name: 'People served', unit: 'people', showFor: ['Visit', 'People served', 'Story'] },
  { id: 2, name: 'Households served', unit: 'households', showFor: ['Visit', 'People served'] },
  { id: 3, name: 'Students supported', unit: 'students', showFor: ['People served'] },
  { id: 4, name: 'Employees', unit: 'people', showFor: ['Business metrics'] },
  { id: 5, name: 'Hours worked', unit: 'hours', showFor: ['Business metrics'] },
  { id: 6, name: 'Monthly revenue', unit: 'SBD', showFor: ['Business metrics'] },
];

// EXCHANGERATE (rows are only added, never overwritten). SAMPLE rate from the ERD guide example.
const exchangeRates = [{ id: 1, effectiveDate: '2026-11-01', sbdPerUsd: 8.4, enteredBy: 'Grace Tuhaika' }];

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

module.exports = {
  provinces, locations, projects, businesses, metricTypes, exchangeRates,
  location, province, placeName, getProject, getBusiness, getMetricType, rateOn, fmtRevenue,
};
