-- An employer page's live figures (src/lib/seo/employer-live-figures.ts), built nightly by the employer-live-figures cron for every company
-- with open public jobs, so a page reads one row instead of counting the employer's jobs (liveFor was #1 by database time in the
-- 2026-12-14 weekly report: 253,578 runs, 12,162 s, longest 26 s). Additive; safe to re-run.
CREATE TABLE IF NOT EXISTS "EmployerLiveFigures" (
  "companyId" TEXT NOT NULL PRIMARY KEY,
  "figures" JSONB NOT NULL,
  "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "EmployerLiveFigures_computedAt_idx" ON "EmployerLiveFigures" ("computedAt");
