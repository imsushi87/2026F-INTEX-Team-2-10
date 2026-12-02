/**
 * data/map-sites.js — locations shown on the Impact Map.
 *
 * SAMPLE DATA: SRCA has not yet supplied exact project locations. These points
 * use real towns where the presentation says work happens (Honiara, Makira) or
 * is likely, so the map can be designed and tested. FIELD-07/08 will replace
 * this file with approved field entries (GPS captured by the field app).
 */
module.exports = [
  { id: 1, name: 'Honiara WASH stations', pillar: 'basic-needs', lat: -9.4319, lng: 159.9556, province: 'Honiara',
    detail: 'Water tank, toilet, shower and sink installed at members’ homes.', result: 'Sample: 40 people with safe water', photo: '/img/photos/water.webp' },
  { id: 2, name: 'School fees support, Honiara', pillar: 'education', lat: -9.4436, lng: 159.9729, province: 'Honiara',
    detail: 'School fees, uniforms and books for children in member families.', result: 'Sample: 310 students supported', photo: null },
  { id: 3, name: 'Café & shave ice pilot (planned)', pillar: 'jobs', lat: -9.4275, lng: 159.9590, province: 'Honiara',
    detail: 'SRCA-owned pilot led by the women’s team.', result: 'Planning: location search in progress', photo: '/img/photos/cafe.webp' },
  { id: 4, name: 'Home repairs, Auki', pillar: 'basic-needs', lat: -8.7676, lng: 160.7034, province: 'Malaita',
    detail: 'Repairing and cyclone-proofing homes for widows and the elderly.', result: 'Sample: 6 homes repaired', photo: '/img/photos/building.webp' },
  { id: 5, name: 'HER Project (proposed), Kirakira', pillar: 'jobs', lat: -10.4544, lng: 161.9205, province: 'Makira-Ulawa',
    detail: 'Proposed with World Vision: reusable pads business and menstrual health education.', result: 'Proposed pilot', photo: null },
  { id: 6, name: 'Farming & gardens pilot (planned)', pillar: 'jobs', lat: -9.4500, lng: 160.0500, province: 'Guadalcanal',
    detail: 'Poultry, pigs and crops for local markets.', result: 'Planning', photo: null },
  { id: 7, name: 'Student mentoring, Gizo', pillar: 'education', lat: -8.1030, lng: 156.8419, province: 'Western',
    detail: 'Mentoring and supplies for students.', result: 'Sample: 45 students', photo: null },
];
