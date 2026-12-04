/**
 * routes/public.js — public pages for donors, funders and partners.
 * Nav order follows the team wireframes: Home, About, Our Work, Impact Map,
 * Get Involved (primary button). Privacy and staff sign-in live in the footer.
 */
const express = require('express');
const { randomUUID } = require('node:crypto');
const { rateLimit, ipKeyGenerator } = require('express-rate-limit');
const site = require('../data/site');
const pillars = require('../data/pillars');
const options = require('../data/options');
const catalog = require('../services/catalog'); // PROJECT, BUSINESS, LOCATION... in PostgreSQL
const fieldEntries = require('../services/field-entries'); // approved FIELDENTRY results
const content = require('../services/content'); // published PAGECONTENT and STORY
const inquiries = require('../services/inquiries'); // CRM in PostgreSQL
const notifications = require('../services/notifications'); // auto-reply email
const aiAssist = require('../services/ai'); // AI triage + draft reply for staff (never sent automatically)
const validateInquiry = require('../services/validate-inquiry');
const dataTables = require('../services/data-tables'); // keeps form dropdowns matching the database
const applications = require('../services/applications'); // university team applications

const router = express.Router();
// Pass errors from async handlers to the error page (Express 4 doesn't do this itself).
const wrap = (fn) => (req, res, next) => Promise.resolve(fn(req, res, next)).catch(next);
const reportDate = new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeZone: 'UTC' });
const formatReportDate = (date) => reportDate.format(new Date(date));

async function pillarResults(programs) {
  const { projects, employment } = await fieldEntries.approvedPillarResults(
    programs.activeProjects().map((project) => project.id),
    programs.activeBusinesses().map((business) => business.id)
  );
  return Object.fromEntries(pillars.map(({ slug, result }) => {
    const pillarId = programs.pillarRows.find((p) => p.slug === slug)?.id;
    const row = slug === 'jobs' ? employment : projects.find((p) => p.pillarId === pillarId && p.metric === result.metric);
    return [slug, {
      label: result.label,
      value: row?.value == null ? null : Number(row.value).toLocaleString('en-US'),
      asOf: row?.asOf,
    }];
  }));
}

/**
 * Business profiles, calculated the way the database guide says: people employed
 * and monthly revenue come from the business's latest APPROVED field entry,
 * revenue is stored in SBD and shown with a USD estimate from EXCHANGERATE, and
 * progress is BUSINESS.BusinessStageID.
 */
