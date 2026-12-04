# SRCA threat model (STRIDE)

What we protect, who might attack it, the protections that are in the code today, and the risks that remain. Use it to decide what to fix next and to brief whoever maintains the system after the student team.

Every protection below was checked against the code in this repository (file names are given so a developer can confirm).

## 1. What we protect (assets)

| Asset | Where it lives | Why it matters |
|---|---|---|
| Inquiry personal data (names, emails, phones, organisations, messages, giving range) | RDS: `CONTACT`, `INQUIRY`, `NOTE`, `STATUSHISTORY`; CSV exports | Donor and partner privacy; SRCA's reputation |
| Staff accounts (password hashes, MFA secrets, roles) | RDS: `STAFFUSER`, `STAFFROLE`; `session` table | A stolen Admin account can read and export everything |
| Field entries and photos of beneficiaries, including consent for minors (guardian name) | RDS: `FIELDENTRY`, `ENTRYMETRIC`, `PHOTO`, `PHOTOCONSENT`, `STORY`, `STORYCONSENT`; photo files in `uploads/field/` on the web server | People in vulnerable situations, including children; consent can be withdrawn |
| Public results and page content | RDS: `PAGECONTENT`, `STORY`, approved `FIELDENTRY` rows | Donors trust the numbers; defacement hurts credibility |
| Audit log | RDS: `AUDITLOG` | Shows who signed in, changed, approved, published or exported what |
| Secrets (DB password, `SESSION_SECRET`) | AWS Secrets Manager, Beanstalk environment properties | Give full database access or let someone forge sessions |

## 2. Who might attack (actors)

| Actor | Likely goal |
|---|---|
| Spam bots and scrapers | Flood the inquiry form, guess passwords |
| Opportunistic attackers on the internet | Break in through a known weakness, steal data, deface the site |
| A former staff member or someone with a stolen phone/password | Keep access after leaving, read or export data |
| A curious or careless signed-in user (Viewer or Editor) | Do something their role should not allow |
| Someone who finds or steals a field worker's phone | Read unsent entries and photos |
| Other sites on the shared class domain (`*.is404.net`) | Cross-site requests from a "same-site" origin (see residual risks) |

## 3. Trust boundaries

```
Visitor / staff browser ──HTTPS──> Application Load Balancer (ACM cert, port 80 redirects to 443)
                                        │
                                        ▼
                         EC2 instances (Elastic Beanstalk, nginx + Node/Express)
                                        │  TLS (DB_SSL=true)
                                        ▼
                         RDS PostgreSQL (port 5432 open only to the Beanstalk security group)

Field worker phone (service worker + IndexedDB outbox, offline for days)
        ──HTTPS when signal returns──> /api/field/* on the same app
```

1. **Internet to load balancer.** Anyone can reach the public pages, the inquiry form, `/admin/login`, `/admin/request-access` and `/api/field/login`.
2. **Load balancer to EC2.** Only HTTPS traffic forwarded by the ALB. Express trusts only private-network proxy hops (`app.set('trust proxy', 'loopback, linklocal, uniquelocal')` in `app.js`), so rate limits see the real visitor IP.
3. **EC2 to RDS.** The app connects with `DB_USER`/`DB_PASSWORD` from Secrets Manager. The RDS security group allows 5432 only from the Beanstalk instances (runbook section 1).
4. **Phone to server.** The phone is outside our control. The server re-checks everything the phone sends (`routes/field.js`).
5. **Deploy pipeline.** GitHub Actions deploys `main` through the IAM role `srca-github-deploy` using GitHub OIDC (`.github/workflows/deploy.yml`); no AWS keys are stored in GitHub.

## 4. Threats and the protections in place

