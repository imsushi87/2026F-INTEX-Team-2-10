# SRCA Web App (INTEX Fall 2026)

Public website, staff admin portal and (next) offline field app for
**Solomon Rise & Care Association (SRCA)**. Node.js + Express + EJS.

## Run it locally

```bash
npm install        # first time, and after package.json changes
npm run dev        # auto-restarts when you save a file
```

Open http://localhost:3000 for the public site and http://localhost:3000/admin for the staff portal.

## Pages (16-screen plan; screens 1–12 built here)

| # | Screen | URL | Notes |
|---|--------|-----|-------|
| 1 | Home | `/` | Full-width team photo hero + mission, 3 tall pillar columns with headline stats, "job first" story, map teaser, Get Involved paths |
| 2 | About & Accountability | `/about` | Story, who we serve, leadership, partners, legal status, where money goes, documents |
| 3 | Our Work | `/our-work` | One section per pillar (`#education`, `#basic-needs`, `#jobs`) + SRCA business profiles |
| 4 | Impact Map | `/impact-map` | Leaflet + OpenStreetMap (external API), pillar filters, detail panel, plain list fallback |
| 5 | Get Involved / Contact | `/get-involved` | Donate / University / Business paths, inquiry form with conditional fields, named contact |
| 6 | Privacy Policy | `/privacy` | Plain-language policy with on-page contents |
| 7 | Staff sign in | `/admin/login` | Email, password, MFA code (layout only) |
| 8 | Dashboard | `/admin` | 4 coloured KPI tiles, "Needs a reply" card (5+ business days), recent inquiries, quick actions |
| 9 | Inquiries (CRM) | `/admin/inquiries` | Search, status/type/owner filters, CSV export |
| 10 | Inquiry details | `/admin/inquiries/:id` | Status, owner, notes, history, repeat-email matching |
| 11 | Field entry review | `/admin/field-entries` | Pending/Approved/Rejected tabs, consent check, approve/reject with reason |
| 12 | Content | `/admin/content` | Pages/Projects/Businesses/Stories tabs, edit panel, Save draft / Publish, version number |
| 13–16 | Field app | — | Next step |

## Project layout

```
app.js                      Express setup: gzip, static files, cookie read, routers, 404/500
routes/public.js            Public pages, inquiry form POST, cookie-consent POST
routes/admin.js             Staff portal screens (preview mode: no auth yet)
services/store.js           TEMPORARY in-memory data (inquiries, field entries, content)
services/validate-inquiry.js Server-side form validation
data/site.js                Mission, stats (with source + as-of date), contact, partners, leaders, documents
data/pillars.js             The three pillars (one source of truth)
data/businesses.js          SRCA-owned business pilots
data/map-sites.js           Impact Map points (SAMPLE locations)
data/options.js             Dropdown values (inquiry types, statuses, staff…)
views/                      Public EJS pages + partials (head/header/footer)
views/admin/                Admin EJS pages + partials (sidebar layout, tables)
public/css/styles.css       All styles, mobile first. Brand colours/fonts are variables at the top; section 13 = Design 2 components
public/js/site.js           Menu, cookie banner, conditional form fields (site works without JS)
public/js/map.js            Impact Map
public/img/                 Logo mark, pillar icons, map teaser, photos/ (compressed WebP)
```

## Hooking up the database later

Routes only call functions in `services/store.js` (`addInquiry`, `listInquiries`, `updateInquiry`,
`listFieldEntries`, `reviewFieldEntry`, `listContent`, `saveContent`…). Replace that file with
PostgreSQL queries that return the same shapes and the views don't change. Likewise, the stats in
`data/site.js` should become a query over approved field entries (WEB-03 / FIELD-08).

## Behavioral requirements

| Requirement | Status |
|-------------|--------|
| WEB-01 homepage hero with mission, one primary CTA, optimized visual, polished on mobile | Complete |
| WEB-02 three pillars with descriptions and working detail links | Complete |
| Public pages share header/footer; responsive at 360px, 393px, 768px, 1280px with no sideways scroll | Complete |
| Accessibility: axe-core scan finds no WCAG 2.2 AA violations on all 13 pages; skip link, labels, focus rings, error summary | Complete (run Lighthouse for the official score) |
| Inquiry form validates on the server and shows a confirmation | Complete |
| Inquiry saved to PostgreSQL | Not complete (kept in memory for now) |
| Cookie consent banner sets a cookie (IS 403) | Complete |
| External API (IS 403): Leaflet + OpenStreetMap on the Impact Map | Complete |
| Logged-in metric (IS 403): inquiries with no reply after 5 business days | Complete (front end; needs login) |
| Staff login, MFA, roles | Not complete (layout only, APP-05/06/07) |
| Impact Map shows approved field entries | Not complete (sample locations) |
| Field app (screens 13–16) | Not complete |

## Content decisions to confirm with SRCA

- **Mission and stats** are SRCA's own, from their presentation (SR&C program data, Nov 2026). The site shows that source and date.
- **Photos** come from SRCA's presentation, compressed to WebP. Photos of children were left out until guardian consent is recorded. Confirm SRCA is happy for the team and work photos to be public.
- **Named contact, leadership names and documents** are placeholders in `data/site.js` (search for `TODO(SRCA)`).
- **Map locations** are sample points in real towns (Honiara, Auki, Kirakira, Gizo), clearly labelled as samples.
- **Employees:** the site uses 110 (SRCA program data); the kickoff deck says about 115.
- **Visual design:** Design 2 "Ocean Bold" (chosen in Tuesday's FigJam review): deep teal, coral and sand, full-width photo hero, tall colour pillar columns, admin top navigation with coloured KPI tiles. Colours live in the tokens at the top of `styles.css`.
- **Logo** is a placeholder until BRAND-03 is final.

## Page weight (Solomon Islands target: under 1 MB)

Home page on a phone is about 160 KB in total (HTML 3 KB + CSS 7 KB gzipped, 47 KB hero photo; the rest lazy-loads).
System fonts mean no font downloads.
