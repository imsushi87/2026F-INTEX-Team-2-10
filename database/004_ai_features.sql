-- AI-assisted features: inquiry triage details and the staff override log.
-- Run once on an existing database (AI triage stays hidden until it has run; draft
-- replies and donor updates already use existing columns). Safe to run again.
--
--   INQUIRY.AISpamLikely     the AI's spam suggestion (INQUIRY.SpamFlag stays the staff decision)
--   INQUIRY.AITriageReason   one-sentence reason shown to staff
--   INQUIRY.AITriageSource   'AI' (Claude on Amazon Bedrock) or 'Rules' (fallback when the AI is off)
--   INQUIRY.AITriagedAt      when the suggestion was made
--   AIOVERRIDE               one row per field each time staff review a suggestion:
--                            suggested value, final value, kept or overridden, by whom.
--                            This is how triage accuracy is measured.
BEGIN;
ALTER TABLE public.inquiry ADD COLUMN IF NOT EXISTS AISpamLikely BOOLEAN;
ALTER TABLE public.inquiry ADD COLUMN IF NOT EXISTS AITriageReason VARCHAR(500);
ALTER TABLE public.inquiry ADD COLUMN IF NOT EXISTS AITriageSource VARCHAR(10);
ALTER TABLE public.inquiry ADD COLUMN IF NOT EXISTS AITriagedAt TIMESTAMPTZ;
ALTER TABLE public.inquiry DROP CONSTRAINT IF EXISTS ck_inquiry_ai_source;
ALTER TABLE public.inquiry ADD CONSTRAINT ck_inquiry_ai_source CHECK (AITriageSource IN ('AI', 'Rules'));

CREATE TABLE IF NOT EXISTS public.aioverride (
    AIOverrideID               SERIAL PRIMARY KEY,
    InquiryID                  INT NOT NULL,
    Field                      VARCHAR(10) NOT NULL,
    SuggestedValue             VARCHAR(100),
    FinalValue                 VARCHAR(100),
    Accepted                   BOOLEAN NOT NULL,
    SuggestionSource           VARCHAR(10) NOT NULL,
    ReviewedByStaffID          INT NOT NULL,
    ReviewedAt                 TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP NOT NULL,
    CONSTRAINT fk_aioverride_inquiryid FOREIGN KEY (InquiryID) REFERENCES public.inquiry (InquiryID) ON DELETE CASCADE,
    CONSTRAINT fk_aioverride_reviewedbystaffid FOREIGN KEY (ReviewedByStaffID) REFERENCES public.staffuser (StaffID),
    CONSTRAINT ck_aioverride_field CHECK (Field IN ('Type', 'Pillar', 'Value', 'Spam', 'Owner')),
    CONSTRAINT ck_aioverride_source CHECK (SuggestionSource IN ('AI', 'Rules'))
);
CREATE INDEX IF NOT EXISTS ix_aioverride_inquiryid ON public.aioverride (InquiryID);
CREATE INDEX IF NOT EXISTS ix_aioverride_reviewedbystaffid ON public.aioverride (ReviewedByStaffID);
COMMIT;
