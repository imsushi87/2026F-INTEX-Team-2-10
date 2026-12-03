-- Apply once before deploying inquiry archiving to an existing database.
ALTER TABLE inquiry ADD COLUMN IF NOT EXISTS archivedat TIMESTAMPTZ;
