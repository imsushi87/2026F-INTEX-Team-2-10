/**
 * data/options.js — dropdown values, copied from the LOOKUP TABLE seed values in
 * the team's approved database design (SRCA-Database-Context-for-AI.md, section 9).
 *
 * Each list uses the exact text stored in the lookup table (INQUIRYTYPE.InquiryType,
 * SUPPORTTYPE.SupportType, ...). When PostgreSQL is connected, these arrays are
 * replaced by `SELECT ... FROM <lookup> ORDER BY <ID>` and forms post the lookup ID.
 * `label` is only friendlier wording for the public form.
 */
module.exports = {
  // INQUIRYTYPE
  inquiryTypes: [
    { value: 'Donor', label: 'Individual donor' },
    { value: 'Funder', label: 'Foundation or institutional funder' },
    { value: 'University', label: 'University or student team' },
    { value: 'Business', label: 'Business partner' },
    { value: 'Volunteer/mentor', label: 'Volunteer or mentor' },
    { value: 'Other', label: 'Something else' },
  ],
  // SUPPORTTYPE
  supportTypes: [
    { value: 'Funding', label: 'Funding' },
    { value: 'Student projects', label: 'Student projects' },
    { value: 'Mentoring', label: 'Mentoring' },
    { value: 'Expertise', label: 'Expertise' },
    { value: 'In-kind', label: 'In-kind (goods or services)' },
  ],
  // GIVINGRANGE
  givingRanges: ['Under $1,000', '$1,000 - $4,999', '$5,000 - $24,999', '$25,000+'],
  // COUNTRY (short list first, where most supporters are; each is a COUNTRY lookup row)
  countries: ['United States', 'Australia', 'Solomon Islands', 'New Zealand', 'Canada', 'United Kingdom', 'Other'],
  // USSTATE (only filled when the country is United States)
  usStates: ['Alabama', 'Alaska', 'Arizona', 'Arkansas', 'California', 'Colorado', 'Connecticut', 'Delaware', 'Florida', 'Georgia',
    'Hawaii', 'Idaho', 'Illinois', 'Indiana', 'Iowa', 'Kansas', 'Kentucky', 'Louisiana', 'Maine', 'Maryland', 'Massachusetts',
    'Michigan', 'Minnesota', 'Mississippi', 'Missouri', 'Montana', 'Nebraska', 'Nevada', 'New Hampshire', 'New Jersey', 'New Mexico',
    'New York', 'North Carolina', 'North Dakota', 'Ohio', 'Oklahoma', 'Oregon', 'Pennsylvania', 'Rhode Island', 'South Carolina',
    'South Dakota', 'Tennessee', 'Texas', 'Utah', 'Vermont', 'Virginia', 'Washington', 'West Virginia', 'Wisconsin', 'Wyoming'],
  // ORGTYPE
  orgTypes: ['University', 'Business', 'Foundation', 'NGO', 'Church', 'Government'],
  // INQUIRYSTATUS
  statuses: ['New', 'Contacted', 'In conversation', 'Partner/Donor', 'Closed'],
  // Fallback only: the admin routes replace this with active STAFFUSER rows on every request.
  staff: ['Unassigned'],
  reviewStatuses: ['pending', 'approved', 'rejected'],
  // ENTRYTYPE
  entryTypes: ['Visit', 'People served', 'Business metrics', 'Story'],
  // PROJECTSTATUS, BUSINESSSTAGE, DOCUMENTTYPE
  projectStatuses: ['Planned', 'Active', 'Completed'],
  businessStages: ['Pilot', 'Growing', 'Break-even', 'Self-sustaining'],
  documentTypes: ['Annual report', 'Governance', 'Legal'],
  // Fixed-list text statuses (CHECK constraints)
  storyStatuses: ['Draft', 'Published', 'Withdrawn'],
  pageStatuses: ['Draft', 'Published'],
  // PHOTOCONSENT.ConsentMethod has no lookup table; these are the choices the app offers.
  consentMethods: ['Verbal', 'Written'],
};