async function businessProfiles(programs) {
  return Promise.all(programs.activeBusinesses().map(async (b) => {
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
      id: `${kind}-${item.id}`, targetId: item.id, kind, name: item.name, pillar,
      href: `/impact-map/${kind}-${item.id}`,
      lat: e ? e.latitude : loc.lat, lng: e ? e.longitude : loc.lng,
      province: programs.placeName(item.locationId), detail: item.description,
      reviewedDate: e?.reviewedDate ?? null,
      reviewedLabel: e?.reviewedDate ? formatReportDate(e.reviewedDate) : null,
      result: kind === 'business' ? `Business stage: ${item.stage}` : `Project status: ${item.status}`,
      photo: (e && e.photo) || (item.photo && item.photo.src) || null,
      photoAlt: e?.photo ? e.photoAlt : item.photo?.alt || '',
    };
  };
  return [
    ...programs.activeProjects().map((p) => pin(p, 'project', p.pillar, sites.forProject(p.id))),
    ...programs.activeBusinesses().map((b) => pin(b, 'business', 'jobs', sites.forBusiness(b.id))),
  ];
}

// Shared lookups every public page can use. pageText('Home', 'Mission') is the
// latest PUBLISHED version from Site management (or the built-in text).
router.use(wrap(async (req, res, next) => {
  const [pageText] = await Promise.all([content.publishedText(), dataTables.refreshLists()]);
  Object.assign(res.locals, {
    site, pillars, options, pageText, formatReportDate,
    paragraphs: (page, section) => pageText(page, section).split(/\n\s*\n/).map((p) => p.trim()).filter(Boolean),
  });
  next();
}));

// 1. Home: hero + mission, three headline stats, pillar cards, Get Involved.
// Homepage map teaser: the same pins as the Impact Map, placed on a static basemap
// (public/img/map-base.webp, made by scripts/make-map-base.py) with the same Web
// Mercator projection and bounds, so the teaser always matches the real map.
const TEASER = { w: 960, h: 643, west: 156.8, east: 162.4, north: -7.3, south: -11.0 };
const mercY = (lat) => Math.log(Math.tan(Math.PI / 4 + (lat * Math.PI) / 360));
const PIN_COLORS = { blue: '#1d5fa6', green: '#2f6e45', gold: '#e8c547' };
// Convert each site's latitude/longitude to x/y pixels on the static teaser image.
function teaserPins(sites) {
  const colorOf = Object.fromEntries(pillars.map((p) => [p.slug, p.color]));
  return sites.filter((s) => s.lat != null && s.lng != null).map((s) => ({
    name: s.name,
    x: +(((s.lng - TEASER.west) / (TEASER.east - TEASER.west)) * TEASER.w).toFixed(1),
    y: +(((mercY(TEASER.north) - mercY(s.lat)) / (mercY(TEASER.north) - mercY(TEASER.south))) * TEASER.h).toFixed(1),
    fill: PIN_COLORS[colorOf[s.pillar]],
    stroke: colorOf[s.pillar] === 'gold' ? '#000' : '#fff',
  }));
}

router.get('/', wrap(async (req, res) => {
  const programs = await catalog.load();
  const [results, sites] = await Promise.all([pillarResults(programs), mapSites(programs)]);
  res.render('index', {
    title: 'Home',
    results,
    teaser: { ...TEASER, pins: teaserPins(sites) },
  });
}));

// 2. About & Accountability (combined, as in the wireframes).
router.get('/about', (req, res) => res.render('about', { title: 'About & Accountability' }));
router.get('/accountability', (req, res) => res.redirect(301, '/about#accountability'));

// 3. Our Work: all three pillars on one page with anchor links + businesses.
router.get('/our-work', wrap(async (req, res) => {
  const programs = await catalog.load();
  const [results, businesses, stories] = await Promise.all([
    pillarResults(programs), businessProfiles(programs), content.publicStories(),
  ]);
  res.render('our-work', {
    title: 'Our Work',
    results,
    businesses,
    plannedProjects: programs.activeProjects().filter((p) => p.pillar === 'jobs'),
    // Published, with consent, nobody withdrawn. Pillar from the story's project (businesses = jobs).
    stories: stories.map((st) => ({ ...st, pillar: st.businessId ? 'jobs' : catalog.pillarSlug(st.pillarName) })),
  });
}));
// Keep old per-pillar URLs (WEB-02 links) working by jumping to that section.
router.get('/our-work/:slug', (req, res, next) =>
  pillars.some((p) => p.slug === req.params.slug) ? res.redirect(301, `/our-work#${req.params.slug}`) : next()
);

// 4. Impact Map. Sites are sent to the page as JSON for Leaflet, and also
//    rendered as a plain list so the content works without JS or map tiles.
router.get('/impact-map', wrap(async (req, res) => {
  const activePillar = pillars.find((p) => p.slug === req.query.pillar)?.slug;
  const sites = await mapSites(await catalog.load());
  const visibleCount = activePillar ? sites.filter((s) => s.pillar === activePillar).length : sites.length;
  res.render('impact-map', { title: 'Impact Map', mapSites: sites, activePillar, visibleCount });
}));
router.get('/impact-map/:location', wrap(async (req, res, next) => {
  const sites = await mapSites(await catalog.load());
  const location = sites.find((item) => item.id === req.params.location);
  if (!location) return next();
  const report = await fieldEntries.latestPublicReport(location.kind, location.targetId);
  return res.render('impact-location', { title: location.name, location, report });
}));

// 5. Get Involved / Contact: three paths + inquiry form.
//    ?type=donor|university|business pre-selects the inquiry type.
router.get('/get-involved', wrap(async (req, res) => {
  // ?type=University (any case) prefills the inquiry type, mapped to the INQUIRYTYPE row.
  const type = validateInquiry.matchType(req.query.type);
  res.set('Cache-Control', 'no-store'); // Each displayed form gets its own retry token.
  const openProject = type === 'University' && typeof req.query.opportunity === 'string'
    ? (await catalog.openUniversityProjects()).find((p) => String(p.id) === req.query.opportunity)
    : null;
  const interest = openProject?.businessId ? 'jobs' : catalog.pillarSlug(openProject?.pillar);
  const pillar = pillars.find((p) => p.slug === req.query.pillar)?.slug || interest;
  const submissionToken = await inquiries.supportsSubmissionTokens() ? randomUUID() : null;
  res.render('get-involved', { title: 'Get Involved', options, values: {
    type, pillars: pillar ? [pillar] : [], support: openProject ? ['Student projects'] : [],
    message: openProject ? `Our team is interested in the ${openProject.title} project.\n\n` : '',
    submissionToken,
  }, errors: {} });
}));
router.get('/contact', (req, res) => res.redirect(301, '/get-involved#contact'));
router.get('/university-projects', wrap(async (req, res) => {
  res.render('university-projects', { title: 'University Projects', opportunities: await catalog.openUniversityProjects() });
}));

// A student team applies for one open project. Assigned, closed and ended projects are a 404,
// so nobody can apply for something that is no longer offered.
const applicationLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, limit: 10, standardHeaders: 'draft-8', legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  handler: (req, res) => renderApply(res.status(429), req.project, applications.validate(req.body || {}).value,
    { form: 'We’ve received several applications from your network. Please try again in an hour.' }),
});
const renderApply = (res, project, values, errors) => res.render('university-apply', { title: `Apply: ${project.title}`, project, values, errors });
const loadProject = wrap(async (req, res, next) => {
  req.project = (await catalog.openUniversityProjects()).find((p) => String(p.id) === req.params.id);
  return req.project ? next() : next('route');
});
router.get('/university-projects/thanks', (req, res) => res.render('thanks', {
  title: 'Thank you', heading: 'Thank you. Your application was sent.',
  lead: 'SR&C staff will review your proposal and email your team lead.',
}));
router.get('/university-projects/:id/apply', loadProject, (req, res) => renderApply(res, req.project, {}, {}));
router.post('/university-projects/:id/apply', loadProject, applicationLimiter, wrap(async (req, res) => {
  const done = () => res.redirect(303, '/university-projects/thanks');
  if (req.body.website) return done(); // honeypot: bots think it worked
  const { value, errors } = applications.validate(req.body);
  if (Object.keys(errors).length) return renderApply(res.status(422), req.project, value, errors);
  let saved;
  try {
    saved = await applications.submit(req.project.id, value);
  } catch (err) {
    console.error(err);
    return renderApply(res.status(503), req.project, value, { form: 'We couldn’t save your application just now. Your answers are still here. Please try again in a minute.' });
  }
  return saved.errors ? renderApply(res.status(422), req.project, value, saved.errors) : done();
}));

