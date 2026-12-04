# SRCA operations runbook (REL-03)

What to check, in order, when the SRCA site is slow, broken or down, and how to put it
back. Written for SRCA staff and whoever takes over the system after the student team.
Every step uses the AWS console or the GitHub website; nothing needs a developer laptop.

> **Golden rules**
> 1. Never run `database/srca_create.sql` against the live database. It drops every table.
> 2. Never paste passwords, `SESSION_SECRET` or database credentials into GitHub, Trello,
>    email or chat. They live in AWS Secrets Manager and Beanstalk environment properties.
> 3. Write down what you changed and when (time, what, who) in the incident log at the
>    bottom of this page or in the team channel. It makes the next step much easier.

## 1. The system at a glance

| Piece | Where | Notes |
|---|---|---|
| Public site, admin portal, field app | https://srca.2-10.is404.net (`/`, `/admin`, `/field`) | One Node.js / Express app |
| Web servers | Elastic Beanstalk, application `srca`, environment `srca-env`, region **us-east-2 (Ohio)** | Behind an Application Load Balancer, instances across more than one Availability Zone |
| HTTPS | ACM certificate on the load balancer's 443 listener | Port 80 redirects to HTTPS (`.ebextensions/01-https-redirect.config`) |
| Database | Amazon RDS for PostgreSQL, database `srca` | Only the Beanstalk security group may reach port 5432 |
| Secrets | AWS Secrets Manager → Beanstalk environment properties | `DB_USER`, `DB_PASSWORD`, `SESSION_SECRET` |
| Staff sign-in sessions | `session` table in the same database | So a server restart does not sign staff out |
| Deploys | GitHub Actions, workflow **Test and deploy** (`.github/workflows/deploy.yml`) | Every merge to `main`: tests, then deploy (about 5 minutes). Packages go to S3 bucket `srca-2-10-deploy` |
| Deploy permission | IAM role `srca-github-deploy` (GitHub OIDC, no stored keys) | Only `main` of the team repo can assume it |

Environment properties the app reads (Beanstalk → `srca-env` → **Configuration** →
**Updates, monitoring, and logging** → *Environment properties*):
`NODE_ENV=production`, `DB_HOST` (RDS endpoint), `DB_PORT=5432`, `DB_NAME=srca`,
`DB_USER`, `DB_PASSWORD`, `DB_SSL=true`, `SESSION_SECRET`, `EMAIL_FROM` (automatic emails,
see [email-setup.md](email-setup.md)). The app refuses to start in production without
`SESSION_SECRET`; without `EMAIL_FROM` it runs with emails off.

## 2. Two-minute health check

Do these in order. Stop at the first one that fails and go to the matching section.

| # | Check | Healthy answer | If not |
|---|---|---|---|
| 1 | Open https://srca.2-10.is404.net/health | `{"status":"ok","uptime":…}` | The app or load balancer is down → §3 |
| 2 | Open https://srca.2-10.is404.net/health/db | `{"database":"ok","ms":…}` (ms usually under 50) | App is up but cannot reach the database → §5 |
| 3 | Open the home page and `/admin/login` | Pages load in a few seconds | Pages slow or erroring → §4 (logs) |
| 4 | Beanstalk console → `srca-env` | Health **Green / Ok** | §3 |
| 5 | GitHub → repo → **Actions** | Latest *Test and deploy* run on `main` is green | §6 |

`/health` never touches the database on purpose: the load balancer uses it, and if the
database has a problem, replacing healthy web servers would not help. `/health/db` is the
one for people. It only says `ok` or `unreachable`; the reason is written to the logs.

## 3. Elastic Beanstalk health

Console: **Elastic Beanstalk → Environments → `srca-env`** (region us-east-2, top right).

- **Health** colour: Green = fine, Yellow = some requests failing or slow, Red = most
  requests failing or no healthy instances, Grey = updating. Click **Causes** for the
  plain-English reason (for example "100% of requests are erroring with HTTP 5xx").
- **Events** tab: the last deploys, restarts and errors, newest first. A failed deploy
  shows here with the reason, and Beanstalk rolls back to the previous version.
- **Monitoring** tab: requests, 5xx errors, latency and CPU. A spike in 5xx right after a
  deploy points at the new code (§6).
- **Running version**: the label (`v-<commit>-run<number>`) matches a commit on `main`.

Quick fixes, safest first:

1. **Restart app server(s)** (Actions menu). Restarts Node without replacing servers.
   Fixes a stuck process. Takes about a minute.
