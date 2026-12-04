-- Enable duplicate protection for inquiry retries on an existing database.
ALTER TABLE public.inquiry ADD COLUMN IF NOT EXISTS submissiontoken UUID UNIQUE;
