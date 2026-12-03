/**
 * services/validate-inquiry.js — server-side checks for the Get Involved form.
 *
 * The browser also validates (required/type=email), but anything can be posted
 * directly, so the server is the source of truth. Returns { errors, value }:
 * `errors` maps field name -> friendly message; `value` is the cleaned input,
 * named after the database columns it fills (CONTACT, ORGANIZATION, INQUIRY).
 */
const options = require('../data/options');
const pillars = require('../data/pillars');

const ORG_REQUIRED = ['Funder', 'University', 'Business']; // organization name required
const GIVING_TYPES = ['Donor', 'Funder'];                   // giving range shown
// The organization type is implied for these inquiry types (ORGANIZATION.OrgTypeID).
const IMPLIED_ORG_TYPE = { University: 'University', Business: 'Business' };
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// Trim a form value and cut it to its column length.
const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);
// Checkbox groups arrive as a string (one ticked) or an array (several): always return an array.
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => clean(x, 40));

/** Accepts the lookup text in any case, so ?type=university and ?type=University both work. */
const matchType = (v) => (options.inquiryTypes.find((t) => t.value.toLowerCase() === String(v || '').toLowerCase()) || {}).value || '';

// Check the Get Involved form on the server (the browser's checks can be skipped).
// Returns { value, errors }: value is the cleaned form named after the columns it fills,
// errors maps each field to a plain-language message (empty when the form is valid).
function validateInquiry(body) {
  const value = {
    type: matchType(body.type),                       // INQUIRY.InquiryTypeID
    contactFirst: clean(body.contactFirst, 50),       // CONTACT.ContactFirst
    contactLast: clean(body.contactLast, 50),         // CONTACT.ContactLast
    email: clean(body.email, 255),                    // CONTACT.Email
    phone: clean(body.phone, 30),                     // CONTACT.Phone
    orgName: clean(body.orgName, 100),                // ORGANIZATION.OrgName
    orgType: clean(body.orgType, 40),                 // ORGANIZATION.OrgTypeID
    role: clean(body.role, 100),                      // INQUIRY.Role
    program: clean(body.program, 100),                // INQUIRY.Program
    country: clean(body.country, 100),                // INQUIRY.CountryID
    state: clean(body.state, 100),                    // INQUIRY.StateID
    pillars: list(body.pillars).filter((p) => pillars.some((x) => x.slug === p)),                 // INQUIRYPILLAR
    support: list(body.support).filter((s) => options.supportTypes.some((x) => x.value === s)),   // INQUIRYSUPPORT
    givingRange: clean(body.givingRange, 40),         // INQUIRY.GivingRangeID
    message: clean(body.message, 4000),               // INQUIRY.Message
    newsletterOptIn: body.newsletterOptIn === 'yes',  // INQUIRY.NewsletterOptIn
    consentToContact: body.consentToContact === 'yes',// INQUIRY.ConsentToContact
    sourcePage: clean(body.sourcePage, 255) || '/get-involved',
  };
  const errors = {};
  if (IMPLIED_ORG_TYPE[value.type]) value.orgType = IMPLIED_ORG_TYPE[value.type];

  if (!value.type) errors.type = 'Choose what best describes you.';
  if (!value.contactFirst) errors.contactFirst = 'Enter your first name.';
  if (!value.contactLast) errors.contactLast = 'Enter your last name.';
  if (!EMAIL_RE.test(value.email)) errors.email = 'Enter an email address like name@example.com.';
  if (!options.countries.includes(value.country)) errors.country = 'Choose your country.';
  if (value.country === 'United States' && !options.usStates.includes(value.state)) errors.state = 'Choose your state.';
  if (ORG_REQUIRED.includes(value.type) && !value.orgName) {
    errors.orgName = value.type === 'University' ? 'Enter your university.' : 'Enter your organization’s name.';
  }
  if (value.orgName && !options.orgTypes.includes(value.orgType)) errors.orgType = 'Choose the type of organization.';
  if (value.type === 'University' && !value.program) errors.program = 'Enter your program or department.';
  if (!value.pillars.length) errors.pillars = 'Choose at least one area of interest.';
  if (!value.support.length) errors.support = 'Choose at least one way you could help.';
  if (value.message.length < 10) errors.message = 'Tell us a little more (at least 10 characters).';
  if (!value.consentToContact) errors.consentToContact = 'Please agree so we can contact you about your inquiry.';

  // Only keep fields that apply (collect only what SRCA needs).
  if (!GIVING_TYPES.includes(value.type) || !options.givingRanges.includes(value.givingRange)) value.givingRange = '';
  if (value.type !== 'University') value.program = '';
  if (value.country !== 'United States') value.state = '';
  if (!value.orgName) value.orgType = '';

  return { errors, value };
}

module.exports = validateInquiry;
module.exports.matchType = matchType;
module.exports.ORG_REQUIRED = ORG_REQUIRED;
module.exports.GIVING_TYPES = GIVING_TYPES;