2. **Rebuild environment** only if a restart does not help and Events show instance
   problems. It replaces the servers. Field photos on the server are lost (see §7).

## 4. Logs

**Beanstalk → `srca-env` → Logs → Request logs → Last 100 lines** (or *Full logs* for a
zip). The useful files:

| File | What is in it |
|---|---|
| `/var/log/web.stdout.log` | The app's own output: `console.error` messages, stack traces, "Health check: database unreachable: …", "Session store error: …" |
| `/var/log/nginx/access.log` | Every request with status code. Look for runs of 500/502/504 |
| `/var/log/nginx/error.log` | nginx could not reach the app (`connect() failed … upstream`) = Node is not running |
| `/var/log/eb-engine.log` | Deploy steps, `npm install` output. Read it when a deploy fails |

What to search for: `Error`, `ECONNREFUSED`, `ETIMEDOUT`, `password authentication failed`,
`SESSION_SECRET must be set`, `relation "…" does not exist`.

## 5. Database connection

Symptoms: `/health` is ok but `/health/db` says `unreachable`; staff cannot sign in;
the inquiry form shows an error; logs show `ECONNREFUSED`, `ETIMEDOUT` or
`password authentication failed`.

Check in this order:

1. **Is RDS running?** RDS → Databases → the SRCA instance. Status must be *Available*.
   *Stopped*: click **Actions → Start** (takes a few minutes). *Storage full*: see the
   *Monitoring* tab's free storage; increase allocated storage (Modify).
2. **Is the endpoint right?** Compare the RDS **Endpoint** with Beanstalk's `DB_HOST`
   property. They change if the database was restored to a new instance (§8).
3. **Is the password right?** `password authentication failed` means `DB_USER`/
   `DB_PASSWORD` in Beanstalk do not match Secrets Manager. If someone rotated the secret,
   copy the new value into the Beanstalk properties (saving restarts the app).
4. **Is the network open?** RDS → instance → *Connectivity & security* → its security
   group must allow **inbound TCP 5432 from the Beanstalk instances' security group**.
   `ETIMEDOUT` usually means this rule was removed.
5. **Is SSL on?** `DB_SSL` must be `true` on AWS. Without it RDS rejects the connection
   (`no pg_hba.conf entry … no encryption`).
6. **Too many connections?** RDS Monitoring → *DatabaseConnections*. Each server's pool
   holds up to 10. A restart of the app servers (§3) clears stuck connections.

After fixing, open `/health/db` again until it says `ok`.

## 6. Bad deploy and rollback

Every merge to `main` deploys automatically. If the site broke right after a merge:

1. **GitHub → Actions → Test and deploy**: open the failed run. *test* failed = nothing
   was deployed; the live site is unchanged. *deploy* failed at "Check the live site" =
   the new version did not come up; Beanstalk usually rolled back already (see Events).
2. **Roll back in one click:** Beanstalk → **Application versions** (left menu under
   `srca`) → tick the previous working version (labels end in `-run<number>`, the commit
   is in the description) → **Actions → Deploy** → `srca-env`. Takes about 5 minutes.
3. **Fix forward:** revert the bad pull request on GitHub (*Revert* button on the merged
   PR), merge the revert, and the workflow redeploys `main`.
4. To redeploy `main` without a code change: Actions → *Test and deploy* → **Run workflow**.

Deploys never change the database. A pull request that needs a schema change must come
with a small change script that someone runs by hand against RDS (after a snapshot, §8).

## 7. Common failures

