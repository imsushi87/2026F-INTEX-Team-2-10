# SRCA Web App (INTEX Fall 2026)

Public website, staff admin portal and offline field app for
**Solomon Rise & Care Association (SRCA)**. Node.js + Express + EJS.

## Handoff documents

| Document | What it covers |
|---|---|
| [docs/admin-guide.md](docs/admin-guide.md) | Step-by-step guide for SRCA staff (no developer needed), including the sign-off test |
| [docs/runbook.md](docs/runbook.md) | Health checks, logs, rollback, restore and escalation |
| [docs/threat-model.md](docs/threat-model.md) | Threats, the protections in place and remaining risks |
| [docs/database-roles.md](docs/database-roles.md) | Database roles and grants (`database/005_roles.sql`) |
| [docs/build-vs-buy.md](docs/build-vs-buy.md) | Build, configure or buy for the CRM, site management and email |
| [docs/running-costs.md](docs/running-costs.md) | Every paid service and its monthly cost |
| [docs/email-setup.md](docs/email-setup.md) | Amazon SES, SPF, DKIM and DMARC |
| [docs/ai-features.md](docs/ai-features.md) | AI triage, draft replies and donor updates: service, data sent, cost, setup and accuracy |
| [docs/brand/](docs/brand/README.md) | Logo files and brand guide |

## Run it locally

One-time database setup (each teammate builds their own copy):

