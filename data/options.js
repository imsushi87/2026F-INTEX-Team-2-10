/**
 * data/options.js — dropdown values shared by the inquiry form, its
 * validation, and the admin filters. Lists mirror the client's draft
 * database fields so they map 1:1 to lookup tables in DATA-08.
 */
module.exports = {
  inquiryTypes: [
    { value: 'donor', label: 'Individual donor' },
    { value: 'funder', label: 'Foundation or institutional funder' },
    { value: 'university', label: 'University or student team' },
    { value: 'business', label: 'Business partner' },
    { value: 'volunteer', label: 'Volunteer or mentor' },
    { value: 'other', label: 'Something else' },
  ],
  supportTypes: [
    { value: 'funding', label: 'Funding' },
    { value: 'student-projects', label: 'Student projects' },
    { value: 'mentoring', label: 'Mentoring' },
    { value: 'expertise', label: 'Expertise' },
    { value: 'in-kind', label: 'In-kind donations' },
  ],
  givingRanges: ['Under $500', '$500 – $2,500', '$2,500 – $10,000', '$10,000 – $50,000', 'Over $50,000', 'Not sure yet'],
  // Short list first (where most supporters are), then "Other".
  countries: ['United States', 'Solomon Islands', 'Australia', 'New Zealand', 'Canada', 'United Kingdom', 'Other'],
  statuses: ['New', 'Contacted', 'In conversation', 'Partner/Donor', 'Closed'],
  staff: ['Unassigned', 'Mele T.', 'John K.', 'Grace P.'], // SAMPLE staff until DATA-14 adds the staff table.
  reviewStatuses: ['pending', 'approved', 'rejected'],
  entryTypes: ['Visit', 'People served', 'Business metrics', 'Story'],
};
