/**
 * data/site.js — organisation facts used across the public site.
 *
 * Everything here comes from SRCA's own presentation to the INTEX teams
 * ("Solomon Rise & Care – BYU IS Students", SR&C program data, Nov 2026)
 * or the INTEX kickoff deck, plus SRCA's Company Profile and founders' bio
 * (shared with the INTEX teams on Box, Nov 2026). Items marked TODO need SRCA
 * to confirm or supply.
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
  motto: 'Rising Together, Caring Forever',
  // Registration from the Company Profile letterhead.
  registration: 'CT 134 of 2026 under the Charitable Trust Act',

  // Official mission statement from SRCA's presentation.
  mission:
    'Uplift families in the Solomon Islands by bridging the gap between need and opportunity, with dignity, faith and self-reliance.',

  // Public contact details from SRCA's Company Profile.
  // TODO(SRCA): confirm a named contact person for partnerships.
  contact: {
    name: 'Solomon Rise & Care office',
    role: 'Partnerships & donor relations',
    email: 'solomonriseandcare@gmail.com',
    phones: ['+677 715 0132', '+677 756 6868'],
    postal: 'PO Box 739, Honiara',
    location: 'Unit F, Ace Compound, Kukum Highway, Honiara, Solomon Islands',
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
    'A local team based in Honiara, guided by a committee that consults with donors and partners. Funded mainly by the Lindley family and Orchard Charities, with cash-based accounting and monthly reports to donors and authorities.',

  // Core values from the Company Profile.
  values: [
    { name: 'Faith in action', detail: 'Every effort is rooted in gospel-centred service.' },
    { name: 'Compassion', detail: 'We listen with empathy and act with respect.' },
    { name: 'Integrity', detail: 'Honesty and accountability guide all decisions.' },
    { name: 'Self-reliance', detail: 'We build capacity for families to sustain their own progress.' },
    { name: 'Family-centred support', detail: 'Strong families are the foundation of strong communities.' },
  ],

  // Founders' story from "SRCA Founders Bio" (Nov 2026). Shown as a feature on the About page.
  founders: {
    names: 'Corey and Janis Lindley',
    // Client photo "WASH Station.JPG" (Box): Corey and Janis with a crew member at a new WASH station.
    photo: {
      src: '/img/photos/founders-800.webp',
      srcset: '/img/photos/founders-480.webp 480w, /img/photos/founders-800.webp 800w',
      width: 800, height: 1067,
      alt: 'Corey and Janis Lindley standing with an SR&C crew member beside a newly built WASH station, a large blue water tank and concrete sink',
    },
    paragraphs: [
      'Corey and Janis Lindley have spent decades helping families around the world build lives of dignity and self-reliance. Together, and with the support of local Solomon Islander citizens, they founded and continue to fund Solomon Rise & Care Association to solve the complex set of humanitarian issues they saw while living in the Solomon Islands on an 18-month mission for The Church of Jesus Christ of Latter-day Saints.',
      'Corey built his career scaling billion-dollar businesses in the wellness industry, including Nu Skin Enterprises, where he was CFO, and doTERRA International, where he served as both CFO and CEO. Janis has founded and supports several charities, including Bridle Up Hope Mapleton, an equine therapy non-profit that helps girls and women build confidence and life skills.',
      'They love the people of the Solomon Islands and know that God loves them too. They feel a deep sense of stewardship over the resources God has blessed them with, and are committed to using a portion of them to help uplift communities in the Solomon Islands.',
      'Corey and Janis have 8 children and 31 grandchildren, and they enjoy running, horse riding, golf and time with their family.',
    ],
  },

  // ORGANIZATION rows with ShowOnPartnerList = true (OrgName, OrgType, OrgWebsite, PartnerSince).
  partners: [
    { orgName: 'Orchard Charities', orgType: 'Foundation', orgWebsite: null, partnerSince: '2025' },
    { orgName: 'BYU Pathway', orgType: 'University', orgWebsite: 'https://www.byupathway.edu', partnerSince: '2025' },
    { orgName: 'The Church of Jesus Christ of Latter-day Saints', orgType: 'Church', orgWebsite: 'https://www.churchofjesuschrist.org', partnerSince: '2025' },
    { orgName: 'World Vision', orgType: 'NGO', orgWebsite: 'https://www.worldvision.org', partnerSince: null }, // proposed HER Project partner
  ],

  // BOARDMEMBER rows (MemberFirst, MemberLast, Title, Bio, Photo, DisplayOrder).
  // TODO(SRCA): add other committee members and the Honiara team lead when SRCA supplies profiles.
  boardMembers: [
    { memberFirst: 'Corey', memberLast: 'Lindley', title: 'Co-founder and funder', bio: 'Former CFO of Nu Skin Enterprises and CFO and CEO of doTERRA International.', photo: '/img/photos/avatar-corey.webp', displayOrder: 1 },
    { memberFirst: 'Janis', memberLast: 'Lindley', title: 'Co-founder and funder', bio: 'Founder and supporter of several charities, including Bridle Up Hope Mapleton.', photo: '/img/photos/avatar-janis.webp', displayOrder: 2 },
  ],

  // Local team photo for the About page (client photo "Office Team").
  teamPhoto: {
    src: '/img/photos/office-team-1100.webp',
    srcset: '/img/photos/office-team-640.webp 640w, /img/photos/office-team-1100.webp 1100w',
    width: 1100, height: 825,
    alt: 'About twenty members of the SR&C office team posing together in their Honiara office',
    caption: 'The SR&C office team in Honiara.',
    heading: 'Our Honiara team',
    text: 'Day-to-day work is run by Solomon Islanders. SR&C employs active local Church members on its projects, so every build and program is both service and a livelihood. A committee guides decisions in consultation with donors and partners.',
  },

  // "From the field" gallery on Our Work. Client photos from Box, Nov 2026, chosen without
  // children as the subject (child photos need guardian consent first, see PHOTOCONSENT).
  fieldGallery: [
    { src: '/img/photos/gallery-repair-before.webp', caption: 'Before: a home of rusted, collapsing iron sheets', alt: 'A small home made of rusted, buckled corrugated iron, leaning and falling apart' },
    { src: '/img/photos/gallery-repair-after.webp', caption: 'After: a safe, raised home built by an SR&C crew', alt: 'A newly built raised wooden home painted bright blue, with a red veranda and water tank' },
    { src: '/img/photos/gallery-home-frame.webp', caption: 'Framing a new home on raised posts', alt: 'The timber frame of a new raised house under construction among banana trees' },
    { src: '/img/photos/gallery-crew-concrete.webp', caption: 'Pouring a concrete foundation', alt: 'Crew members and a volunteer smoothing wet concrete for a foundation on a hillside' },
    { src: '/img/photos/gallery-water-tank.webp', caption: 'A finished water tank and its crew', alt: 'An SR&C crew in hi-vis shirts standing in front of a new water tank' },
    { src: '/img/photos/gallery-bathroom.webp', caption: 'A new shower and toilet room', alt: 'Inside a newly finished bathroom with a tiled floor, shower and water heater' },
    { src: '/img/photos/gallery-crew-tank.webp', caption: 'Every build is also a paycheck for a local crew', alt: 'A building crew of about twelve men posing beside a newly built washroom and water tank' },
    { src: '/img/photos/gallery-home-rebuild.webp', caption: 'A homeowner inside her home as it is rebuilt', alt: 'A woman in a bright dress standing inside the new timber frame of her home' },
    { src: '/img/photos/gallery-blocks.webp', caption: 'Laying blocks for a new washroom', alt: 'Crew members and a volunteer laying concrete blocks on a rocky hillside' },
    { src: '/img/photos/gallery-tank-base.webp', caption: 'A new tank on its block base', alt: 'A tan water tank on a concrete block base beside a small green building' },
    { src: '/img/photos/gallery-washing.webp', caption: 'Clean water close to home', alt: 'A smiling woman beside washing tubs and a water tank outside her raised home' },
    { src: '/img/photos/gallery-field-officers.webp', caption: 'SR&C field officers', alt: 'Two smiling SR&C field officers in matching blue polo shirts on a veranda' },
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