| STRIDE | Threat | Protections that exist in the code | Where |
|---|---|---|---|
| **S**poofing | Password guessing on staff sign-in | bcrypt hashes (cost 12); 10 failed tries per 15 min per IP + email; generic "Email or password is incorrect" message; a dummy bcrypt check for unknown emails so timing does not reveal which emails exist; 12-character minimum password | `services/auth.js`, `routes/auth.js` (`loginLimiter`), `services/staff.js` (`PASSWORD_MIN = 12`) |
| Spoofing | Stolen password used alone | TOTP authenticator-app MFA required for every sign-in (portal and field app); secret saved only after the person proves it with a code; 6-digit code limited to 5 tries per pending sign-in and 15 per IP per 15 min; constant-time code comparison | `services/totp.js`, `routes/auth.js` (`codeLimiter`, `MAX_CODE_TRIES`) |
| Spoofing | Session fixation or cookie theft | Session ID regenerated after the password and again after the code; cookie `srca.sid` is HttpOnly, SameSite=Lax, Secure in production, 8-hour rolling lifetime (14 days for the field app); signed with `SESSION_SECRET` (app refuses to start in production without it); sessions stored in PostgreSQL | `services/session.js`, `routes/auth.js` |
| Spoofing | Former staff keep access | Every request re-reads the account from `STAFFUSER`, so "Remove access" or a role change applies on the next click; Admin can "Reset sign-in codes" for a lost phone | `middleware/auth.js` (`requireAuth`), `services/staff.js` |
| Spoofing | Fake staff sign-ups | "Request access" accounts are created switched off until an Admin approves; same reply whether or not the email exists; honeypot field; 5 requests per hour per IP | `routes/auth.js` (`requestLimiter`) |
| **T**ampering | SQL injection | All queries use knex with bound parameters; the few `db.raw` calls use `?` placeholders or fixed SQL text | `services/*.js` |
| Tampering | Cross-site scripting (XSS) | EJS escapes output by default (`<%= %>`); helmet Content Security Policy: scripts only from self, a per-response nonce, and unpkg.com for Leaflet (pinned with SRI hashes); `object-src 'none'`, `frame-ancestors 'none'`, `form-action 'self'` | `app.js`, `views/impact-map.ejs` |
| Tampering | Field app sends bad or forged data | Server re-validates every field (types, lengths, known project/business/metric IDs, coordinates, consent for every person in a photo, guardian for minors); JSON body limit 50 KB; photo must be a JPEG under 1 MB; entries are credited to the signed-in person, never a name the phone sends; another person's entry ID is refused | `routes/field.js` |
| Tampering | Two editors overwrite each other, or the phone overwrites office edits | Review refuses an entry someone already reviewed; phone/office conflicts are kept and an Editor chooses; page text saves are new versions, never overwrites | `services/field-entries.js`, `services/content.js` |
| Tampering | Cross-site request forgery (CSRF), login CSRF or forced sign-out | Every POST to `/admin` and `/api/field` is refused unless its `Origin` header is this site (blocks other `*.is404.net` sites too); SameSite=Lax cookie; sign-out is POST only; redirects after sign-in only go to `/admin` paths (`safeNext`) | `app.js`, `services/session.js`, `routes/auth.js` |
| Tampering | Malicious deploy | Only `main` of the team repo can assume the deploy role (OIDC trust policy); tests must pass before deploy | `.github/workflows/deploy.yml`, runbook |
| **R**epudiation | "I didn't do that" | `AUDITLOG` row for every sign-in, create, update, publish, approve/reject, consent withdrawal, staff change and CSV export, with staff ID and time; Admin-only read-only audit page; no portal action can edit or delete log rows; after `005_roles.sql` the app's DB user cannot UPDATE or DELETE `auditlog` | `services/auth.js` (`audit`), `routes/admin.js`, `database/005_roles.sql` |
| **I**nformation disclosure | Viewer or Editor sees or does more than allowed | Roles Admin / Editor / Viewer checked on the server for every change (`requirePermission`), not only by hiding buttons; CSV export, Staff and Audit log are Admin only | `services/auth.js` (`PERMISSIONS`), `middleware/auth.js` |
| Information disclosure | Bulk export of donor data | CSV export Admin only and audited ("N rows"); cells quoted and any value starting with `=`, `+`, `-` or `@` is prefixed with `'` so it cannot run as a formula in Excel | `routes/admin.js` (`/inquiries.csv`) |
| Information disclosure | Traffic sniffed | HTTPS at the ALB with an ACM certificate; port 80 permanently redirects to HTTPS (kept in code so Beanstalk cannot reset it); Secure cookies; RDS connection uses TLS | `.ebextensions/01-https-redirect.config`, `services/db.js` |
| Information disclosure | Secrets leaked from code | No secrets in the repository (`.env` is git-ignored); production values come from Secrets Manager into Beanstalk environment properties; SES sends with the instance role (no SMTP password) | `services/db.js`, `.gitignore`, `docs/email-setup.md` |
| Information disclosure | Error pages or health checks reveal internals | Generic error page; `/health/db` answers only "ok"/"unreachable"; full errors go only to server logs | `app.js` |
| Information disclosure | Beneficiary photos published without consent | A story or photo is public only when everyone in it consented (guardian for a child) and nobody withdrew; withdrawing takes it off the public site at once and records who and when | `services/content.js`, `services/field-entries.js` |
| Information disclosure | Public form used to find staff emails or spam third parties | Request access gives the same reply for known and unknown emails; auto-replies never repeat the visitor's message and go at most once a day per address | `routes/auth.js`, `services/notifications.js` |
| Information disclosure | Personal data reaches the AI service | Email, phone and last name are removed before an inquiry is sent; no photos, field notes or GPS points are sent; a person approves every output; free text can't be cleaned perfectly, so a name typed in a message could still get through | `services/ai/privacy.js`, [ai-features.md](ai-features.md) |
| **D**enial of service | Inquiry form flooding | Honeypot field (bots get a fake success); 5 submissions per hour per network; duplicate-submit protection (`SubmissionToken`) | `routes/public.js`, `services/inquiries.js` |
| Denial of service | Slow database takes the site down | `/health` never touches the database, so AWS does not replace healthy servers during a DB problem; more than one instance across Availability Zones behind the ALB | `app.js`, runbook |
| **E**levation of privilege | Viewer posts directly to an Editor/Admin route | Every POST route has `requirePermission(...)`; you cannot change your own role or remove yourself; at least one active Admin always remains | `routes/admin.js`, `services/staff.js` |
| Elevation of privilege | App compromise gives full database control | After `005_roles.sql`, the app user `srca_app` cannot create, alter or drop tables, create roles, or change the audit log | `database/005_roles.sql`, [database-roles.md](database-roles.md) |

