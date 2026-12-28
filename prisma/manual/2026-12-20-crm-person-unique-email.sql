-- One live CRM person per address (owner, 2026-12-20). Between Nov 1 and Dec 20, 2026 the CRM made 55 duplicate people:
-- lookups that missed an address stored with capitals, one-off import SQL, and sign-up calls racing each other in the same
-- millisecond. All were merged first (no live duplicates when this was applied). The app still asks findEmailOwner
-- (src/lib/crm/email-owner.ts) before creating a person; this index is the backstop that makes a second insert fail
-- (Prisma P2002), which the web sign-up paths catch and answer by reusing the existing person.
-- Covers the primary `email` column only: Postgres cannot index uniqueness across the `emails` array.
CREATE UNIQUE INDEX IF NOT EXISTS "CrmPerson_email_lower_live_key"
  ON "CrmPerson" (lower(email))
  WHERE "deletedAt" IS NULL AND email IS NOT NULL;
