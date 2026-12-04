-- =====================================================================
-- 005_roles.sql: least-privilege database roles for the SRCA app.
--
-- WHY: until this runs, the web app signs in to RDS as the RDS master
-- user, which can drop tables, read every database and create roles.
-- If the app were ever tricked into running SQL, the damage would be
-- unlimited. After this runs and Beanstalk uses srca_app, the app can
-- only read and change rows; it cannot drop or alter tables, create
-- roles, or edit/delete the audit log.
--
-- Roles created here:
--   srca_app       the web app (Beanstalk DB_USER). Read/write rows,
--                  audit log is append-only (SELECT + INSERT only).
--   srca_readonly  reporting / pgAdmin look-ups. SELECT only.
--
-- HOW TO RUN (as the RDS master user, from CloudShell as in the runbook):
--   psql "host=<RDS endpoint> dbname=srca user=<master user> sslmode=require" \
--        -v app_password='<value from Secrets Manager>' \
--        -v ON_ERROR_STOP=1 -f database/005_roles.sql
--
--   * app_password: generate a long random password, store it in Secrets
--     Manager FIRST, then pass it here. Never write the real password in
--     this file or commit it to GitHub. If you leave -v app_password off,
--     psql stops with an error before anything changes.
--   * Safe to run again: roles are only created if missing; grants are
--     re-applied; the password is reset to the value you pass.
--   * Run it AFTER srca_create.sql and 001 to 003 (and again after any
--     future migration that adds tables, if the master user created them).
--   * Then follow docs/database-roles.md to switch Beanstalk to srca_app.
-- =====================================================================

\set ON_ERROR_STOP on

-- Stop early (before any change) if the password variable was not given.
\if :{?app_password}
\else
  \echo 'ERROR: pass the srca_app password: psql ... -v app_password=...'
  DO $$ BEGIN RAISE EXCEPTION 'app_password not set; nothing was changed'; END $$;
\endif

BEGIN;

-- ---------------------------------------------------------------------
-- 1. Create the roles if they do not exist yet (idempotent)
-- ---------------------------------------------------------------------
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'srca_app') THEN
    CREATE ROLE srca_app LOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'srca_readonly') THEN
    -- NOLOGIN: grant it to a named reporting login, e.g.
    --   CREATE ROLE report_jane LOGIN PASSWORD '...' IN ROLE srca_readonly;
    CREATE ROLE srca_readonly NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE;
  END IF;
END
$$;

-- Set (or reset) the app password from the psql variable. :'app_password'
-- quotes the value safely, so it is never part of this file.
ALTER ROLE srca_app WITH LOGIN PASSWORD :'app_password';

-- Stop runaway queries from holding connections forever (app queries are small).
ALTER ROLE srca_app SET statement_timeout = '30s';

-- ---------------------------------------------------------------------
-- 2. Session table for staff sign-in (connect-pg-simple)
--    Created here, by the master user, so srca_app never needs CREATE on
--    the schema. DDL copied from node_modules/connect-pg-simple/table.sql
--    with IF NOT EXISTS guards (the app's createTableIfMissing finds it
--    and does nothing). WITH (OIDS=FALSE) is dropped: it is the default.
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS "session" (
  "sid" varchar NOT NULL COLLATE "default",
  "sess" json NOT NULL,
  "expire" timestamp(6) NOT NULL
);
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'session_pkey'
                 AND conrelid = 'public.session'::regclass) THEN
    ALTER TABLE "session" ADD CONSTRAINT "session_pkey" PRIMARY KEY ("sid") NOT DEFERRABLE INITIALLY IMMEDIATE;
  END IF;
END
$$;
CREATE INDEX IF NOT EXISTS "IDX_session_expire" ON "session" ("expire");

-- ---------------------------------------------------------------------
-- 3. Lock down the defaults
--    Nobody but the owner may create objects in public (PostgreSQL 15+
--    already does this; older RDS versions let every role create tables).
-- ---------------------------------------------------------------------
REVOKE CREATE ON SCHEMA public FROM PUBLIC;
-- Only roles granted CONNECT below (plus the owner/master) may connect.
-- current_database() is used so the script works on any database name
-- (srca on RDS, a scratch copy when testing).
DO $$ BEGIN EXECUTE format('REVOKE ALL ON DATABASE %I FROM PUBLIC', current_database()); END $$;

-- ---------------------------------------------------------------------
-- 4. srca_app: read/write rows, no DDL
-- ---------------------------------------------------------------------
DO $$ BEGIN EXECUTE format('GRANT CONNECT, TEMPORARY ON DATABASE %I TO srca_app', current_database()); END $$;
GRANT USAGE ON SCHEMA public TO srca_app;

-- Every table (incl. "session"): read, add, change, delete rows.
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO srca_app;
-- SERIAL ids: nextval (USAGE), currval/read (SELECT), setval (UPDATE).
GRANT USAGE, SELECT, UPDATE ON ALL SEQUENCES IN SCHEMA public TO srca_app;

-- AUDITLOG is append-only for the app. The code only ever INSERTs
-- (services/auth.js audit()) and SELECTs (the Admin audit page); nothing
-- in services/ or routes/ updates or deletes it. So even a bug or an
-- attacker using the app's connection cannot rewrite history.
-- (Tests in test/*.js delete their own audit rows; run tests as the
-- master/postgres user on a test database, never as srca_app on RDS.)
REVOKE UPDATE, DELETE, TRUNCATE ON auditlog FROM srca_app;
GRANT SELECT, INSERT ON auditlog TO srca_app;

-- Tables and sequences the master user creates LATER (future migrations)
-- get the same grants automatically. Note: this applies only to objects
-- created by the role running this script (the master user).
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO srca_app;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO srca_app;

-- ---------------------------------------------------------------------
-- 5. srca_readonly: SELECT only (reports, pgAdmin look-ups)
-- ---------------------------------------------------------------------
DO $$ BEGIN EXECUTE format('GRANT CONNECT ON DATABASE %I TO srca_readonly', current_database()); END $$;
GRANT USAGE ON SCHEMA public TO srca_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO srca_readonly;
GRANT SELECT ON ALL SEQUENCES IN SCHEMA public TO srca_readonly;
-- Readers have no business with sign-in sessions (they hold staff IDs).
REVOKE ALL ON "session" FROM srca_readonly;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT ON TABLES TO srca_readonly;

COMMIT;

-- ---------------------------------------------------------------------
-- 6. Check: what each role can do (prints a short table)
-- ---------------------------------------------------------------------
SELECT r.rolname AS role, r.rolcanlogin AS can_login, r.rolsuper AS superuser,
       has_database_privilege(r.rolname, current_database(), 'CONNECT') AS connect,
       has_schema_privilege(r.rolname, 'public', 'CREATE') AS create_in_public,
       has_table_privilege(r.rolname, 'inquiry', 'INSERT') AS inquiry_insert,
       has_table_privilege(r.rolname, 'auditlog', 'INSERT') AS audit_insert,
       has_table_privilege(r.rolname, 'auditlog', 'DELETE') AS audit_delete
FROM pg_roles r WHERE r.rolname IN ('srca_app', 'srca_readonly') ORDER BY 1;
