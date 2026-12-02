/**
 * services/validate-inquiry.js — server-side checks for the Get Involved form.
 *
 * The browser also validates (required/type=email), but anything can be posted
 * directly, so the server is the source of truth. Returns { errors, value }:
 * `errors` maps field name -> friendly message; `value` is the cleaned input
 * (trimmed, length-limited, lists normalised) ready to save.
 */
const options = require('../data/options');
const pillars = require('../data/pillars');

const ORG_TYPES = ['funder', 'business'];  // organisation required (universities give university + program instead)
const GIVING_TYPES = ['donor', 'funder'];                     // giving range shown
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const clean = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const list = (v) => (Array.isArray(v) ? v : v ? [v] : []).map((x) => clean(x, 40));

module.exports = function validateInquiry(body) {
  const value = {
    type: clean(body.type, 20),
    name: clean(body.name, 120),
    email: clean(body.email, 160),
    phone: clean(body.phone, 40),
    organization: clean(body.organization, 160),
    country: clean(body.country, 60),
    pillars: list(body.pillars).filter((p) => pillars.some((x) => x.slug === p)),
    support: list(body.support).filter((s) => options.supportTypes.some((x) => x.value === s)),
    givingRange: clean(body.givingRange, 40),
    university: clean(body.university, 160),
    message: clean(body.message, 4000),
    newsletter: body.newsletter === 'yes',
    consent: body.consent === 'yes',
    sourcePage: clean(body.sourcePage, 200) || '/get-involved',
  };
  const errors = {};

  if (!options.inquiryTypes.some((t) => t.value === value.type)) errors.type = 'Choose what best describes you.';
  if (!value.name) errors.name = 'Enter your name.';
  if (!EMAIL_RE.test(value.email)) errors.email = 'Enter an email address like name@example.com.';
  if (!options.countries.includes(value.country)) errors.country = 'Choose your country.';
  if (ORG_TYPES.includes(value.type) && !value.organization) errors.organization = 'Enter your organization and role.';
  if (value.type === 'university' && !value.university) errors.university = 'Enter your university and program.';
  if (!value.pillars.length) errors.pillars = 'Choose at least one area of interest.';
  if (!value.support.length) errors.support = 'Choose at least one way you could help.';
  if (value.message.length < 10) errors.message = 'Tell us a little more (at least 10 characters).';
  if (!value.consent) errors.consent = 'Please agree so we can contact you about your inquiry.';

  // Only keep fields that apply to this inquiry type (collect only what SRCA needs).
  if (!GIVING_TYPES.includes(value.type) || !options.givingRanges.includes(value.givingRange) || value.givingRange === 'Not sure yet') value.givingRange = '';
  if (value.type !== 'university') value.university = '';

  return { errors, value };
};
module.exports.ORG_TYPES = ORG_TYPES;
module.exports.GIVING_TYPES = GIVING_TYPES;
