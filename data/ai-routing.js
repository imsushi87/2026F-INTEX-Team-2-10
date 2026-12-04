/**
 * data/ai-routing.js — who should own which inquiries, and what "likely value" means.
 *
 * Both the AI and the rules fallback use this, so SR&C can change routing here
 * (one place) without touching prompts. Owners are matched by staff email; if a
 * person is no longer active, the suggestion falls back to the first active Admin.
 * TODO(SRCA): confirm these owners with Grace when real staff accounts exist.
 */
module.exports = {
  owners: [
    {
      email: 'ecarter@srca.org',
      handles: 'Individual donors, churches and family foundations giving under $25,000; donor questions such as receipts, tax letters and recurring gifts.',
      types: ['Donor', 'Funder'],
    },
    {
      email: 'dfiu@srca.org',
      handles: 'Universities and student teams, businesses (in-kind goods, equipment, supplier or job partnerships), volunteers and mentors.',
      types: ['University', 'Business', 'Volunteer/mentor'],
    },
    {
      email: 'gtuhaika@srca.org',
      handles: 'Executive Director: grants or gifts of $25,000 or more, government, NGOs, media and press, anything that fits nobody else.',
      types: ['Other'],
    },
  ],
  // Gifts at or above this many US dollars go to the Executive Director.
  bigGiftUsd: 25000,
  bigGiftOwner: 'gtuhaika@srca.org',

  // Shared definition of AILikelyValue, used in the prompt and by the rules.
  valueGuide: {
    High: 'Likely $5,000 or more, a grant or foundation, or a large organization offering a long-term partnership.',
    Medium: 'Likely $1,000 to $4,999, or a concrete offer such as a university project, donated equipment or a business partnership.',
    Low: 'A small gift (under $1,000), a general question, a volunteer or job seeker, or spam.',
  },
};
