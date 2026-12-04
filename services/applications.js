/**
 * services/applications.js — university teams apply for an open project.
 *
 * One form fills three tables in one transaction, so a failure never leaves half an application:
 *   ORGANIZATION  the university (reused if it is already listed)
 *   TEAM          the student team and its lead (reused if the same lead applies again)
 *   APPLICATION   the proposal for one OPENPROBLEM, status "Submitted"
 * Staff then read, score and fund it in the portal under Data > University projects.
 */
const db = require('./db');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const clean = (v, max) => String(v ?? '').trim().slice(0, max);

/** Server-side checks. Returns { value, errors } like services/validate-inquiry.js. */
function validate(body) {
  const value = {
    teamName: clean(body.teamName, 100),
    university: clean(body.university, 100),
    program: clean(body.program, 100),
    leadFirst: clean(body.leadFirst, 50),
    leadLast: clean(body.leadLast, 50),
    email: clean(body.email, 255).toLowerCase(),
    teamSize: clean(body.teamSize, 4),
    proposal: clean(body.proposal, 5000),
    consent: body.consent === 'yes',
  };
  const errors = {};
  const size = Number(value.teamSize);
  if (!value.teamName) errors.teamName = 'Enter your team’s name.';
  if (!value.university) errors.university = 'Enter your university.';
  if (!value.program) errors.program = 'Enter your program or department.';
  if (!value.leadFirst) errors.leadFirst = 'Enter the team lead’s first name.';
  if (!value.leadLast) errors.leadLast = 'Enter the team lead’s last name.';
  if (!EMAIL_RE.test(value.email)) errors.email = 'Enter an email address like name@example.com.';
  if (!Number.isInteger(size) || size < 1 || size > 100) errors.teamSize = 'Enter how many people are on the team (1 to 100).';
  if (value.proposal.length < 50) errors.proposal = 'Tell us a little more about your plan (at least 50 characters).';
  if (!value.consent) errors.consent = 'Please agree so we can contact your team about this application.';
  return { value, errors };
}

/** Saves the application. Returns { errors } if the team name is taken or they already applied. */
async function submit(problemId, v) {
  return db.transaction(async (trx) => {
    // University: match an existing organization by name, whatever the capital letters.
    let org = await trx('organization').whereRaw('LOWER(orgname) = LOWER(?)', [v.university]).first('orgid');
    if (!org) {
      const type = await trx('orgtype').where('orgtype', 'University').first('orgtypeid');
      await trx('organization').insert({ orgname: v.university, orgtypeid: type.orgtypeid }).onConflict('orgname').ignore();
      org = await trx('organization').where('orgname', v.university).first('orgid');
    }
    const fields = {
      teamname: v.teamName, universityorgid: org.orgid, program: v.program, teamleadfirst: v.leadFirst,
      teamleadlast: v.leadLast, teamleademail: v.email, teamsize: Number(v.teamSize),
    };
    await trx('team').insert(fields).onConflict('teamname').ignore();
    const team = await trx('team').where('teamname', v.teamName).first('teamid', 'teamleademail');
    // Same name, different lead: a different team. Never attach a proposal to someone else's team.
    if (team.teamleademail.toLowerCase() !== v.email) return { errors: { teamName: 'Another team already uses this name. Please choose a different one.' } };
    const status = await trx('applicationstatus').where('applicationstatus', 'Submitted').first('applicationstatusid');
    const [row] = await trx('application')
      .insert({ problemid: problemId, teamid: team.teamid, proposal: v.proposal, applicationstatusid: status.applicationstatusid })
      .onConflict(['problemid', 'teamid']).ignore().returning('applicationid');
    return row ? { id: row.applicationid } : { errors: { teamName: 'Your team has already applied for this project. Email us if you need to change your application.' } };
  });
}

/** How many applications nobody has started reviewing (dashboard button). */
async function countNew() {
  const [{ count }] = await db('application as a').join('applicationstatus as s', 's.applicationstatusid', 'a.applicationstatusid')
    .where('s.applicationstatus', 'Submitted').count('* as count');
  return Number(count);
}

module.exports = { validate, submit, countNew };