1. Install PostgreSQL + pgAdmin. In pgAdmin, right-click **Databases > Create > Database...** and name it `srca`.
2. Open a Query Tool on `srca` and run `database/srca_create.sql`, then `database/srca_populate.sql`.
3. Copy `.env.example` to `.env` and set `DB_PASSWORD` (and `DB_USER` if it isn't `postgres`), plus
   `DEMO_STAFF_PASSWORD` (12+ characters) and a `SESSION_SECRET`. Never commit `.env`.

```bash
npm install          # first time, and after package.json changes
npm run db:check     # prints "Core tables found: 4 of 4." and the current inquiry count
npm run seed:staff   # gives the 5 sample staff DEMO_STAFF_PASSWORD (rerun after reloading the SQL)
npm run dev          # auto-restarts when you save a file
npm test             # sign-in, MFA, roles and field-app tests (uses your local database)
```

### Staff sign-in (demo)

Go to `/admin/login` and sign in with a sample email below and your `DEMO_STAFF_PASSWORD`. The first
time, the site shows a QR code: scan it with an authenticator app (Google Authenticator, Microsoft
Authenticator, Authy...) and enter the 6-digit code. After that, every sign-in asks for a code.

| Role | Email | Can do |
|---|---|---|
| Admin | `gtuhaika@srca.org` | Everything, plus CSV export and the Staff page (accounts, roles, approvals) |
| Editor | `ecarter@srca.org`, `dfiu@srca.org` | Update inquiries, review field entries, edit and publish content |
| Viewer | `rkwaiga@srca.org`, `psade@srca.org` | Read-only |

The field app (`/field`) uses the same accounts but only for staff with `CanSubmitFieldEntries`
(Grace, Ruth, Peter). Set up the code at `/admin/login` once, then sign in on the phone with email,
password and code. Lost phone: an Admin uses **Staff > Manage > Reset sign-in codes**.

### Managing staff (Admins, no developer needed)

- **New people** click *Request access* on the sign-in page. The account stays switched off until an
  Admin approves it on **Staff** (the tab shows how many are waiting) and picks the role, or declines it.
- **Add someone directly:** Staff > *Add a staff member*, with a temporary password given in person.
- **Change a role, name, email, field app access or public contact listing:** Staff > *Manage*.
  Role changes apply on the person's next click. You can't change your own role or remove yourself,
  and there is always at least one active Admin.
- **Forgotten password:** Staff > Manage > *Forgotten password*. Anyone can change their own password
  by clicking their name (top right).
- **Remove:** Staff > Manage > *Remove access*. They're signed out at once and their open inquiries
  become Unassigned. People with history (notes, reviews, sign-ins) are kept but switched off so
  records still say who did what, and can be restored; everyone else is deleted.
- Every one of these actions is written to AUDITLOG.

How the state is stored (no extra columns, per the database context document): *Active* is
`Active = TRUE`; *waiting for approval* is `Active = FALSE` with a real password hash and no
`LastLogin`; *removed* accounts have their password hash and MFA secret cleared.

Rerunning `srca_populate.sql` resets your local data to the sample rows. If someone changes the
database design, they update both SQL files in `database/` in the same pull request and everyone reruns them.

Open http://localhost:3000 for the public site and http://localhost:3000/admin for the staff portal.

## Pages (all 16 planned screens are built)

| # | Screen | URL | Notes |
|---|--------|-----|-------|
| 1 | Home | `/` | Full-width team photo hero + mission, 3 tall pillar columns with headline stats, "job first" story, map teaser, Get Involved paths |
| 2 | About & Accountability | `/about` | Story, who we serve, leadership, partners, legal status, where money goes, documents |
| 3 | Our Work | `/our-work` | One section per pillar (`#education`, `#basic-needs`, `#jobs`) + SRCA business profiles |
| 4 | Impact Map | `/impact-map` | Leaflet + OpenStreetMap (external API), pillar filters, detail panel, plain list fallback |
| 5 | Get Involved / Contact | `/get-involved` | Donate / University / Business paths, inquiry form with conditional fields, named contact |
| 6 | Privacy Policy | `/privacy` | Plain-language policy with on-page contents |
| – | University projects | `/university-projects` | Open problems (OPENPROBLEM) for student teams, each linking to the inquiry form with the type filled in. Applications, rubric scoring and milestones are not built yet |
| – | Impact location | `/impact-map/:location` | One project or business: details, latest approved field report and its photo |
| 7 | Staff sign in | `/admin/login` | Email + password, then a 6-digit authenticator code (QR setup on first sign-in). *Request access* at `/admin/request-access` |
| – | Staff (Admin) | `/admin/staff` | Approve/decline requests, add staff, change roles, reset passwords and codes, remove/restore. My account: `/admin/account` |
| – | Audit log (Admin) | `/admin/audit` | Who signed in, changed, approved, published or exported what, and when. Filter by action, staff member and record type; read-only |
| 8 | Dashboard | `/admin` | 4 coloured KPI tiles, "Needs a reply" card (5+ business days), recent inquiries, quick actions |
| 9 | Inquiries (CRM) | `/admin/inquiries` | Search, status/type/pillar/owner filters, Archived tab, CSV export (Admin only) |
| 10 | Inquiry details | `/admin/inquiries/:id` | Status, owner, notes, history, repeat-email matching |
| 11 | Field entry review | `/admin/field-entries` | Pending/Approved/Rejected tabs, consent check, approve/reject with reason |
| 12 | Content | `/admin/content` | Pages/Projects/Businesses/Stories tabs, edit panel, Save draft / Publish, version number |
| 13 | Field login | `/field` | Email, password and authenticator code. First sign-in needs signal, then the app opens offline (14-day session) |
| 14 | Field home | `/field` | Big tap tiles (Visit, People served, Business metrics, Story), "N not sent yet" / "All sent to the office ✓", entries that need fixing, Send now, recent entries |
| 15 | New entry | `/field` | Same 3 steps for every type, with the type in a coloured banner on each step (*Change* to switch): where/when (project or business, date, GPS) → numbers + note → optional photo + consent (guardian for children) and a *Check before saving* summary. "+ New" asks the type first. Then a *Saved* screen that follows the entry until the office has it |
| 16 | Not sent yet | `/field` | Unsent entries with plain statuses (Not sent yet, Sending, Will retry, Needs fixing + reason + Fix), last time something reached the office |

## Project layout

```
app.js                      Express setup: gzip, static files, cookie read, routers, 404/500
routes/public.js            Public pages, inquiry form POST, cookie-consent POST
routes/admin.js             Staff portal screens (sign-in required; roles enforced per route)
routes/auth.js              Sign-in with MFA, sign-out, request access, field app sign-in
services/db.js              PostgreSQL connection pool (knex + pg), settings from .env / Beanstalk
services/inquiries.js       CRM in PostgreSQL: form submissions, list/filters, details, notes, status history
services/field-entries.js   Field entries: sync (no duplicates, conflicts), review, photos, consent
services/content.js         Site management: versioned page text, stories + consent, projects/businesses
services/catalog.js         Projects, businesses, places, metric types, exchange rates, dropdown lists
services/auth.js, staff.js  Staff sign-in, roles/permissions, audit log, staff management
services/session.js         Staff session cookie, stored in PostgreSQL (connect-pg-simple)
services/totp.js            Authenticator-app (TOTP) codes for MFA
services/email.js           Sends email through Amazon SES (or logs it on a laptop)
services/notifications.js   Auto-reply, owner notification and 5-business-day reminder emails
database/                   srca_create.sql (tables, keys, constraints) + srca_populate.sql (lookups + sample data)
scripts/db-check.js         `npm run db:check`: confirms the database connection
services/validate-inquiry.js Server-side form validation
data/site.js                Mission, stats (with source + as-of date), contact, partners, leaders, documents
data/pillars.js             The three pillars (one source of truth)
data/options.js             Dropdown values (inquiry types, statuses, staff…)
views/                      Public EJS pages + partials (head/header/footer)
views/admin/                Admin EJS pages + partials (sidebar layout, tables)
public/css/styles.css       All styles, mobile first. Brand colours/fonts are variables at the top; section 13 = Design 2 components
public/js/site.js           Menu, cookie banner, conditional form fields (site works without JS)
public/js/map.js            Impact Map
public/js/theme.js          Light/dark theme toggle
routes/field.js             Field app shell, service worker, manifest, sync API (/api/field/*)
data/programs.js            Display-only extras with no database column: map pins per location, business photo
data/page-sections.js       Which public text staff can edit (PAGECONTENT Page + Section) and its built-in default
views/field/app.ejs         Field app: all 4 screens in one small page
views/field/sw.js           Service worker (offline copy of the app + background sync)
public/field/               Field app CSS, screen logic (field.js), outbox/sync (outbox.js), icons
public/img/                 Logo mark, pillar icons, map teaser, photos/ (compressed WebP)
```

## Database

The app follows the approved PostgreSQL design (58 tables; `database/srca_create.sql` + `srca_populate.sql`).
Projects, businesses, locations, metric types, entry types and exchange rates are read from the
database (`services/catalog.js`); form fields and the field app's sync payload are named after the
columns they fill.

Everything staff create or change is stored in PostgreSQL (nothing is kept only in server memory):

- **Connected:** the inquiry form, Inquiries list (search, filters, CSV), Inquiry details (status,
  owner, notes, history, repeat-email matching) and the dashboard numbers read and write PostgreSQL
  through `services/inquiries.js`. Owner dropdowns list active rows from `STAFFUSER`.
- **Field entries** (`services/field-entries.js`): the field app syncs into `FIELDENTRY`, `ENTRYMETRIC`,
  `PHOTO`, `ENTRYPHOTO` and `PHOTOCONSENT`. A retried sync never duplicates (`DeviceEntryID`). If the
  phone edits an entry that changed in the office, nothing is overwritten: staff pick a version, saved as
  Version + 1. (The phone's competing copy waits in server memory, because the schema has no column for
  it; the phone keeps its own copy, so a restart just means the next sync raises it again.) Editors and
  Admins approve or reject; only approved entries feed business figures and the Impact Map.
- **Site management** (`services/content.js`): page text in `PAGECONTENT` (every save is a new Version;
  Draft until an Editor/Admin publishes; old versions can be republished or copied into a new draft);
  stories in `STORY` with `STORYCONSENT` and `STORYPHOTO`; project and business details in `PROJECT` /
  `BUSINESS` (add and edit). Which bits of public text are editable is listed in `data/page-sections.js`.
- **Consent:** a story or photo is public only when everyone in it gave consent (a guardian for children)
  and nobody has withdrawn it. Staff withdraw consent from Site management or Field entries; the row is
  kept with who and when, and the item leaves the public site immediately.
- **Public results:** Home and Our Work show dated metrics from approved field reports.
  Service counts add across active projects; employment uses the latest approved headcount
  per active business. The November 2026 program snapshot remains available on Our Work.
- **Who did it:** notes, status changes, reviews and exports are credited to the signed-in staff
  member (`req.staff.id` from the session). Every create, update, publish, approval, consent withdrawal,
  sign-in and CSV export is written to `AUDITLOG`, including inquiry status, owner, spam
  and reply changes and new notes (the log records which note, not its text). Admins read it at
  `/admin/audit`; nothing in the portal can edit or delete log rows.
- **Sessions** are stored in a `session` table that the app creates automatically on first start
  (connect-pg-simple), so staff stay signed in across restarts and multiple Beanstalk servers.
- Table and column names are lowercase in queries (`inquiry`, `contactfirst`): the create script
  uses unquoted names. Emails are stored lowercase (a CHECK constraint enforces it).
- Use `db.transaction()` when one action writes several tables, and always pass user input as
  parameters (knex does this; with `db.raw` use `?` placeholders).

### On AWS (Elastic Beanstalk + RDS)

Set Beanstalk environment properties with the same names as `.env`: `DB_HOST` (RDS endpoint),
`DB_PORT=5432`, `DB_NAME=srca`, `DB_USER` and `DB_PASSWORD` (from Secrets Manager), `DB_SSL=true`,
`NODE_ENV=production` and `SESSION_SECRET` (a long random string, also from Secrets Manager). The app
refuses to start in production without `SESSION_SECRET`. Session cookies are HTTPS-only in production;
set `COOKIE_SECURE=false` only while the site is on plain HTTP. The database user needs permission
to create the `session` table on first start (or create it once with the SQL in
`node_modules/connect-pg-simple/table.sql`).
For a new database, run the create and populate scripts. For an existing database, apply
`database/001_inquiry_archive.sql` before deploying the inquiry archive feature. It adds a nullable
column and preserves existing records. Admins and Editors can archive or restore inquiries from the
detail page, and archived records are available under Inquiries → Archived. The RDS security group should allow port 5432 only from
the Beanstalk instances' security group.

## Behavioral requirements

| Requirement | Status |
|-------------|--------|
| WEB-01 homepage hero with mission, one primary CTA, optimized visual, polished on mobile | Complete |
| WEB-02 three pillars with descriptions and working detail links | Complete |
| Public pages share header/footer; responsive at 360px, 393px, 768px, 1280px with no sideways scroll | Complete |
| Accessibility (WCAG 2.2 AA): skip link, labels, focus rings, error summary, alt text, contrast | Complete: Lighthouse accessibility 100 on the 5 key pages, desktop and mobile (12/2) |
| Inquiry form validates on the server and shows a confirmation | Complete |
| Inquiry saved to PostgreSQL | Complete (CONTACT, INQUIRY, INQUIRYPILLAR, INQUIRYSUPPORT, NOTE, STATUSHISTORY) |
| Cookie consent banner sets a cookie (IS 403) | Complete |
| External API (IS 403): Leaflet + OpenStreetMap on the Impact Map | Complete |
| Logged-in metric (IS 403): inquiries with no reply after 5 business days | Complete |
| Staff login, MFA, roles | Complete (APP-05/06/07): bcrypt passwords, authenticator-app MFA, database sessions, Admin/Editor/Viewer permissions, audit log of sign-ins, changes and exports with an Admin audit page, `npm test` |
| Staff management | Complete: request access + Admin approval, add/edit/remove/restore staff, role changes, password resets, all audited |
| Impact Map shows approved field entries | Complete: pins use the GPS of each project's latest approved entry (else its town), photos only with consent |
| Field app (screens 13–16) works offline: airplane-mode test of 10 entries with photos, all synced with no duplicates | Complete: syncs into PostgreSQL, no duplicates, conflicts resolved by staff |
| Site management: drafts, publishing by Editor/Admin, version history | Complete (`PAGECONTENT`, `STORY`, `PROJECT`, `BUSINESS`) |
| Story and photo consent, guardian for children, withdrawal takes items off the site | Complete |
| Spam protection and rate limiting on the inquiry form | Complete: honeypot + 5 submissions per hour per network |
| Auto-reply and owner notification emails | Built (Amazon SES): auto-reply to the submitter, email to the assigned owner, reminder after 5 business days with no response, all logged in EMAILLOG. Turns on when `EMAIL_FROM` is set; setup and DNS in [docs/email-setup.md](docs/email-setup.md) |
| AI-assisted features: inquiry triage, draft replies, donor updates from field data | Built (Claude on Amazon Bedrock, us-east-2): suggestions and drafts only, a person approves everything that goes out; overrides logged to measure accuracy; every donor-update figure links to its field entry; no beneficiary personal data or photos sent; rules/templates if the AI is unavailable; 36-inquiry accuracy test. Turns on when `AI_MODEL` is set; service, data, cost and setup in [docs/ai-features.md](docs/ai-features.md) |

## Content decisions to confirm with SRCA

- **Mission and stats** are SRCA's own, from their presentation (SR&C program data, Nov 2026). The site shows that source and date.
- **Photos** come from SRCA's presentation, compressed to WebP. Photos of children were left out until guardian consent is recorded. Confirm SRCA is happy for the team and work photos to be public.
- **Named contact, other committee members, documents and spending percentages** still need SRCA's real details in `data/site.js` (search for `TODO(SRCA)`). Until then the Accountability documents show "Coming soon".
- **Map locations** use the GPS of each project's latest approved field entry, falling back to the town where it works. The sample field entries are labelled as samples on the public pages.
- **Employees:** the site uses 110 (SRCA program data); the kickoff deck says about 115.
- **Visual design:** Design 2 layout (full-width photo hero, tall colour pillar columns, admin top navigation with coloured KPI tiles) in the Rise + Care logo colours: flag blue `#1d5fa6`, yellow `#e8c547`, green `#2f6e45` (softened from the logo's flag colours so text passes WCAG AA), black and white; see [docs/brand/brand-guide.md](docs/brand/brand-guide.md). Light and dark themes (header toggle, defaulting to the device setting). Colours live in the tokens at the top of `styles.css`.
- **Fonts:** DejaVu Sans Bold for headings (the logo's lettering) and Lora for body text, self-hosted in `public/fonts/` (DejaVu subset to Latin, about 23 KB).
- **Logo:** the team's Rise + Care logo, in `public/img/brand/`. Black lettering on light backgrounds, white lettering on dark ones; the version without "SR&C" is used at small sizes (header, favicon, app icon) and the full version where it is large enough to read.

## How the field app works offline

1. **The app saves itself on the phone.** A service worker (`views/field/sw.js`) keeps a copy of the app (about 150 KB with logos and fonts) so it opens with no signal. Android can "Add to Home screen" (`/field/manifest.webmanifest`).
2. **Every entry is saved on the phone first** in an "outbox" (IndexedDB, `public/field/outbox.js`). Nothing is lost if signal drops or the phone restarts.
3. **When signal comes back, the outbox sends entries one at a time** to `POST /api/field/entries`: on app open, when the phone goes online, every 30 seconds, on the Sync button, and through Android Background Sync even if the app is closed.
4. **No duplicates.** Each entry gets an ID made on the phone. If the same entry arrives twice, the server recognises it and keeps one.
5. **Photos are shrunk on the phone** (max 1024 px, about 150 KB) and sent separately after the text (`POST /api/field/entries/:id/photo`), so the record reaches staff even on weak signal.
6. **Conflicts are kept, not overwritten.** If an entry was edited on the phone after the office already reviewed it, staff see both versions in Field entry review and choose one.
7. **Honest status.** *Will retry* means the office couldn't be reached (no signal, weak signal, server down) and the phone keeps trying. *Needs fixing* means the office can't accept the entry as it is (e.g. Business metrics saved for a project); it shows why, stops retrying, and *Fix* opens it. The header badge says *Online* only once the office has actually answered (*Weak signal* when the phone has a network but the office can't be reached).
8. **Each person's entries are sent by them.** Entries remember who recorded them. If someone signs out with entries not sent, they stay on the phone and send next time that person signs in; another person signing in on the same phone never sends (or is credited with) them.

What each type needs (checked on the phone and again by `routes/field.js`): *Business metrics* only for a business, with at least one number; *People served* at least one number; *Story* a few words of story (photo optional); *Visit* nothing extra. The pillar comes from the project (businesses count as Job creation) and is shown under the picker.

To test: open `/field` in Chrome, sign in as a field account (e.g. Ruth or Peter, or add a test one on **Staff > Add a staff member** as a Viewer with *Field app* access; set up its code once at `/admin/login`), then DevTools → Network → Offline. Record entries, switch back online, and check `/admin/field-entries`.
**Known limitation:** photos are saved to `uploads/field/` on the web server, so a deploy or a replaced server loses them. Next step: store them in S3. A photo whose upload is interrupted is resent whole on the next try (photos are about 150 KB after the phone shrinks them). Bump `APP_VERSION` in `routes/field.js` when field files change so phones update.

## Page weight (Solomon Islands target: under 1 MB)

Home page on a phone is about 160 KB in total (HTML 3 KB + CSS 7 KB gzipped, 47 KB hero photo; the rest lazy-loads).
Fonts are self-hosted WOFF2 files (about 87 KB for all four, cached for 7 days), so there are no third-party font requests.

## Deploying (AWS Elastic Beanstalk)

The live site is https://srca.2-10.is404.net (Elastic Beanstalk environment `srca-env`, us-east-2).

- **Every pull request** runs the tests against a fresh PostgreSQL built from `database/*.sql`.
- **Every merge to `main`** runs the tests again, then deploys to `srca-env` (about 5 minutes). Watch it under the repo's **Actions** tab. To redeploy without a new merge, open **Actions > Test and deploy > Run workflow**.
- AWS sign-in uses GitHub OIDC and the IAM role `srca-github-deploy`, which only trusts `main` of this repo. No AWS keys are stored in GitHub.
- `.ebextensions/01-https-redirect.config` keeps the HTTP-to-HTTPS redirect on the load balancer.
- **Something broken?** Follow the operations runbook in [`docs/runbook.md`](docs/runbook.md): health checks (`/health`, `/health/db`), Beanstalk logs, database connection, rollback, restore and escalation.
- **The database is never changed by a deploy.** Never run `srca_create.sql` against the live RDS database: it drops every table. Apply `database/002_inquiry_submission_token.sql` to enable duplicate protection for inquiry retries on an existing database, `database/003_email_overdue_reminder.sql` to enable the 5-business-day reminder emails, and `database/004_ai_features.sql` to enable AI triage. The form still accepts submissions on the previous schema and offers a contact link if it can't confirm receipt.