// Spam protection, part 2: at most 5 inquiries per hour from one network. Real people
// rarely send more than one; a bot hammering the form is stopped (nothing is saved).
function inquiryFeedback(req, res, status, values, errors) {
  const token = req.body?.submissionToken;
  values.submissionToken = validSubmissionToken(token) ? token : null;
  if (req.accepts(['html', 'json']) === 'json') {
    return res.status(status).json({ errors, contactEmail: errors.form ? site.contact.email : undefined });
  }
  return res.status(status).render('get-involved', { title: 'Get Involved', options, values, errors });
}

function validSubmissionToken(token) {
  return typeof token === 'string' && /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/.test(token);
}

const inquiryLimiter = rateLimit({
  windowMs: 60 * 60 * 1000,
  limit: 5,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  keyGenerator: (req) => ipKeyGenerator(req.ip),
  handler: (req, res) => {
    const minutes = Math.max(1, Math.ceil(Number(res.get('Retry-After')) / 60) || 60);
    return inquiryFeedback(req, res, 429, validateInquiry(req.body || {}).value, {
      form: `We’ve received several messages from your network. Please try again later (in about ${minutes} minutes).`,
    });
  },
});

// 5. Inquiry form submission (rate limited: 5 per hour per network).
router.post('/get-involved', inquiryLimiter, async (req, res, next) => {
  // Spam protection, part 1 (honeypot): real people never see or fill the "website"
  // field; bots often do. Pretend success so bots learn nothing.
  const thankYou = () => req.accepts(['html', 'json']) === 'json'
    ? res.json({ next: '/get-involved/thanks' })
    : res.redirect(303, '/get-involved/thanks');
  if (req.body.website) return thankYou();

  const { errors, value } = validateInquiry(req.body);
  if (Object.keys(errors).length) {
    // Re-show the form with the visitor's answers kept and errors listed.
    return inquiryFeedback(req, res, 422, value, errors);
  }
  try {
    if (validSubmissionToken(req.body.submissionToken) && await inquiries.supportsSubmissionTokens()) {
      value.submissionToken = req.body.submissionToken;
    }
    const saved = await inquiries.addInquiry(value); // saved to PostgreSQL (CONTACT, INQUIRY, ...)
    // Auto-reply runs in the background: a slow or failed email never delays the visitor.
    if (saved.created) notifications.inquiryReceived(saved.id);
    // AI triage and a draft reply for staff to review, also in the background.
    if (saved.created) aiAssist.inquiryReceived(saved.id);
  } catch (err) {
    // Database unreachable or rejected the row: keep the visitor's answers on the
    // form (instead of a blank error page) so they can try again without retyping.
    console.error(err);
    return inquiryFeedback(req, res, 503, value, {
      form: 'We couldn’t save your inquiry just now. Your answers are still here. Please try again in a minute.',
    });
  }
  // Post/Redirect/Get: refreshing the thank-you page can't submit twice.
  // (No personal data goes in the URL.)
  return thankYou();
});

