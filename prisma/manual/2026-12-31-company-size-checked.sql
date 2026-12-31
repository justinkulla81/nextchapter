-- When the crm-scores cron asked the model for a company's size, whether or not it could tell, so a name it cannot place is asked
-- once instead of every night. Additive; apply before the deploy that reads it.
ALTER TABLE "Company" ADD COLUMN IF NOT EXISTS "sizeCheckedAt" TIMESTAMP(3);
