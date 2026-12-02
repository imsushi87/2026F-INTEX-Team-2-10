/**
 * data/businesses.js — SRCA-owned businesses and pilots (from SRCA's presentation).
 * Status values: 'Planning' | 'Pilot' | 'Proposed' | 'Self-sustaining'.
 * Later this comes from the businesses table and field-app business metrics.
 */
module.exports = [
  {
    id: 'cafe',
    name: 'Café & Shave Ice Shop',
    status: 'Planning',
    pillar: 'jobs',
    summary: 'Led by the SRCA women’s team. Looking for a location outside the hotels, such as Pematina Plaza or the port.',
    progress: 'Rent quotes and a forecast are in progress.',
    photo: { src: '/img/photos/cafe.webp', alt: 'SRCA team members meeting around a long table in a café', width: 675, height: 1071 },
  },
  {
    id: 'farming',
    name: 'Farming & Gardens',
    status: 'Planning',
    pillar: 'jobs',
    summary: 'Raising chickens, pigs and crops to sell in local markets. Poultry demand is high: one supplier imports all the day-old chicks.',
    progress: '6-month pilot being prepared.',
    photo: null,
  },
  {
    id: 'her-project',
    name: 'HER Project (with World Vision)',
    status: 'Proposed',
    pillar: 'jobs',
    summary: 'Women make and sell reusable sanitary pads, paired with menstrual health education for girls in Makira Province.',
    progress: 'Possible pilot under discussion.',
    photo: null,
  },
];
