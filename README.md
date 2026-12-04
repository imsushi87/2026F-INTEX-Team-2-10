# Solomon Rise & Care Association web app

Fall 2026 INTEX · Team 2-10

SR&C uses this app to show its work, respond to inquiries, and collect field reports where internet access is unreliable. Staff can handle inquiries, approve field reports, and publish site updates in a browser.

| What you want to do | Where to start |
| --- | --- |
| Browse the site or send an inquiry | [Public website](https://srca.2-10.is404.net/) |
| Review inquiries, publish content, or manage staff | [Staff portal](https://srca.2-10.is404.net/admin/login) |
| Record a field visit, count, or story on a phone | [Field app](https://srca.2-10.is404.net/field) |
| Try the app with sample data on your computer | [Run it locally](#run-it-locally) |
| Propose a code or documentation change | [Contribute changes](#contribute-changes) |
| Check or maintain the hosted app | [Operate the hosted app](#operate-the-hosted-app) |

## Use the website

- **About & Accountability** explains who SR&C serves and links to available documents. **Our Work** describes education, basic needs, and job creation. The homepage and Our Work show dated results from approved field reports. Our Work also includes the November 2026 program snapshot.
- **Impact Map** lets you filter by program and open a project or business report. Use the location list below the map if the interactive map cannot load. Locations use approved GPS reports where available and general locations otherwise. The demo labels sample data.
- **Get Involved** lets donors, funders, university teams, businesses, and volunteers send an inquiry. Under **University**, choose **Browse university projects** to see open opportunities, then choose **Apply** to send a team application. The thank-you page confirms submission. This form collects inquiries and never asks for payment details.

## Use the staff portal

The [staff guide](docs/admin-guide.md) has more detail on daily tasks and the handoff sign-off.

Open the [staff sign-in page](https://srca.2-10.is404.net/admin/login). Use the account your administrator provided, or choose **Request access** and wait for approval. At first sign-in, scan the QR code with an authenticator app and enter its six-digit code. Use a fresh code from the same app on later sign-ins. If you lose access to your authenticator, ask an Admin to reset your codes under **Staff → Manage**.

| Access | What it allows |
| --- | --- |
| Admin | Manage staff, export inquiries as CSV, delete records, and read the audit log, in addition to editing and reviewing. |
| Editor | Update inquiries, review field entries, edit or publish content, and manage records under **Data**. |
| Viewer | Read staff pages, except **Data**. |
| Field app | A separate permission an Admin can give to staff in any role. |

Admins can open **Staff** to approve an access request and choose a role, or use **Add a staff member** to create an account directly. Use **Manage** on a staff record to change permissions, reset passwords or sign-in codes, and remove or restore access.

Use these paths for day-to-day work or to rehearse the handoff on a test copy:

1. **Follow up on an inquiry.** Submit one test inquiry from **Get Involved**. In the staff portal, open **Inquiries**, search by email, and select the inquiry. Change its status to **Contacted** and choose **Save changes**. Check the history to confirm the change. Editors and Admins can choose **Archive inquiry** to remove it from the active list. To restore it, open it from the **Archived** tab and select **Restore inquiry**.
2. **Approve a field report.** Open **Field entries → Pending**, select the entry, and check its numbers, notes, and any photo consent before choosing **Approve**. If something needs correcting, add a reason and choose **Reject**. Approved entries feed public reporting. Photos and stories require active consent, including a guardian's consent for children.
3. **Publish an update.** Open **Content → Pages**, select a page and section, enter the text, and choose **Save draft**. In **Version history**, find the draft and choose **Publish version** when ready. Verify the change on the public page. To restore older wording, choose **Copy into a new draft** from the earlier version. Use **Projects**, **Businesses**, or **Stories** to update those records.
4. **Export the inquiry records (CRM).** As an Admin, open **Inquiries → Export CSV** and save the download in an approved staff location. Use **Audit log** to verify the export. The client handoff is ready for sign-off when an authorized staff member can publish an update, approve a field entry, and export the CRM without developer help.
5. **Manage other records.** Open **Data** and choose a table, such as **Applications**, to search, add, or edit its records. Some history and consent records are view only.

On an inquiry, **AI triage** can suggest how to classify and route it when the database supports that feature. **Reply** prepares an editable draft. Staff review and confirm before sending a drafted reply through email. Under **Donor updates**, choose a date range and review a draft assembled from approved field figures and consented stories. Follow the source link for each figure before approving and distributing it. The **AI** page shows service status and accuracy information. The app uses rules and templates when the AI service is off or unavailable. See the [AI feature guide](docs/ai-features.md) for setup, permissions, data handling, and the 36-inquiry evaluation.

Use **Sign out** in the portal header when finished, especially on a shared device.

## Use the field app

1. **Set up while connected.** Complete authenticator setup in the staff portal first. On your phone, open the [field app](https://srca.2-10.is404.net/field). If you already signed into the portal on that phone, use its **Field app** link to reuse your session. Otherwise use your email, password, and authenticator code in the field app. If the link is missing, ask an Admin to check your field app permission.
2. **Prepare the phone for offline use.** Stay connected while the app prepares offline access. If it says offline reopening is unavailable, tap **Retry offline setup** while connected. In Chrome on Android, open the browser menu and choose **Install app** or **Add to Home screen** if offered. Confirm it reopens offline on that device before leaving coverage.
3. **Record your work.** Choose **Visit**, **People served**, **Business metrics**, or **Story**. Pick the project or business and date, enter the numbers or notes requested, and check the summary. A photo is optional. If you add one, record consent for everyone pictured. Tap **Save** and check for **Saved on this phone**.
4. **Send when signal returns.** Keep the app open until the entry shows **Sent** or tap **Send now**. Photos can finish uploading after the text. **Will retry** means the phone still has the entry. **Needs fixing** explains what to correct before sending. If the app asks you to sign in again, use the same account on the same phone so it can send its queued entries.
5. **Sign out while connected.** Tap **Sign out** in the field header. Confirm any unsent entries first. They stay on that phone and can send the next time the same person signs in there. Avoid clearing site data or using private browsing for field work because the phone stores unsent entries in that browser.

The app stores its offline screens in a service worker cache and saves entries locally in IndexedDB. Entry IDs prevent duplicates when field sync retries. If an offline edit conflicts with a reviewed entry, staff choose which version to keep. The phone retains its edit if the server restarts before staff resolve the conflict. Background sync depends on browser support. The foreground **Send now** flow is available on reconnect. Direct field sign-ins can last up to 14 days, subject to session expiry and account access. Opening the field app from the portal uses the existing portal session.

## Run it locally

The hosted links above require only a browser. Use these steps when you want a separate copy for a demo, testing, or development.

### 1. Get the files and install the tools

Install [Node.js 22](https://nodejs.org/) and [PostgreSQL 16](https://www.postgresql.org/download/) with [pgAdmin](https://www.pgadmin.org/). These are the versions used in CI. Remember the PostgreSQL password you choose during installation.

Download the repository from GitHub with **Code → Download ZIP** and unzip it, or clone it if you use Git. In VS Code, open the folder that contains `package.json`. Select **Terminal → New Terminal**. After installing Node.js, `node --version` and `npm --version` should both print a version in that terminal.

### 2. Create a database and load the sample data

> Use a new database on your computer. The create script drops the app tables, the populate script clears and reloads them, and the staff seed command resets passwords and authenticator setup for every staff row in the configured database. Use these commands only with a disposable local copy.

1. In pgAdmin, connect to your **local** PostgreSQL server. Right-click **Databases → Create → Database**, enter `srca`, and save. If that name is already in use, create `srca_demo` and use that name for the rest of this setup.
2. Right-click the new database and open **Query Tool**. Open [database/srca_create.sql](database/srca_create.sql) from the project folder and click **Execute script** (the play button). Wait for it to finish.
3. In a query tab connected to the same database, open and execute [database/srca_populate.sql](database/srca_populate.sql). The two scripts contain the current schema and sample data, including the changes listed in the [migration table](#database-upgrades). A clean load creates 59 app tables before the session store creates its own table.

### 3. Set up the local configuration

Copy [.env.example](.env.example) to `.env` in the same folder. Run one of these in the VS Code terminal, from the folder that contains `package.json`.

**Windows PowerShell**

```powershell
Copy-Item .env.example .env
```

**macOS or Linux**

```bash
cp .env.example .env
```

Open `.env` and fill in the following values. Keep `DB_HOST=localhost`, `DB_PORT=5432`, and `DB_SSL=false` for the default local setup. Set `DB_NAME` to the database you created above.

| Setting | What to enter |
| --- | --- |
| `DB_USER` and `DB_PASSWORD` | Your local PostgreSQL username (usually `postgres`) and its password. |
| `DEMO_STAFF_PASSWORD` | A new password of at least 12 characters for the sample accounts on this computer. |
| `SESSION_SECRET` | A private random string to sign login cookies. Generate one with the command below. |

```bash
node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"
```

Copy the output into `SESSION_SECRET`. Keep `.env`, passwords, and authenticator codes private. Leave the optional email and AI settings unset for local practice.

### 4. Install dependencies and start the app

```bash
npm ci
npm run db:check
npm run seed:staff
npm run dev
```

Run each line after the previous one finishes. A fresh database prints `Core tables found: 4 of 4. Inquiries: 5.` The seed command prepares the five local demo accounts. Leave the dev terminal open and go to the [public site](http://localhost:3000/), [staff sign-in](http://localhost:3000/admin/login), or [field app](http://localhost:3000/field). Press **Ctrl+C** in the terminal to stop the app. On later visits, run `npm run dev` to start it again. Use `npm start` to run without automatic restarts.

| Local demo role | Sample account |
| --- | --- |
| Admin | `gtuhaika@srca.org` |
| Editor | `ecarter@srca.org`, `dfiu@srca.org` |
| Viewer | `rkwaiga@srca.org`, `psade@srca.org` |

Use your local `DEMO_STAFF_PASSWORD` and set up an authenticator code at first sign-in. Grace, Ruth, and Peter have field permissions in the sample data. For live access, use an account issued by your administrator.

### 5. Run tests and troubleshoot

In a separate terminal in the project folder, run the suite against the seeded disposable database. Tests cover MFA, roles, logout, field sync, publishing, consent, email behavior, AI fallbacks, and health checks. They use test transports or mocks for AWS services.

```bash
npm test
```

| If you see this | Try this |
| --- | --- |
| `npm` is unknown | Install Node.js, close and reopen the terminal, and run `npm --version`. |
| `Cannot find module` or a dependency is missing after pulling | Confirm you are in the folder with `package.json`, then run `npm ci` and restart the app. |
| `ECONNREFUSED` connecting to PostgreSQL | Check that the local PostgreSQL server is running and that `DB_HOST` and `DB_PORT` match your pgAdmin connection. Then run `npm run db:check`. |
| `password authentication failed` or `relation "inquiry" does not exist` | For a password error, check the PostgreSQL username and password in `.env`. For a missing table, compare `DB_NAME` with the database selected in pgAdmin and confirm both SQL scripts completed on that disposable database. |
| The demo login asks for a code | Sign in first at `/admin/login` and scan the account's QR code. If the account is live, ask an Admin for help rather than rerunning the seed script. |
| Port 3000 is in use | Stop the other dev server or set `PORT=3001` in `.env`, restart, and open `http://localhost:3001/`. |

To test offline on a laptop, open the field app while online, sign in, then use Chrome DevTools **Network → Offline**. Save an entry, reconnect, and check that it appears once under **Field entries**. Rehearse on the phone the team will use before the presentation.

## How the app fits together

```text
Public browser / staff portal / field phone
        |
        | HTTPS (field phone queues reports in IndexedDB when offline)
        v
AWS load balancer --> Elastic Beanstalk (Node.js, Express, EJS)
                              |
                              +--> RDS PostgreSQL (app records and staff sessions)
                              +--> Amazon SES (email, when enabled)
                              +--> Amazon Bedrock (AI assistance, when enabled)

GitHub Actions: test against disposable PostgreSQL --> package in S3 --> deploy to Beanstalk
```

- **Public pages and forms** use [routes/public.js](routes/public.js), [views](views/), and [public](public/). Leaflet and OpenStreetMap provide the interactive map. DejaVu Sans and Lora are self-hosted, with shared light and dark themes. [Brand assets and exports](docs/brand/README.md) are available for handoff.
- **Inquiries and content** use [services/inquiries.js](services/inquiries.js), [services/content.js](services/content.js), and [routes/admin.js](routes/admin.js). When a visitor submits **Get Involved**, `POST /get-involved` validates the form. A PostgreSQL transaction saves the contact, inquiry, selected interests, and initial status history together. The staff list reads the saved inquiry, and a status change adds a history record. [Editable page sections](data/page-sections.js) define which text staff can draft and publish. Public service totals use approved project reports. Employment uses the latest approved headcount per active business.
- **Staff access** uses [routes/auth.js](routes/auth.js), [middleware/auth.js](middleware/auth.js), and [services/session.js](services/session.js). Passwords are hashed, staff use authenticator codes, and PostgreSQL-backed sessions work across server restarts. Permissions are checked on the server. The audit log records staff actions including inquiry changes, approvals, and exports.
- **Field collection** uses [routes/field.js](routes/field.js), [public/field/outbox.js](public/field/outbox.js), and [services/field-entries.js](services/field-entries.js). Once connected, the outbox sends the record to `POST /api/field/entries` with its device-generated ID. If the photo fails to upload, the phone retries the separate photo request using that same ID. For troubleshooting, an inquiry in **Inquiries** confirms the public form path, while an entry in **Field entries** confirms the field record arrived even if its photo is pending. The browser caches the field screens through [the service worker](views/field/sw.js).
- **Integrations** use [services/notifications.js](services/notifications.js) and [services/ai](services/ai/). The inquiry is saved before background processing. Optional follow-up includes acknowledgments, owner notifications, and reminders once an inquiry has gone more than five business days without a first response. AI prompts omit photos, field notes, and GPS. The application removes known identifying details from text before sending relevant content to Bedrock. See the [email setup](docs/email-setup.md) and [AI feature guide](docs/ai-features.md).

## Contribute changes

1. Ask the repository owner for GitHub access. Start a new branch from the latest `main` for your change.
2. Set up a disposable local database and run `npm test`. If your change affects a screen or workflow, try it in the browser and record what you checked.
3. Open a pull request targeting `main`. Explain the change, list the checks you ran, and call out any database migration or AWS setting that the maintainer needs to apply separately. Ask a teammate to review it. After a merge, check GitHub Actions because changes to `main` can deploy to the live site.

The repository has no project license file. Ask the applicable rights holder about permission before reusing or redistributing the code or SR&C assets.

## Operate the hosted app

Only the designated AWS owner or maintainer needs this section. The maintainer needs access to the GitHub repository and the AWS account. Domain or email changes also need access to the DNS records. The live app is deployed to Elastic Beanstalk `srca-env` in `us-east-2`. The AWS load balancer handles HTTPS, and only the application security group should reach the RDS database. Keep database credentials and the session secret in AWS Secrets Manager. Use the [operations runbook](docs/runbook.md) for environment settings, logs, rollback, backup, restore, and escalation.

1. Open [app health](https://srca.2-10.is404.net/health) and [database health](https://srca.2-10.is404.net/health/db). The first checks that the app answers. The second checks that the app can talk to PostgreSQL.
2. Open [GitHub Actions](https://github.com/imsushi87/2026F-INTEX-Team-2-10/actions/workflows/deploy.yml). PRs targeting `main` test with a fresh schema, sample data, and seeded staff. Pushes to `main` test again, then deploy automatically if the tests pass. GitHub authenticates to AWS via OIDC. The S3 bucket in the deploy workflow stores application builds.
3. For email, the AWS owner verifies the sender domain and sets `EMAIL_FROM` using the [SES setup guide](docs/email-setup.md). For Bedrock, verify model access and permissions before setting `AI_MODEL`, following the [AI guide](docs/ai-features.md). Code deployment and AWS service activation are separate steps.

After a release, open the Actions run for the commit and check that both the **test** and **deploy** jobs passed. If app health is OK but database health fails, start with the RDS connection checklist in the runbook. If the issue began with the new application version, the maintainer can redeploy the previous working Beanstalk version. That rolls back the application code while keeping the database and its records in place. See the [rollback steps](docs/runbook.md#6-bad-deploy-and-rollback).

### Database upgrades

Deploying code leaves the RDS schema in place. An AWS maintainer should use the [runbook](docs/runbook.md) and apply the relevant additive script to an existing database. Keep the create, populate, and demo seed commands on disposable databases.

Before applying a migration to RDS, take a snapshot and confirm the database name and endpoint. Afterward, check `/health/db` and try the feature that the migration enables. A healthy connection only verifies that the app can reach PostgreSQL.

| Script | What it enables on an existing database |
| --- | --- |
| [001 · Inquiry archive](database/001_inquiry_archive.sql) | Archive and restore inquiries without deleting them. |
| [002 · Submission token](database/002_inquiry_submission_token.sql) | Duplicate-safe retries after a lost inquiry response. The form can submit without this optional column. |
| [003 · Overdue reminder](database/003_email_overdue_reminder.sql) | Log and send overdue reminders when SES is configured. |
| [004 · AI triage](database/004_ai_features.sql) | Show triage and store staff overrides. Replies and donor updates use the existing draft tables and columns. |

For a restricted database login, see the [database roles guide](docs/database-roles.md) and [role setup script](database/005_roles.sql). An AWS maintainer can use these to configure separate application and read-only accounts.

### Checks before a client handoff

- Rehearse the three [staff sign-off tasks](#use-the-staff-portal). The [REL-04 demo and regression results](docs/rel-04-demo-regression.md) cover the inquiry workflow, logout, and HTTPS. The [PM-24 error review](docs/pm-24-error-handling.md) documents tested failures and follow-up fixes. Both reports name the release tested. The newer `992c02e` release [passed the 48-test suite and deployed](https://github.com/imsushi87/2026F-INTEX-Team-2-10/actions/runs/47270446702).
- Recheck keyboard navigation, visible focus, form feedback, and layout on the presentation devices. Report the pages and tools checked alongside any accessibility scores.
- Confirm the live account and authenticator, sample versus approved real content, contact details, and permissions. Run a backup restore rehearsal from the [runbook](docs/runbook.md) and have the AWS account owner confirm billing, domain access, and optional email and AI activation. See the [threat model](docs/threat-model.md), [running costs](docs/running-costs.md), [build-vs-buy comparison](docs/build-vs-buy.md), and [brand guide](docs/brand/brand-guide.md).
- **Field checks.** After a deployment, use sample data to confirm a phone gets the new app shell and a withdrawn photo link is unavailable to the public. Uploaded field photos live on the web server under `uploads/field/`, so replacing or redeploying an instance can make its photos unavailable.
- **Inquiry retries.** A lost inquiry response may require checking by email before resending when migration 002 is absent.

## Team and AI disclosure

The INTEX Team 2-10 contribution areas below reflect the [pull requests](https://github.com/imsushi87/2026F-INTEX-Team-2-10/pulls?q=is%3Apr) and [commit history](https://github.com/imsushi87/2026F-INTEX-Team-2-10/commits/main/). Features were built and reviewed across the team.

- **Isaac Sushoreba** (`imsushi87`) · field sign-in, sign-out and sync feedback, inquiry archive, impact reporting and verification.
- **Evan Anderson** (`evananderson925`) · public site, field app foundation, database alignment, operations runbook and handoff.
- **Mallory Rich** (`mrich369`) · branding and shared components, staff MFA and roles, database-backed field and content workflows.
- **Jason Kooyman** (`Jkooymann`) · AWS deployment automation, inquiry auditing, email notifications and app AI features.

The team used Codex and Claude to help draft and revise code, tests, and documentation, and to investigate failures. The team chose the requirements and demo workflows, reviewed and integrated the changes, tested the app, and handled deployment and handoff decisions. This development assistance is separate from the [optional Bedrock features](docs/ai-features.md) in the running app.

## Optional help from your own AI assistant

You can use the instructions above directly. If you want a guided walkthrough, give your assistant the README and one of these prompts. Share redacted errors only. Keep passwords, MFA codes, `.env`, and real inquiry or field data private.

> Help me follow the README's local setup one step at a time. Ask which operating system I'm using, tell me where to run each command, and explain what success looks like before we move on. Use a fresh local database.

> I'm stuck at a step in this README. Explain what this redacted error means and guide me through the smallest check first. Keep the troubleshooting on my local copy.
