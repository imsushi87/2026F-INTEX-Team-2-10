/**
 * data/staff.js — SAMPLE staff, copied from STAFFUSER + STAFFROLE in
 * database/srca_populate.sql. Field staff are Viewers with
 * CanSubmitFieldEntries = true. Used by the field app sign-in preview.
 */
module.exports = [
  { id: 1, email: 'gtuhaika@srca.org', name: 'Grace Tuhaika', first: 'Grace', last: 'Tuhaika', role: 'Admin', canSubmitFieldEntries: true },
  { id: 2, email: 'ecarter@srca.org', name: 'Emily Carter', first: 'Emily', last: 'Carter', role: 'Editor', canSubmitFieldEntries: false },
  { id: 3, email: 'dfiu@srca.org', name: 'Daniel Fiu', first: 'Daniel', last: 'Fiu', role: 'Editor', canSubmitFieldEntries: false },
  { id: 4, email: 'rkwaiga@srca.org', name: 'Ruth Kwaiga', first: 'Ruth', last: 'Kwaiga', role: 'Viewer', canSubmitFieldEntries: true },
  { id: 5, email: 'psade@srca.org', name: 'Peter Sade', first: 'Peter', last: 'Sade', role: 'Viewer', canSubmitFieldEntries: true },
];
