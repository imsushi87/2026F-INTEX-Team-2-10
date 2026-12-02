/**
 * routes/public.js — public pages for donors, funders and partners.
 * Nav order follows the team wireframes: Home, About, Our Work, Impact Map,
 * Get Involved (primary button). Privacy and staff sign-in live in the footer.
 */
const express = require('express');
const site = require('../data/site');
const pillars = require('../data/pillars');
const businesses = require('../data/businesses');
const mapSites = require('../data/map-sites');
const options = require('../data/options');
const inquiries = require('../services/inquiries');
const validateInquiry = require('../services/validate-inquiry');

const router = express.Router();

// Shared lookups every public page can use.
router.use((req, res, next) => {
  Object.assign(res.locals, { site, pillars });
  next();
});

// 1. Home: hero + mission, three headline stats, pillar cards, Get Involved.
router.get('/', (req, res) => res.render('index', { title: 'Home', businesses }));

// 2. About & Accountability (combined, as in the wireframes).
router.get('/about', (req, res) => res.render('about', { title: 'About & Accountability' }));
router.get('/accountability', (req, res) => res.redirect(301, '/about#accountability'));

// 3. Our Work: all three pillars on one page with anchor links + businesses.
router.get('/our-work', (req, res) => res.render('our-work', { title: 'Our Work', businesses }));
// Keep old per-pillar URLs (WEB-02 links) working by jumping to that section.
router.get('/our-work/:slug', (req, res, next) =>
  pillars.some((p) => p.slug === req.params.slug) ? res.redirect(301, `/our-work#${req.params.slug}`) : next()
);

// 4. Impact Map. Sites are sent to the page as JSON for Leaflet, and also
//    rendered as a plain list so the content works without JS or map tiles.
router.get('/impact-map', (req, res) => res.render('impact-map', { title: 'Impact Map', mapSites }));

// 5. Get Involved / Contact: three paths + inquiry form.
//    ?type=donor|university|business pre-selects the inquiry type.
router.get('/get-involved', (req, res) => {
  const type = options.inquiryTypes.some((t) => t.value === req.query.type) ? req.query.type : '';
  res.render('get-involved', { title: 'Get Involved', options, values: { type, pillars: [], support: [] }, errors: {} });
});
router.get('/contact', (req, res) => res.redirect(301, '/get-involved#contact'));

router.post('/get-involved', async (req, res, next) => {
  // Honeypot: real people never see or fill the "website" field; bots often do.
  // Pretend success so bots learn nothing. (Rate limiting comes with ADM-09.)
  if (req.body.website) return res.redirect(303, '/get-involved/thanks');

  const { errors, value } = validateInquiry(req.body);
  if (Object.keys(errors).length) {
    // Re-show the form with the visitor's answers kept and errors listed.
    return res.status(422).render('get-involved', { title: 'Get Involved', options, values: value, errors });
  }
  try {
    await inquiries.addInquiry(value); // saved to PostgreSQL (CONTACT, INQUIRY, ...)
  } catch (err) {
    return next(err);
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
