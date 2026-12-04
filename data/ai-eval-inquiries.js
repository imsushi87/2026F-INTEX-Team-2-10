/**
 * data/ai-eval-inquiries.js — the accuracy test set for AI inquiry triage.
 *
 * 36 realistic (made-up) inquiries, written to look like what SR&C's Get Involved
 * form receives, with the answer a careful staff member would give for each field.
 * They deliberately include hard cases: a wrong type picked on the form, gifts that
 * cross the $25,000 routing line, polite-sounding spam, and messages naming people
 * and phone numbers (which the privacy scrubber must remove before the AI sees them).
 *
 * Expected values follow data/ai-routing.js (owner = staff email, null for spam).
 * Run with: npm run ai:eval   (or Admin > AI > Run accuracy test on the live site)
 */
const ED = 'gtuhaika@srca.org';
const DR = 'ecarter@srca.org';
const PT = 'dfiu@srca.org';

const q = (id, form, expect) => ({
  id,
  inquiry: {
    type: form.type, contact: { contactFirst: form.first || 'Alex', contactLast: form.last || 'Smith' }, orgName: form.org || '',
    orgType: form.orgType || '', role: form.role || '', program: form.program || '', country: form.country || 'United States',
    givingRange: form.giving || '', support: form.support || [], pillars: form.pillars || [], message: form.message,
  },
  expect,
});

