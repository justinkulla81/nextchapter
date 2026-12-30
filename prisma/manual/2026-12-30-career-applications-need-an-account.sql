-- An application to work at NextChapter reaches the hiring team once the person has a NextChapter account (owner decision, 2026-12-30).
-- Set while the application waits for the account; null means it was sent. Additive; every earlier row was sent. Applied to production 2026-12-30.
SET lock_timeout = '5s';
ALTER TABLE "CareerApplication" ADD COLUMN IF NOT EXISTS "awaitingAccountSince" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "CareerApplication_candidateId_idx" ON "CareerApplication"("candidateId");
