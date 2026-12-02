/**
 * data/field-projects.js — projects and businesses field staff can record against.
 * SAMPLE list until the projects/businesses tables exist (DATA-08). The field
 * app gets this embedded in its page so the dropdown works offline.
 */
module.exports = [
  { id: 'wash-honiara', name: 'Honiara WASH stations', pillar: 'basic-needs' },
  { id: 'home-repairs', name: 'Home repairs & cyclone reinforcing', pillar: 'basic-needs' },
  { id: 'food-support', name: 'Food support for widows & single mothers', pillar: 'basic-needs' },
  { id: 'school-fees', name: 'School fees support', pillar: 'education' },
  { id: 'mentoring', name: 'Student mentoring', pillar: 'education' },
  { id: 'cafe', name: 'Café & shave ice shop (pilot)', pillar: 'jobs' },
  { id: 'farming', name: 'Farming & gardens (pilot)', pillar: 'jobs' },
  { id: 'her-project', name: 'HER Project (proposed)', pillar: 'jobs' },
];
