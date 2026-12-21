-- Get noticed (owner brief, 2026-12-21): a job seeker who applied in an employer's own system tells that one member employer, and
-- shares their Dossier with it; the employer sees the flag in its applicant tracker and in its Tuesday email; opening the Dossier
-- tells the job seeker in their next weekly email. Webhooks gain event types. src/lib/get-noticed/, src/lib/warn/webhooks.ts.
--
-- Additive only: one new table and new nullable or defaulted columns. Nothing is dropped, renamed or rewritten. Safe to re-run.
-- Apply AFTER prisma/manual/2026-12-21-employer-plans.sql (PR #2107, already applied in production), which creates EmployerPlanSetting
-- and EmployerApplicant.

-- One row per tracked job the person said they applied to at a member employer that takes flags. consentAt set: the person shared
-- their Dossier with that one company (the flag). declinedAt set: they said "No thanks" (the offer is not shown again).
-- withdrawnAt set: they stopped sharing; the Dossier link stops working and nothing more is sent.
CREATE TABLE IF NOT EXISTS "ApplicationFlag" (
  "id"                  TEXT PRIMARY KEY,
  "candidateId"         TEXT NOT NULL REFERENCES "CandidateProfile"("id") ON DELETE CASCADE,
  "trackedJobId"        TEXT NOT NULL UNIQUE REFERENCES "TrackedJob"("id") ON DELETE CASCADE,
  "postingId"           TEXT NOT NULL,
  "memberCompanyId"     TEXT NOT NULL REFERENCES "MemberCompany"("id") ON DELETE CASCADE,
  "institutionId"       TEXT NOT NULL REFERENCES "Institution"("id") ON DELETE CASCADE,
  "employerProfileId"   TEXT,
  "jobTitle"            TEXT NOT NULL,
  "companyName"         TEXT NOT NULL,
  -- When they applied in the employer's own system (the day they opened its application from the board).
  "appliedAt"           TIMESTAMP(3) NOT NULL,
  "consentAt"           TIMESTAMP(3),
  "declinedAt"          TIMESTAMP(3),
  "withdrawnAt"         TIMESTAMP(3),
  "employerApplicantId" TEXT,
  -- In the employer's Tuesday email.
  "digestSentAt"        TIMESTAMP(3),
  -- The employer opened the Dossier from its signed link.
  "seenAt"              TIMESTAMP(3),
  -- "Your Dossier was viewed" went into the person's weekly email.
  "seenToldAt"          TIMESTAMP(3),
  -- The 7-day follow-up line went into the person's weekly email.
  "nudgeSentAt"         TIMESTAMP(3),
  "createdAt"           TIMESTAMP(3) NOT NULL DEFAULT now(),
  "updatedAt"           TIMESTAMP(3) NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS "ApplicationFlag_candidateId_idx" ON "ApplicationFlag" ("candidateId");
CREATE INDEX IF NOT EXISTS "ApplicationFlag_memberCompanyId_digestSentAt_idx" ON "ApplicationFlag" ("memberCompanyId", "digestSentAt");
CREATE INDEX IF NOT EXISTS "ApplicationFlag_institutionId_seenAt_idx" ON "ApplicationFlag" ("institutionId", "seenAt");
ALTER TABLE "ApplicationFlag" ENABLE ROW LEVEL SECURITY;

-- "Tell me when someone from the board applies". Null: the plan's default (on for Hiring and Hiring Pro, off for Free).
ALTER TABLE "EmployerPlanSetting" ADD COLUMN IF NOT EXISTS "flagDigest" BOOLEAN;

-- Applicant tracker rows: where the person came from. Null: as before (applied on NextChapter, or added by hand). 'FLAGGED': a
-- job seeker from the board who applied in the employer's own system and flagged it.
ALTER TABLE "EmployerApplicant" ADD COLUMN IF NOT EXISTS "source" TEXT;

-- Webhook event types. Existing webhooks keep sending layoffs only. memberCompanyId set: a member employer's own webhook
-- (applicant_flagged); null: the organization's. eventsCursorAt: where the organization events were last read up to.
ALTER TABLE "WarnWebhookSubscription" ADD COLUMN IF NOT EXISTS "events" TEXT[] NOT NULL DEFAULT ARRAY['layoff']::TEXT[];
ALTER TABLE "WarnWebhookSubscription" ADD COLUMN IF NOT EXISTS "memberCompanyId" TEXT REFERENCES "MemberCompany"("id") ON DELETE CASCADE;
ALTER TABLE "WarnWebhookSubscription" ADD COLUMN IF NOT EXISTS "eventsCursorAt" TIMESTAMP(3) NOT NULL DEFAULT now();
CREATE INDEX IF NOT EXISTS "WarnWebhookSubscription_memberCompanyId_idx" ON "WarnWebhookSubscription" ("memberCompanyId");
