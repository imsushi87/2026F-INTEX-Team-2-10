/**
 * data/staff.js — SAMPLE staff logins, from the sample data in the team's database
 * workbook (STAFFUSER + STAFFROLE). Field staff are Viewers with
 * CanSubmitFieldEntries = true. Replaced by `SELECT ... FROM STAFFUSER` later.
 */
module.exports = [
  { id: 1, name: 'Grace Tuhaika', first: 'Grace', last: 'Tuhaika', role: 'Admin', canSubmitFieldEntries: true },
  { id: 2, name: 'Emily Carter', first: 'Emily', last: 'Carter', role: 'Editor', canSubmitFieldEntries: false },
  { id: 3, name: 'Daniel Fiu', first: 'Daniel', last: 'Fiu', role: 'Viewer', canSubmitFieldEntries: true },
];
