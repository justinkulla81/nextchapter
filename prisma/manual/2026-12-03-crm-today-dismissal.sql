-- CRM Today list: closed or snoozed rows that have no date of their own (unanswered replies). Additive.
CREATE TABLE IF NOT EXISTS "CrmTodayDismissal" (
  "key" TEXT PRIMARY KEY,
  "until" TIMESTAMP(3),
  "action" TEXT NOT NULL,
  "byEmail" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
ALTER TABLE "CrmTodayDismissal" ENABLE ROW LEVEL SECURITY;
