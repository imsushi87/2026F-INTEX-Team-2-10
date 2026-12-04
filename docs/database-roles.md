# Database roles and grants

Every PostgreSQL role on the SRCA RDS database and exactly what it may do, plus how to switch the live app to the least-privilege role. This list is the one to copy into the IS 404 handoff PDF.

The roles are created by [`database/005_roles.sql`](../database/005_roles.sql). It is safe to run more than once. It was tested on PostgreSQL 16: loaded the create, populate and 001 to 003 scripts into a scratch database, ran the script twice, then signed in as `srca_app` and confirmed reads and inserts work, the app's pages and staff sign-in work, and deleting, updating or truncating `auditlog`, creating a table and dropping a table are all refused.

## Roles

- **RDS master user** (name is in Secrets Manager and the RDS console, under *Configuration*)
  - Created by AWS with the database. Member of `rds_superuser`.
  - Owns database `srca`, schema `public` and every table, so it can create, alter and drop anything and create roles.
  - Use it **only** for schema changes (`database/00x_*.sql`), running `005_roles.sql`, and restores. Never as the app's `DB_USER` once `srca_app` exists.
  - Keep its password in Secrets Manager. Nobody should use it day to day.
- **`srca_app`** (the web app; Beanstalk `DB_USER`)
  - `LOGIN`, `NOSUPERUSER`, `NOCREATEDB`, `NOCREATEROLE`. Password set from Secrets Manager when the script runs (never written in the file). `statement_timeout = 30s`.
  - `CONNECT`, `TEMPORARY` on database `srca`.
  - `USAGE` on schema `public` (no `CREATE`: it cannot make, alter or drop tables).
  - `SELECT, INSERT, UPDATE, DELETE` on every table in `public`, including the `session` table for staff sign-in.
  - `USAGE, SELECT, UPDATE` on every sequence (the `SERIAL` ID counters).
  - **`auditlog`: `SELECT, INSERT` only.** `UPDATE`, `DELETE` and `TRUNCATE` are revoked, so the audit log is append-only even if the app is misused. (The app only ever inserts into and reads `auditlog`.)
  - Default privileges: tables and sequences the master user creates later get the same grants automatically.
- **`srca_readonly`** (reporting and look-ups)
  - `NOLOGIN` group role. To give someone read access, create a personal login inside it, for example `CREATE ROLE report_name LOGIN PASSWORD '...' IN ROLE srca_readonly;` (store that password in Secrets Manager too).
  - `CONNECT` on database `srca`; `USAGE` on schema `public`.
  - `SELECT` on every table and sequence, except **no access to `session`** (it holds signed-in staff IDs).
  - Default privileges: `SELECT` on tables the master user creates later.
- **`PUBLIC`** (every role)
  - `CREATE` on schema `public` revoked (PostgreSQL 15+ already does this; older versions did not).
  - All privileges on database `srca` revoked, so only the roles above (and the master user) can connect.
- **AWS-managed roles** (`rdsadmin`, `rds_superuser`, `rds_replication`, `rds_password`, `rds_iam`, `rds_ad` and similar)
  - Created and managed by Amazon RDS. `rdsadmin` is AWS's own maintenance login; the others are group roles. Do not change or drop them.

## Switch the live app to `srca_app`

Do this in a quiet hour. It takes about 15 minutes. Staff stay signed in (sessions are in the database).

1. **Snapshot first.** RDS → the SRCA instance → **Actions → Take snapshot**, name `srca-before-roles-<date>`.
2. **Make the password.** Secrets Manager → **Store a new secret** → *Other type of secret* → key `password`, value: a long random password (Secrets Manager's *Generate password* or `openssl rand -base64 32`). Name it `srca/db/srca_app`. Copy the value for the next step.
3. **Run the script** from the CloudShell VPC environment (as in the runbook), as the master user:
   ```
   psql "host=<RDS endpoint> dbname=srca user=<master user> sslmode=require" \
        -v app_password='<password from step 2>' -v ON_ERROR_STOP=1 \
        -f database/005_roles.sql
   ```
   The last lines print a small table. `srca_app` should show `connect = t`, `create_in_public = f`, `audit_insert = t`, `audit_delete = f`.
4. **Test the login** from CloudShell: `psql "host=<RDS endpoint> dbname=srca user=srca_app sslmode=require" -c "SELECT count(*) FROM inquiry;"`
5. **Point Beanstalk at it.** If Beanstalk reads `DB_USER`/`DB_PASSWORD` from a Secrets Manager secret, update that secret's values to `srca_app` and the new password (or change the environment property to reference the new secret). If they are typed in as plain environment properties, change them in Beanstalk → `srca-env` → **Configuration** → **Updates, monitoring, and logging** → *Environment properties*. Click **Apply**; Beanstalk restarts the app.
6. **Check it works:** open `https://srca.2-10.is404.net/health/db` (should say `"database":"ok"`), sign in to `/admin`, open an inquiry and add a note, then look at **Audit log** for your sign-in row.
7. **If anything fails,** put the old `DB_USER`/`DB_PASSWORD` back (step 5) and check `web.stdout.log` for `permission denied for ...`. Re-run `005_roles.sql` (it re-applies grants), then try again.
8. Record the change in the runbook incident log.

## After future schema changes

Run new migration scripts as the master user, as before. Tables it creates get `srca_app` and `srca_readonly` grants automatically through the default privileges. If a table was created by any other role, re-run `005_roles.sql` (with the same `app_password`) to re-apply the grants.

Tests (`npm test`) delete their own rows from `auditlog`, so run them only on a laptop or CI database as `postgres`, never as `srca_app` against RDS.
