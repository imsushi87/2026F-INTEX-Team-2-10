-- Allow EMAILLOG to record the "no staff response after 5 business days" reminder.
-- Run once on an existing database (the app sends no reminders until it has run).
-- Safe to run again.
BEGIN;
ALTER TABLE public.emaillog DROP CONSTRAINT IF EXISTS ck_emaillog_type;
ALTER TABLE public.emaillog ADD CONSTRAINT ck_emaillog_type
  CHECK (EmailType IN ('Auto-reply', 'Owner notification', 'Reply', 'Overdue reminder'));
COMMIT;
