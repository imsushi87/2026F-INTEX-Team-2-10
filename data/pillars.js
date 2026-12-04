/**
 * data/pillars.js — the three SRCA pillars of focus.
 *
 * One source of truth for pillar names, slugs and copy. Used by the homepage
 * cards, the Our Work page sections, map filters, and admin dropdowns.
 * Facts come from SRCA's presentation (SR&C program data, Nov 2026).
 */
module.exports = [
  {
    slug: 'education',
    name: 'Education',
    color: 'blue',
    icon: 'education.svg',
    photo: {
      src: '/img/photos/business-class.webp',
      alt: 'Participants sit around tables at an SR&C small business class',
      width: 720,
      height: 540,
      caption: 'An SR&C small business class.',
    },
    result: { metric: 'Students served', label: 'students served' },
    summary: 'Paying school fees and providing essentials so children in the Solomon Islands can stay in school.',
    problem: 'In the Solomon Islands, families pay school fees. Without help, many children simply can’t attend.',
    points: [
      ['School fees', 'Nursery through Form 7, the local equivalent of K–12'],
      ['Church funds', 'An authorized provider of Church P-13 education funds'],
      ['Essentials', 'Uniforms, books and supplies for families with no income'],
      ['Mentoring', 'Encouraging academic and spiritual growth, with BYU Pathway'],
    ],
  },
  {
    slug: 'basic-needs',
    name: 'Clean water & shelter',
    shortName: 'clean water & shelter',
    color: 'green',
    icon: 'basic-needs.svg',
    photo: { src: '/img/photos/water-tank-women.webp', alt: 'Janis Lindley with local residents beside a new water tank donated by The Church of Jesus Christ of Latter-day Saints', width: 600, height: 800 },
    result: { metric: 'People served', label: 'people served' },
    summary: 'Building water and sanitation stations, repairing homes, and feeding families with no other support.',
    problem: 'Safe water, a sound roof and enough food come before school or work can.',
    points: [
      ['Clean water', 'WASH stations at members’ homes: a water tank, toilet, shower and sink'],
      ['Safe homes', 'Repairing homes for widows, the elderly and single parents, and reinforcing them against cyclones'],
      ['Food support', '65 widows and single mothers with no way to earn a living and no family to help'],
      ['Local crews', 'SR&C crews do the building, so this work also creates jobs'],
    ],
  },
  {
    slug: 'jobs',
    name: 'Job creation',
    shortName: 'job creation',
    color: 'gold',
    icon: 'jobs.svg',
    photo: { src: '/img/photos/building.webp', alt: 'SR&C crew members laying concrete blocks for a foundation', width: 510, height: 912 },
    result: { metric: 'Employees', label: 'employees at SR&C businesses' },
    summary: 'A job first, then a business: SR&C starts businesses, hires locally, and teaches people to work before they run their own.',
    problem: 'About 9,000 young Solomon Islanders enter the job market each year, but only about 2,100 formal jobs are created.',
    points: [
      ['What we learned', 'Most of 600+ microloans didn’t succeed: most borrowers had never held a job'],
      ['Our new model', 'A job first, then a business'],
      ['SR&C-owned pilots', 'Two 6-month pilots: a café / shave ice shop and farming & gardens'],
      ['Local employees', '110 people on SR&C teams, including many local leaders'],
    ],
  },
];