| Symptom | Likely cause | Fix |
|---|---|---|
| Whole site 502 Bad Gateway | Node crashed or failed to start | Logs §4 (`web.stdout.log`). Often a missing environment property (`SESSION_SECRET must be set in production`). Add it, or roll back §6 |
| 503 / Health Red right after a merge | New version failing | Roll back §6 |
| Browser warns "not secure" / certificate error | ACM certificate expired or DNS points elsewhere | ACM → check the certificate is *Issued* and attached to the load balancer's 443 listener; Route 53/DNS record for `srca.2-10.is404.net` points at the load balancer |
| `http://` does not redirect to `https://` | Listener changed by hand | Redeploy (§6 step 4); `.ebextensions/01-https-redirect.config` puts the redirect back |
| Staff all signed out at once | `SESSION_SECRET` changed, or the `session` table was dropped | Expected after rotating the secret. Staff sign in again |
| A staff member lost their phone / authenticator | MFA secret on the lost phone | An Admin: **Staff → Manage → Reset sign-in codes**. They set up a new code at next sign-in |
| Nobody can sign in as Admin | Only Admin removed, or all Admin phones lost | The app always keeps one active Admin. If all Admin phones are lost, a developer resets MFA for one Admin with `UPDATE staffuser SET mfaenabled = FALSE, mfasecret = NULL WHERE email = '<admin email>';` (connect with the Secrets Manager credentials, from inside the VPC) |
| "Too many attempts" on sign-in | Rate limit: 10 password tries or 15 code tries per 15 minutes per network | Wait 15 minutes |
| Inquiry form says to try later | Rate limit: 5 submissions per hour per network (spam protection), or database down | Check `/health/db`; otherwise wait |
| **Field photos disappear after a deploy** | Photos are saved on the web server's disk (`uploads/field/`). Each deploy or server replacement gives a fresh disk | Known limitation. Entries and their text stay in the database; the photo record shows but the file is gone. Ask field staff to keep the originals on the phone until this moves to S3. **Planned fix:** store photos in an S3 bucket (see §10) |
| Field app shows entries stuck "waiting to send" | No signal, signed out, or server down | On the phone: open the app with signal and tap *Sync now*. If it says signed out, sign in again (needs signal). Check `/health` |
| Field app shows an old version | Phone cached the previous app | Close and reopen the app with signal; developers bump `APP_VERSION` in `routes/field.js` when field files change |
| Impact Map is blank | Leaflet (unpkg.com) or OpenStreetMap tiles blocked or down | The page still lists every project below the map. Nothing to fix on our side |

## 8. Backups and restore

RDS keeps automated daily backups and lets you restore to any second within the
retention period (RDS → instance → *Maintenance & backups*; keep retention at 7 days or more).

**Before any risky change** (schema script, bulk edit): RDS → instance → **Actions → Take
snapshot**, named like `srca-before-<what>-<date>`.

**To restore** (deleted or corrupted data):

1. RDS → instance → **Actions → Restore to point in time** (or Snapshots → *Restore*).
   Pick a time just before the problem. This creates a **new** instance; the old one is
   left alone so nothing is lost twice. Use the same VPC, subnet group and security group
   as the current instance, and *Multi-AZ* if the current one has it.
2. When the new instance is *Available*, copy its **endpoint** into Beanstalk's `DB_HOST`
   and save (the app restarts).
3. Check `/health/db`, sign in to `/admin`, and confirm the missing data is back.
4. Keep the old instance for a few days, then take a final snapshot and delete it to stop
   paying for two databases.

To rebuild from nothing (new AWS account, empty database): run `database/srca_create.sql`
then `database/srca_populate.sql` once, then set staff passwords. This loads sample data
only; real data comes from a snapshot.

## 9. Escalation

| Level | Who | When |
|---|---|---|
| 1 | SRCA staff member on duty | Run §2. Restart app servers (§3) if Health is Red |
| 2 | SRCA technical owner (AWS account holder) | Anything in §5–§8: rollback, secrets, restore, security groups |
| 3 | Developer / contractor who maintains the code | Code bugs, schema changes, moving photos to S3 |
| AWS | AWS Support (console → Support Center) | AWS itself is down in us-east-2 (check https://health.aws.amazon.com) |

Fill in names and contact details at handoff:

- SRCA technical owner: _name, phone, email_
- AWS account ID: `896305835279` (region us-east-2)
- Developer contact: _name, email_
- GitHub repository: `imsushi87/2026f-intex-team-2-10` (transfer to an SRCA-owned account at handoff)

Tell staff and field teams when the site is down for more than 30 minutes: field entries
are safe on the phones and will sync later, so field work can continue.

## 10. Known limitations and next steps

- **Field photos live on the server disk** and are lost on each deploy. Fix: save them to
  an S3 bucket (private, served through the app or signed URLs) and give the Beanstalk
  instance role `s3:PutObject`/`s3:GetObject` on that bucket only.
- **No alerting yet.** Add a CloudWatch alarm on the environment's health (or 5xx count)
  and on RDS free storage, sending email through an SNS topic to the technical owner.
- **Automatic emails** (auto-reply, assignment, 5-business-day reminder) use Amazon SES. Setup,
  DNS records and troubleshooting: [email-setup.md](email-setup.md). Bounces and complaints
  rely on SES's account-level suppression list; add an SNS topic for them if volume grows.

## Incident log

| Date / time (MT) | What happened | What was done | Who |
|---|---|---|---|
| | | | |
