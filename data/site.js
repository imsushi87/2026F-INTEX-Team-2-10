/**
 * data/site.js — organisation facts used across the public site.
 *
 * Everything here comes from SRCA's own presentation to the INTEX teams
 * ("Solomon Rise & Care – BYU IS Students", SR&C program data, Nov 2026)
 * or the INTEX kickoff deck. Items marked TODO need SRCA to confirm or supply.
 *
 * Headline stats live here for now with their source and as-of date. WEB-03 /
 * FIELD-08 will replace them with figures calculated from approved field
 * entries in PostgreSQL; the templates only need the same { value, label } shape.
 */
module.exports = {
  name: 'Solomon Rise & Care Association',
  shortName: 'SR&C',
  founded: 2025,
  base: 'Honiara, Solomon Islands',

  // Official mission statement from SRCA's presentation.
  mission:
    'Uplift families in the Solomon Islands by bridging the gap between need and opportunity, with dignity, faith and self-reliance.',

  // TODO(SRCA): confirm the named contact person and the public email/phone.
  contact: {
    name: 'Contact name to be confirmed',
    role: 'Partnerships & donor relations',
    email: 'hello@example.org',
    location: 'Honiara, Guadalcanal, Solomon Islands',
    responseTime: 'We reply within 5 business days.',
  },

  impact: {
    asOf: 'November 2026',
    source: 'SR&C program data',
    headline: [
      { value: '977', label: 'children and youth kept in school this year', pillar: 'education' },
      { value: '105', label: 'WASH stations built, serving 450+ people', pillar: 'basic-needs' },
      { value: '110', label: 'local employees on SR&C crews and teams', pillar: 'jobs' },
    ],
    more: [
      { value: '65', label: 'widows and single mothers receiving food support' },
      { value: '600+', label: 'microloans made (and lessons learned)' },
    ],
  },

  whoWeServe:
    'Members of The Church of Jesus Christ of Latter-day Saints in the Solomon Islands, and others in the community when Church leaders direct.',
  howNeedsAreFound:
    'Local Church leaders, Relief Society sisters and ministering visits identify the families most in need.',
  howItsRun:
    'A local team based in Honiara. Funded mainly by Orchard Charities to date, with plans to grow the donor base and generate revenue.',

  // ORGANIZATION rows with ShowOnPartnerList = true (OrgName, OrgType, OrgWebsite, PartnerSince).
  partners: [
    { orgName: 'Orchard Charities', orgType: 'Foundation', orgWebsite: null, partnerSince: '2025' },
    { orgName: 'BYU Pathway', orgType: 'University', orgWebsite: 'https://www.byupathway.edu', partnerSince: '2025' },
    { orgName: 'The Church of Jesus Christ of Latter-day Saints', orgType: 'Church', orgWebsite: 'https://www.churchofjesuschrist.org', partnerSince: '2025' },
    { orgName: 'World Vision', orgType: 'NGO', orgWebsite: 'https://www.worldvision.org', partnerSince: null }, // proposed HER Project partner
  ],

  // TODO(SRCA): BOARDMEMBER rows (MemberFirst, MemberLast, Title, Bio, Photo, DisplayOrder).
  boardMembers: [
    { memberFirst: 'Founder', memberLast: '(to be confirmed)', title: 'Founding couple', bio: 'SR&C was founded in 2025 by a couple serving a mission in the Solomon Islands.', photo: null, displayOrder: 1 },
    { memberFirst: 'Board member', memberLast: '(to be confirmed)', title: 'Board of directors', bio: 'Profile to be supplied by SR&C.', photo: null, displayOrder: 2 },
    { memberFirst: 'Honiara team lead', memberLast: '(to be confirmed)', title: 'Local operations', bio: 'Profile to be supplied by SR&C.', photo: null, displayOrder: 3 },
  ],

  // DOCUMENT rows (DocumentTitle, Year, DocumentType, File). `file: null` shows "Coming soon".
  documents: [
    { title: 'Registration and legal status', year: 2025, type: 'Legal', file: null },
    { title: 'Governance and board policies', year: 2026, type: 'Governance', file: null },
    { title: 'Annual report', year: 2026, type: 'Annual report', file: null },
  ],

  // Where the money goes: shown as program areas until audited figures exist.
  // TODO(SRCA): replace with real percentages from the first annual report.
  fundingUse: [
    { area: 'Education', detail: 'School fees (nursery to Form 7), uniforms, books and mentoring' },
    { area: 'Clean water & shelter', detail: 'WASH stations, home repairs, cyclone reinforcing and food support' },
    { area: 'Job creation', detail: 'Wages and start-up costs for SR&C-owned pilot businesses' },
    { area: 'Operations', detail: 'Local Honiara team, transport and reporting' },
  ],
};
