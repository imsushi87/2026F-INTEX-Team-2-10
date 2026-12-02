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
  // Must match the GIVINGRANGE lookup table exactly ("Not sure yet" is saved as blank).
  givingRanges: ['Under $1,000', '$1,000 - $4,999', '$5,000 - $24,999', '$25,000+', 'Not sure yet'],
  // Short list first (where most supporters are), then "Other". Each must be a COUNTRY lookup row.
  countries: ['United States', 'Solomon Islands', 'Australia', 'New Zealand', 'Canada', 'United Kingdom', 'Other'],
  statuses: ['New', 'Contacted', 'In conversation', 'Partner/Donor', 'Closed'],
  // Fallback only: the admin routes replace this with active STAFFUSER rows on every request.
  staff: ['Unassigned'],
  reviewStatuses: ['pending', 'approved', 'rejected'],
  entryTypes: ['Visit', 'People served', 'Business metrics', 'Story'],
};