## 5. Residual risks (honest list)

| Risk | Why it remains | Suggested fix |
|---|---|---|
| **No per-form CSRF tokens.** Staff forms are protected by an `Origin` check plus the SameSite=Lax cookie. | The Origin check blocks forms posted from any other website, including other `*.is404.net` sites (which browsers treat as "same-site"). A very old browser that sends no Origin header would fall back to SameSite only. | Add per-form tokens (for example the `csrf-sync` package) as defence in depth, and move SRCA to its own domain. |
| **App DB user is the RDS master user** until `database/005_roles.sql` is applied and Beanstalk's `DB_USER`/`DB_PASSWORD` are switched to `srca_app`. | The migration exists but must be run by hand on RDS. | Follow [database-roles.md](database-roles.md). |
| **RDS certificate not verified.** `ssl: { rejectUnauthorized: false }` in `services/db.js` and `services/session.js`. | Traffic is encrypted, but the app does not check it is really talking to RDS. Risk is low inside the VPC. | Bundle the AWS RDS CA certificate and set `rejectUnauthorized: true` with `ca`. |
| **Photos are stored on the instance disk** (`uploads/field/`). | Public visitors can only open a photo file that is uploaded, has consent recorded and has no withdrawn consent (checked on every request in `app.js`); signed-in staff can open all of them. But Beanstalk disks are temporary, so files are lost on each deploy or when an instance is replaced. | Move photos to a private S3 bucket and serve them through the same consent check or short-lived signed URLs (already noted as a to-do in `routes/field.js`). |
| **Unsent field entries sit on the phone** in IndexedDB (text, consent names including minors and guardians, and the photo) until they sync; the field session lasts 14 days. | Needed so the app works offline for days. | Use phone screen locks and device encryption; sync promptly; report lost phones so an Admin can "Remove access" or "Reset sign-in codes". |
| **No account lockout email or alerting.** | Rate limits slow guessing but nobody is alerted. | CloudWatch alarm on many 401/429 responses; review the audit log weekly. |
| **Phone/office conflict copy is held in server memory.** | The schema has no column for it; if the server restarts, the phone raises the conflict again on its next sync. | Acceptable; add a column if conflicts become common. |
| **Dependencies age.** | New vulnerabilities appear in npm packages. | Run `npm audit` monthly; enable GitHub Dependabot alerts. |
| **Single AWS account owned by the class.** | Access depends on the course account. | Move to an SRCA-owned account (see [running-costs.md](running-costs.md), ownership checklist). |
