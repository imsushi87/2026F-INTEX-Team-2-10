/**
 * data/data-tables.js — how each table appears on the portal's Data screens.
 *
 * mode:  'edit'  add, change and delete records here
 *        'view'  read-only here, because the app writes these records itself (history and logs)
 *        'own'   has its own screen with extra rules (consent, versions, passwords); Data links to it
 * locked: values the code relies on. They can't be renamed or deleted, but others can be added.
 * fixed:  true when the code relies on the whole list, so nothing can be added either.
 * auto:   columns filled in for staff (who recorded it).   hide: columns never shown or changed here.
 * related: child tables listed under a record, with an Add button.
 */
const own = (label, href, why) => ({ label, mode: 'own', href, why });
const view = (label, why) => ({ label, mode: 'view', why });
const edit = (label, extra = {}) => ({ label, mode: 'edit', ...extra });
const fixed = (label, extra = {}) => edit(label, { fixed: true, ...extra });

module.exports = [
  { group: 'Donors and contacts', tables: {
    contact: edit('Contacts', { related: ['donation', 'newslettersubscriber', 'volunteer'] }),
    organization: edit('Organizations', { related: ['donation', 'team'] }),
    donation: edit('Donations', { auto: ['recordedbystaffid'] }),
    newslettersubscriber: edit('Newsletter subscribers'),
  } },
  { group: 'University projects', tables: {
    openproblem: edit('Open projects', { related: ['application'] }),
    application: edit('Applications', { related: ['applicationscore', 'milestone'] }),
    applicationscore: edit('Application scores', { auto: ['reviewerstaffid'] }),
    milestone: edit('Milestones and funding', { auto: ['releasedbystaffid'] }),
    team: edit('Teams', { related: ['application'] }),
    rubriccriterion: edit('Scoring rubric'),
  } },
  { group: 'Volunteers', tables: {
    volunteer: edit('Volunteers', { related: ['volunteerskill', 'volunteerhours'] }),
    volunteerskill: edit('Volunteer skills'),
    volunteerhours: edit('Volunteer hours'),
    skill: edit('Skills'),
  } },
  { group: 'Accountability', tables: {
    document: edit('Reports and documents', { auto: ['publishedbystaffid'], related: ['spending'], note: 'These records aren’t shown on the public About page yet.' }),
    spending: edit('Spending by category', { note: 'These records aren’t shown on the public About page yet.' }),
    boardmember: edit('Board members', { note: 'These records aren’t shown on the public About page yet.' }),
    documenttype: edit('Document types'),
    donationmethod: edit('Donation methods'),
  } },
  { group: 'Programs', tables: {
    project: own('Projects', '/admin/content?tab=Projects', 'Projects are ended instead of deleted, so their results are kept.'),
    business: own('Businesses', '/admin/content?tab=Businesses', 'Businesses are ended instead of deleted, so their results are kept.'),
    location: edit('Locations'),
    province: edit('Provinces'),
    exchangerate: edit('Exchange rates', { auto: ['enteredbystaffid'] }),
    metrictype: edit('Metrics', { locked: ['People served', 'Students served', 'Employees', 'Hours', 'Monthly revenue'] }),
    pillar: fixed('Pillars'),
    projectstatus: fixed('Project statuses'),
    businessstage: fixed('Business stages'),
  } },
  { group: 'Inquiries', tables: {
    inquiry: own('Inquiries', '/admin/inquiries', 'Inquiries are archived instead of deleted, so the history is kept.'),
    note: edit('Notes', { auto: ['authorstaffid'] }),
    inquirypillar: edit('Inquiry interests'),
    inquirysupport: edit('Inquiry support types'),
    statushistory: view('Status history', 'Written automatically when an inquiry’s status changes.'),
    emaillog: view('Email log', 'Written automatically when an email is sent.'),
    aioverride: view('AI suggestion reviews', 'Written automatically when staff review an AI suggestion.'),
  } },
  { group: 'Field entries, photos and stories', tables: {
    fieldentry: own('Field entries', '/admin/field-entries', 'Recorded in the field app, then approved or rejected.'),
    entrymetric: view('Field entry numbers', 'Recorded in the field app. Approved numbers feed the public results.'),
    photo: view('Photos', 'Added through the field app.'),
    entryphoto: view('Field entry photos', 'Added through the field app.'),
    photoconsent: view('Photo consent', 'Recorded in the field app. Withdraw consent on the Field entries screen.'),
    story: own('Stories', '/admin/content?tab=Stories', 'A story needs consent before it can be published.'),
    storyphoto: view('Story photos', 'Managed on each story’s page under Content.'),
    storyconsent: view('Story consent', 'Managed on each story’s page under Content.'),
    pagecontent: own('Page text', '/admin/content?tab=Pages', 'Every save is kept as a version.'),
    donorupdate: own('Donor updates', '/admin/donor-updates', 'A person approves each update.'),
    donorupdatesource: view('Donor update sources', 'Written automatically, linking each figure to its field entry.'),
  } },
  { group: 'Dropdown lists', tables: {
    country: edit('Countries', { locked: ['United States', 'Other'] }),
    usstate: edit('US states'),
    givingrange: edit('Giving ranges', { locked: ['$25,000+'] }),
    orgtype: edit('Organization types', { locked: ['University', 'Business'] }),
    supporttype: edit('Ways to help', { locked: ['Student projects'] }),
    inquirytype: fixed('Inquiry types'),
    inquirystatus: fixed('Inquiry statuses'),
    applicationstatus: fixed('Application statuses'),
    entrytype: fixed('Field entry types'),
    reviewstatus: fixed('Review statuses'),
  } },
  { group: 'Staff and security', tables: {
    staffuser: own('Staff', '/admin/staff', 'Admins only. Passwords and sign-in codes are protected.'),
    staffrole: fixed('Staff roles'),
    auditlog: own('Audit log', '/admin/audit', 'Admins only. Nobody can change it.'),
  } },
];
