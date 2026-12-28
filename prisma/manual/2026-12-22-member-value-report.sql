-- The quarterly member value report (src/lib/workforce/member-value-report-server.ts): one row per member company and quarter it
-- was sent, so a rerun never sends twice, the organization's portal lists who got it, and next quarter's board view and Apply-click
-- figures start from this quarter's running totals. Additive; read and written fail-soft.
CREATE TABLE IF NOT EXISTS "MemberValueReportSend" (
  "id"               TEXT PRIMARY KEY,
  "institutionId"    TEXT NOT NULL,
  "memberCompanyId"  TEXT NOT NULL,
  "quarter"          TEXT NOT NULL,
  "sentTo"           TEXT NOT NULL,
  "via"              TEXT NOT NULL,
  "jobs"             INTEGER NOT NULL DEFAULT 0,
  "views"            INTEGER NOT NULL DEFAULT 0,
  "applications"     INTEGER NOT NULL DEFAULT 0,
  "relocatorPeople"  INTEGER NOT NULL DEFAULT 0,
  "boardViewsTotal"  INTEGER NOT NULL DEFAULT 0,
  "applyClicksTotal" INTEGER NOT NULL DEFAULT 0,
  "sentAt"           TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "MemberValueReportSend_memberCompanyId_quarter_key" ON "MemberValueReportSend" ("memberCompanyId", "quarter");
CREATE INDEX IF NOT EXISTS "MemberValueReportSend_institutionId_quarter_idx" ON "MemberValueReportSend" ("institutionId", "quarter");
ALTER TABLE "MemberValueReportSend" ENABLE ROW LEVEL SECURITY;