// Confirmation page after a successful inquiry.
router.get('/get-involved/thanks', (req, res) =>
  res.render('thanks', { title: 'Thank you' })
);

// 6. Privacy policy.
router.get('/privacy', (req, res) => res.render('privacy', { title: 'Privacy Policy' }));

// Cookie choice from the banner. Works without JS (form post) and with JS (fetch).
router.post('/cookie-consent', (req, res) => {
  const choice = req.body.choice === 'all' ? 'all' : 'essential';
  // httpOnly is off because public/js/site.js reads it to hide the banner; Secure on HTTPS.
  res.cookie('srca_cookie_consent', choice, {
    maxAge: 365 * 24 * 60 * 60 * 1000, sameSite: 'lax', httpOnly: false, secure: req.secure,
  });
  if (req.get('accept')?.includes('application/json')) return res.json({ ok: true, choice });
  // Send the visitor back to the page they were on, but only if it is on this
  // site: redirecting to any Referer would let another site use us as an open redirect.
  let back = '/';
  try {
    const ref = new URL(req.get('referer') || '', `${req.protocol}://${req.get('host')}`);
    if (ref.host === req.get('host')) back = ref.pathname + ref.search;
  } catch (e) { /* bad Referer: go home */ }
  res.redirect(303, back.startsWith('/') && !back.startsWith('//') ? back : '/');
});

module.exports = router;
