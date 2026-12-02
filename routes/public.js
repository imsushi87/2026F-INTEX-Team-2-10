/**
 * routes/public.js — public pages for donors, funders and partners.
 * Nav order follows the team wireframes: Home, About, Our Work, Impact Map,
 * Get Involved (primary button). Privacy and staff sign-in live in the footer.
 */
const express = require('express');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const site = require('../data/site');
const pillars = require('../data/pillars');
const options = require('../data/options');
const catalog = require('../services/catalog'); // PROJECT, BUSINESS, LOCATION... in PostgreSQL
const fieldEntries = require('../services/field-entries'); // approved FIELDENTRY results
const content = require('../services/content'); // published PAGECONTENT and STORY
const inquiries = require('../services/inquiries'); // CRM in PostgreSQL
const validateInquiry = require('../services/validate-inquiry');

const router = express.Router();
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);

/**
 * Business profiles, calculated the way the database guide says: people employed
 * and monthly revenue come from the business's latest APPROVED field entry,
 * revenue is stored in SBD and shown with a USD estimate from EXCHANGERATE, and
 * progress is BUSINESS.BusinessStageID.
 */
async function businessProfiles(programs) {
  return Promise.all(programs.businesses.map(async (b) => {
    const [employees, revenue] = await Promise.all([
      fieldEntries.latestBusinessMetric(b.id, 'Employees'),
      fieldEntries.latestBusinessMetric(b.id, 'Monthly revenue'),
    ]);
    return {
      ...b,
      place: programs.placeName(b.locationId),
      stageIndex: programs.businessStages.indexOf(b.stage),
      employees: employees ? employees.value : null,
      revenueText: revenue ? programs.fmtRevenue(revenue.value, revenue.date) : null,
    };
  }));
}

/**
 * Impact Map pins: every PROJECT and BUSINESS, placed at the GPS of its latest
 * approved field entry (or its LOCATION while it has none yet). Photos only if
 * everyone pictured gave consent and nobody withdrew it.
 */
async function mapSites(programs) {
  const sites = await fieldEntries.approvedSites();
  const pin = (item, kind, pillar, e) => {
    const loc = programs.location(item.locationId) || {};
    return {
      id: `${kind}-${item.id}`, name: item.name, pillar,
      lat: e ? e.latitude : loc.lat, lng: e ? e.longitude : loc.lng,
      province: programs.placeName(item.locationId), detail: item.description,
      result: kind === 'business' ? `Business stage: ${item.stage}` : `Project status: ${item.status}`,
      photo: (e && e.photo) || (item.photo && item.photo.src) || null,
    };
  };
  return [
    ...programs.projects.map((p) => pin(p, 'project', p.pillar, sites.forProject(p.id))),
    ...programs.businesses.map((b) => pin(b, 'business', 'jobs', sites.forBusiness(b.id))),
  ];
}

// Shared lookups every public page can use. pageText('Home', 'Mission') is the
// latest PUBLISHED version from Site management (or the built-in text).
router.use(wrap(async (req, res, next) => {
  const pageText = await content.publishedText();
  Object.assign(res.locals, {
    site, pillars, options, pageText,
    paragraphs: (page, section) => pageText(page, section).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean),
  });
  next();
}));

// 1. Home: hero + mission, three headline stats, pillar cards, Get Involved.
router.get('/', wrap(async (req, res) => res.render('index', { title: 'Home', businesses: await businessProfiles(await catalog.load()) })));

// 2. About & Accountability (combined, as in the wireframes).
router.get('/about', (req, res) => res.render('about', { title: 'About & Accountability' }));
router.get('/accountability', (req, res) => res.redirect(301, '/about#accountability'));