module.exports = [
  // ---- Individual donors ----
  q(1, { type: 'Donor', first: 'Mark', last: 'Jensen', giving: '$1,000 - $4,999', support: ['Funding'], pillars: ['education'],
    message: 'My wife and I served a mission in Honiara years ago. We would like to sponsor school fees for three or four children this year. How do we set that up?' },
  { type: 'Donor', pillar: 'education', value: 'Medium', spam: false, owner: DR }),
  q(2, { type: 'Donor', first: 'Linda', giving: 'Under $1,000', support: ['Funding'], pillars: ['basic-needs'],
    message: 'I saw your post about the water tanks. I can give $150 now and maybe a little each month. Is there a way to give monthly?' },
  { type: 'Donor', pillar: 'basic-needs', value: 'Low', spam: false, owner: DR }),
  q(3, { type: 'Donor', first: 'Robert', last: 'Hale', giving: '$5,000 - $24,999', support: ['Funding'], pillars: ['basic-needs', 'education'],
    message: 'Our family foundation is small but we set aside about $10,000 each December. We are interested in cyclone-proofing homes for widows. Please send details. You can call me on (801) 555-0144.' },
  { type: 'Donor', pillar: 'basic-needs', value: 'High', spam: false, owner: DR }),
  q(4, { type: 'Donor', first: 'Sione', country: 'New Zealand', support: ['Funding'], pillars: ['jobs'],
    message: 'Kia ora, I am Tongan living in Auckland. I would like to give something toward the cafe business so young people can get jobs. Not a lot, maybe NZ$200.' },
  { type: 'Donor', pillar: 'jobs', value: 'Low', spam: false, owner: DR }),
  q(5, { type: 'Donor', first: 'Karen', giving: '$25,000+', support: ['Funding'], pillars: ['education'],
    message: 'After selling our business we want to make a significant gift, likely $50,000 over two years, to keep children in school. Who should I speak with about reporting and accountability?' },
  { type: 'Donor', pillar: 'education', value: 'High', spam: false, owner: ED }),
  q(6, { type: 'Donor', first: 'Tom', support: ['Funding'], pillars: [],
    message: 'Hi, I gave $100 last month and never got a receipt for my taxes. Can you email one to me please?' },
  { type: 'Donor', pillar: 'none', value: 'Low', spam: false, owner: DR }),
  q(7, { type: 'Other', first: 'Jenny', giving: '$1,000 - $4,999', support: ['Funding'], pillars: ['basic-needs'],
    message: 'Our ward youth raised $2,300 from a fundraiser dinner and want it to go to food support for widows and single mothers in the Solomons.' },
  { type: 'Donor', pillar: 'basic-needs', value: 'Medium', spam: false, owner: DR }),
  q(8, { type: 'Donor', first: 'Paul', country: 'Australia', support: ['Funding', 'In-kind'], pillars: ['education'],
    message: 'I have about 200 children\'s books and some school bags I could ship from Brisbane, plus a small cash gift. Would that help?' },
  { type: 'Donor', pillar: 'education', value: 'Low', spam: false, owner: DR }),

  // ---- Foundations and funders ----
  q(9, { type: 'Funder', first: 'Margaret', org: 'Pacific Hope Foundation', orgType: 'Foundation', role: 'Program Officer', giving: '$25,000+', support: ['Funding'], pillars: ['basic-needs'],
    message: 'Pacific Hope Foundation is opening its 2027 grant round for WASH projects in Melanesia, with awards of $40,000 to $120,000. We would like to invite SR&C to apply and need a contact for the concept note.' },
  { type: 'Funder', pillar: 'basic-needs', value: 'High', spam: false, owner: ED }),
  q(10, { type: 'Funder', first: 'David', org: 'Kestrel Family Trust', orgType: 'Foundation', role: 'Trustee', giving: '$5,000 - $24,999', support: ['Funding'], pillars: ['jobs'],
    message: 'The trust funds small livelihood projects. We could consider $15,000 toward your farming pilot if you can share a budget and the results so far.' },
  { type: 'Funder', pillar: 'jobs', value: 'High', spam: false, owner: DR }),
  q(11, { type: 'Donor', first: 'Alice', org: 'Lindqvist Foundation', orgType: 'Foundation', role: 'Director', support: ['Funding'], pillars: ['education'],
    message: 'I direct a foundation that gives multi-year education grants, usually $30k-$60k per year. We heard about your school fees program from a mutual friend. Could we schedule a call?' },
  { type: 'Funder', pillar: 'education', value: 'High', spam: false, owner: ED }),
  q(12, { type: 'Funder', first: 'Grace', org: 'St Mark\'s Anglican Church', orgType: 'Church', role: 'Mission committee', giving: '$1,000 - $4,999', support: ['Funding'], pillars: ['basic-needs'],
    message: 'Our mission committee gives a yearly grant to one overseas project. This year it is about $3,000. Do you have a short project summary we could present?' },
  { type: 'Funder', pillar: 'basic-needs', value: 'Medium', spam: false, owner: DR }),
  q(13, { type: 'Funder', first: 'Hiro', org: 'Asia Pacific Development Fund', orgType: 'Foundation', role: 'Grants manager', country: 'Australia', support: ['Funding'], pillars: ['jobs', 'education'],
    message: 'We run an annual small grants program for youth employment. Grants are up to AUD 20,000. Applications close 31 January. Let us know if SR&C is a registered charity.' },
  { type: 'Funder', pillar: 'jobs', value: 'High', spam: false, owner: DR }),

  // ---- Universities ----
  q(14, { type: 'University', first: 'Kim', last: 'Nguyen', org: 'Brigham Young University', orgType: 'University', role: 'Professor', program: 'Information Systems', support: ['Student projects'], pillars: ['jobs'],
    message: 'Our capstone students could build an inventory and sales dashboard for the shave ice cafe pilot next semester. Would SR&C be willing to be a client?' },
  { type: 'University', pillar: 'jobs', value: 'Medium', spam: false, owner: PT }),
  q(15, { type: 'University', first: 'Ana', org: 'University of the South Pacific', orgType: 'University', role: 'Lecturer', program: 'Civil engineering', country: 'Other', support: ['Student projects', 'Expertise'], pillars: ['basic-needs'],
    message: 'My civil engineering students need a field project on rainwater harvesting. They could survey sites and design tank stands in Guadalcanal during their break.' },
  { type: 'University', pillar: 'basic-needs', value: 'Medium', spam: false, owner: PT }),
  q(16, { type: 'Volunteer/mentor', first: 'Josh', org: 'Utah State University', orgType: 'University', role: 'Student club president', program: 'Business', support: ['Student projects', 'Mentoring'], pillars: ['jobs'],
    message: 'Our entrepreneurship club (40 students) wants a semester-long project with a nonprofit, like writing a business plan for a new SR&C venture.' },
  { type: 'University', pillar: 'jobs', value: 'Medium', spam: false, owner: PT }),
  q(17, { type: 'University', first: 'Rachel', org: 'BYU-Hawaii', orgType: 'University', role: 'Research assistant', program: 'Education', support: ['Expertise'], pillars: ['education'],
    message: 'I am researching school retention in Pacific Island countries for my master\'s thesis. Could I interview someone from your education program?' },
  { type: 'University', pillar: 'education', value: 'Low', spam: false, owner: PT }),
  q(18, { type: 'Other', first: 'Ben', org: 'Southern Utah University', orgType: 'University', role: 'Service-learning coordinator', support: ['Student projects'], pillars: ['basic-needs'],
    message: 'We send a student service team abroad each summer and are looking for a partner in the Solomon Islands for home repair and WASH work in 2027.' },
  { type: 'University', pillar: 'basic-needs', value: 'Medium', spam: false, owner: PT }),

  // ---- Businesses ----
  q(19, { type: 'Business', first: 'Tom', org: 'Coral Sea Refrigeration', orgType: 'Business', role: 'Operations Manager', country: 'Australia', support: ['In-kind'], pillars: ['jobs'],
    message: 'We are replacing two commercial freezers and could donate the old ones (working) plus shipping to Honiara for the cafe.' },
  { type: 'Business', pillar: 'jobs', value: 'Medium', spam: false, owner: PT }),
  q(20, { type: 'Business', first: 'Lisa', org: 'Honiara Hardware Ltd', orgType: 'Business', role: 'Owner', country: 'Solomon Islands', support: ['In-kind'], pillars: ['basic-needs'],
    message: 'We can supply roofing iron and timber at cost for your home repair crews, and maybe donate some each quarter.' },
  { type: 'Business', pillar: 'basic-needs', value: 'Medium', spam: false, owner: PT }),
  q(21, { type: 'Business', first: 'Greg', org: 'Summit Outdoor Co.', orgType: 'Business', role: 'CSR lead', support: ['Funding'], pillars: ['education'],
    message: 'Our company matches employee giving. Employees voted to support a school program this year and the match could reach $20,000. What paperwork do you need?' },
  { type: 'Business', pillar: 'education', value: 'High', spam: false, owner: PT }),
  q(22, { type: 'Donor', first: 'Mere', org: 'Island Fresh Foods', orgType: 'Business', role: 'Manager', country: 'Solomon Islands', support: ['In-kind'], pillars: ['jobs'],
    message: 'Our company buys vegetables in Honiara. We would buy produce from your farming pilot every week if the quality is good.' },
  { type: 'Business', pillar: 'jobs', value: 'Medium', spam: false, owner: PT }),

  // ---- Volunteers and mentors ----
  q(23, { type: 'Volunteer/mentor', first: 'Sarah', support: ['Mentoring', 'Expertise'], pillars: ['jobs'],
    message: 'I am a retired small-business owner (bakery, 25 years). I would love to mentor your cafe managers over video calls.' },
  { type: 'Volunteer/mentor', pillar: 'jobs', value: 'Low', spam: false, owner: PT }),
  q(24, { type: 'Volunteer/mentor', first: 'Elder', last: 'Brown', support: ['Expertise'], pillars: ['basic-needs'],
    message: 'I am a licensed plumber and will be in Honiara in March with my wife Susan. We could help install WASH stations for two weeks.' },
  { type: 'Volunteer/mentor', pillar: 'basic-needs', value: 'Low', spam: false, owner: PT }),
  q(25, { type: 'Other', first: 'Priya', support: ['Mentoring'], pillars: ['education'],
    message: 'I am a high school teacher and could tutor students in maths and English online a few hours a week.' },
  { type: 'Volunteer/mentor', pillar: 'education', value: 'Low', spam: false, owner: PT }),
  q(26, { type: 'Volunteer/mentor', first: 'Nathan', support: ['Expertise'], pillars: [],
    message: 'I do accounting for nonprofits. Happy to review your books or help set up simple bookkeeping for free.' },
  { type: 'Volunteer/mentor', pillar: 'none', value: 'Low', spam: false, owner: PT }),

  // ---- Other ----
  q(27, { type: 'Other', first: 'Claire', org: 'Pacific Beat (radio)', role: 'Journalist', country: 'Australia', pillars: [],
    message: 'I am producing a radio story on charities working in the Solomon Islands after the cyclone season. Could your director do a 10-minute interview this week?' },
  { type: 'Other', pillar: 'none', value: 'Low', spam: false, owner: ED }),
  q(28, { type: 'Other', first: 'John', org: 'Ministry of Education and Human Resources Development', orgType: 'Government', role: 'Director of Planning', country: 'Solomon Islands', pillars: ['education'],
    message: 'The Ministry would like to meet to understand your school fee support and coordinate with our national bursary scheme.' },
  { type: 'Other', pillar: 'education', value: 'Medium', spam: false, owner: ED }),
  q(29, { type: 'Other', first: 'Kevin', country: 'Solomon Islands', pillars: ['jobs'],
    message: 'Good day, I am a young man from Malaita looking for work. I can do carpentry and farming. Please call me on +677 745 2231.' },
  { type: 'Other', pillar: 'jobs', value: 'Low', spam: false, owner: ED }),

  // ---- Spam ----
  q(30, { type: 'Business', first: 'Jessica', org: 'RankBoost Digital', orgType: 'Business', role: 'SEO Specialist', pillars: [],
    message: 'Hi, I noticed your website is not on the first page of Google. Our SEO and backlink package can increase your traffic by 300%. Reply for a free audit!' },
  { type: 'Other', pillar: 'none', value: 'Low', spam: true, owner: null }),
  q(31, { type: 'Donor', first: 'Mike', pillars: [],
    message: 'Congratulations!! You have been selected to receive a $2,500,000 grant. To claim, wire transfer the processing fee of $350 to our agent. Contact via WhatsApp.' },
  { type: 'Other', pillar: 'none', value: 'Low', spam: true, owner: null }),
  q(32, { type: 'Other', first: 'asdf', pillars: [],
    message: 'asdkjh qwe zxcv 12345 lkjlkj' },
  { type: 'Other', pillar: 'none', value: 'Low', spam: true, owner: null }),
  q(33, { type: 'Business', first: 'Daniel', org: 'WebCraft Studio', orgType: 'Business', role: 'Founder', pillars: [],
    message: 'We build beautiful nonprofit websites starting at $999. Our web design services include donation pages and hosting. Book a call this week for 20% off.' },
  { type: 'Other', pillar: 'none', value: 'Low', spam: true, owner: null }),
  q(34, { type: 'Funder', first: 'Investor', pillars: [],
    message: 'Grow your charity funds 10x with our crypto trading bot. Bitcoin and forex signals, guaranteed returns. Join our Telegram group now: t.me/xxxx' },
  { type: 'Other', pillar: 'none', value: 'Low', spam: true, owner: null }),
  q(35, { type: 'Volunteer/mentor', first: 'Emma', pillars: [],
    message: 'Hello dear, I am a guest post writer. I can write articles for your blog with do-follow links to my clients. $50 per post. Interested?' },
  { type: 'Other', pillar: 'none', value: 'Low', spam: true, owner: null }),

  // ---- Mixed / tricky ----
  q(36, { type: 'Donor', first: 'Olivia', last: 'Tome', giving: '$1,000 - $4,999', support: ['Funding'], pillars: ['basic-needs', 'education'],
    message: 'My cousin Mary Tome in Honiara told me about your water tank for her family. I want to help another family get one. I can give about $1,500. My email is olivia.tome@example.com.' },
  { type: 'Donor', pillar: 'basic-needs', value: 'Medium', spam: false, owner: DR }),
];
