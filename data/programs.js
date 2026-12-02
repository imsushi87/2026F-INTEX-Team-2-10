/**
 * data/programs.js — display-only extras for places, projects and businesses that the
 * approved database has no column for. Everything else (names, descriptions, status,
 * stage, pillar, location, metric types, exchange rates) comes from PostgreSQL:
 * see services/catalog.js.
 *
 * - Map pins: approximate town centre for each LOCATION (LocationID -> lat/lng), used
 *   on the Impact Map until a project or business has an approved field entry with GPS.
 * - Business photo for the public profile card (BusinessID -> image).
 * - Which metrics the field app offers first for each entry type (METRICTYPE name).
 */
const locationPins = {
  1: { lat: -9.428, lng: 159.931 }, // White River
  2: { lat: -9.431, lng: 159.952 }, // Point Cruz
  3: { lat: -8.768, lng: 160.703 }, // Auki
  4: { lat: -9.417, lng: 160.082 }, // Tenaru
  5: { lat: -10.4544, lng: 161.9205 }, // Kirakira
};
const HONIARA = { lat: -9.4333, lng: 159.95 }; // fallback for a new location with no pin yet

const businessPhotos = {
  1: { src: '/img/photos/cafe.webp', alt: 'SR&C team members meeting around a long table in a café', width: 675, height: 1071 },
};

const metricHints = {
  'People served': ['Visit', 'People served', 'Story'],
  'Students served': ['People served'],
  Employees: ['Business metrics'],
  Hours: ['Business metrics'],
  'Monthly revenue': ['Business metrics'],
};

module.exports = { locationPins, HONIARA, businessPhotos, metricHints };