// 3. Our Work: all three pillars on one page with anchor links + businesses.
router.get('/our-work', wrap(async (req, res) => {
  const programs = await catalog.load();
  res.render('our-work', {
    title: 'Our Work',
    businesses: await businessProfiles(programs),
    plannedProjects: programs.projects.filter((p) => p.pillar === 'jobs'),
    // Published, with consent, nobody withdrawn. Pillar from the story's project (businesses = jobs).
    stories: (await content.publicStories()).map((st) => ({ ...st, pillar: st.businessId ? 'jobs' : catalog.pillarSlug(st.pillarName) })),
  });
}));
// Keep old per-pillar URLs (WEB-02 links) working by jumping to that section.
router.get('/our-work/:slug', (req, res, next) =>
  pillars.some((p) => p.slug === req.params.slug) ? res.redirect(301, `/our-work#${req.params.slug}`) : next()
);

// 4. Impact Map. Sites are sent to the page as JSON for Leaflet, and also
//    rendered as a plain list so the content works without JS or map tiles.
router.get('/impact-map', wrap(async (req, res) => res.render('impact-map', { title: 'Impact Map', mapSites: await mapSites(await catalog.load()) })));

// 5. Get Involved / Contact: three paths + inquiry form.
//    ?type=donor|university|business pre-selects the inquiry type.
router.get('/get-involved', (req, res) => {
  // ?type=University (any case) prefills the inquiry type, mapped to the INQUIRYTYPE row.
  const type = validateInquiry.matchType(req.query.type);
  res.render('get-involved', { title: 'Get Involved', options, values: { type, pillars: [], support: [] }, errors: {} });
});
router.get('/contact', (req, res) => res.redirect(301, '/get-involved#contact'));

// Spam protection, part 2: at most 5 inquiries per hour from one network. Real people
// rarely send more than one; a bot hammering the form is stopped (nothing is saved).
const inquiryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  handler: (req, res) => res.status(429).render('get-involved', {
    title: 'Get Involved', options, values: validateInquiry(req.body || {}).value, // keep their answers
    errors: { form: `We’ve received several messages from your network in the last hour. Please try again later, or email us at ${site.contact.email}.` },
  }),
});

router.post('/get-involved', inquiryLimiter, async (req, res, next) => {
  // Spam protection, part 1 (honeypot): real people never see or fill the "website"
  // field; bots often do. Pretend success so bots learn nothing.
  if (req.body.website) return res.redirect(303, '/get-involved/thanks');

  const { errors, value } = validateInquiry(req.body);
  if (Object.keys(errors).length) {
    // Re-show the form with the visitor's answers kept and errors listed.
    return res.status(422).render('get-involved', { title: 'Get Involved', options, values: value, errors });
  }
  try {
    await inquiries.addInquiry(value); // saved to PostgreSQL (CONTACT, INQUIRY, ...)
  } catch (err) {
    // Database unreachable or rejected the row: keep the visitor's answers on the
    // form (instead of a blank error page) so they can try again without retyping.
    console.error(err);
    return res.status(503).render('get-involved', {
      title: 'Get Involved', options, values: value,
      errors: { form: 'Sorry, we couldn’t save your inquiry just now. Your answers are still here. Please try again in a minute.' },
    });
  }
  // Post/Redirect/Get: refreshing the thank-you page can't submit twice.
  // (No personal data goes in the URL.)
  res.redirect(303, '/get-involved/thanks');
});

router.get('/get-involved/thanks', (req, res) =>
  res.render('thanks', { title: 'Thank you' })
);

// 6. Privacy policy.
router.get('/privacy', (req, res) => res.render('privacy', { title: 'Privacy Policy' }));

// Cookie choice from the banner. Works without JS (form post) and with JS (fetch).
router.post('/cookie-consent', (req, res) => {
  const choice = req.body.choice === 'all' ? 'all' : 'essential';
  res.cookie('srca_cookie_consent', choice, { maxAge: 365 * 24 * 60 * 60 * 1000, sameSite: 'lax', httpOnly: false });
  if (req.get('accept')?.includes('application/json')) return res.json({ ok: true, choice });
  res.redirect(303, req.get('referer') || '/');
});

module.exports = router;
