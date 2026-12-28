-- Newcomer welcome, part 2: "Am I eligible?", applications through the organization, and the remote-worker track.
-- Additive only; safe to re-run. Apply by hand; never `prisma db push` on prod. The code reads and writes these columns fail-soft
-- (the eligibility check treats every item as open to anyone, and applications say they are being switched on) until this runs.
ALTER TABLE "NewcomerResource" ADD COLUMN IF NOT EXISTS "acceptsApplications" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "NewcomerResource" ADD COLUMN IF NOT EXISTS "workTrack" TEXT;
ALTER TABLE "NewcomerResource" ADD COLUMN IF NOT EXISTS "housing" TEXT;
ALTER TABLE "NewcomerResource" ADD COLUMN IF NOT EXISTS "fields" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

ALTER TABLE "NewcomerIntroRequest" ADD COLUMN IF NOT EXISTS "kind" TEXT NOT NULL DEFAULT 'intro';
ALTER TABLE "NewcomerIntroRequest" ADD COLUMN IF NOT EXISTS "resourceId" TEXT;
ALTER TABLE "NewcomerIntroRequest" ADD COLUMN IF NOT EXISTS "resourceTitle" TEXT;
ALTER TABLE "NewcomerIntroRequest" ADD COLUMN IF NOT EXISTS "answers" JSONB;
ALTER TABLE "NewcomerIntroRequest" ADD COLUMN IF NOT EXISTS "track" TEXT;
ALTER TABLE "NewcomerIntroRequest" ADD COLUMN IF NOT EXISTS "replyBy" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "NewcomerIntroRequest_institutionId_track_idx" ON "NewcomerIntroRequest"("institutionId", "track");
