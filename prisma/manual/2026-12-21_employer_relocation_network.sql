-- The employer relocation network (src/lib/workforce/relocation-network.ts). Additive; safe to re-run. Three new tables, no change to
-- ExclusiveJobPosting (so the public board's partial indexes and allowlist are untouched).
--
-- JobRelocationTag: "Open to relocators" / "Remote, then move" set by an employer or an organization's staff, and "Relocation assistance
-- mentioned" set by the import's text detector. One row per (posting, tag). No foreign key to ExclusiveJobPosting (a hot table): a tag
-- on a posting that is gone is simply never read, since every read starts from live postings or joins them.
CREATE TABLE IF NOT EXISTS "JobRelocationTag" (
  "postingId"        TEXT        NOT NULL,
  "tag"              TEXT        NOT NULL, -- open_to_relocators | remote_then_move | assistance_mentioned
  "source"           TEXT        NOT NULL, -- employer | staff | detected
  "moveWithinMonths" INTEGER,
  "phrase"           TEXT,                 -- detected only: the words found in the posting
  "institutionId"    TEXT,                 -- the organization whose staff or member employer set it
  "setBy"            TEXT,                 -- email or user id of who set it; null when detected
  "createdAt"        TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "JobRelocationTag_pkey" PRIMARY KEY ("postingId", "tag")
);
CREATE INDEX IF NOT EXISTS "JobRelocationTag_tag_createdAt_idx" ON "JobRelocationTag" ("tag", "createdAt" DESC);
CREATE INDEX IF NOT EXISTS "JobRelocationTag_institutionId_idx" ON "JobRelocationTag" ("institutionId") WHERE "institutionId" IS NOT NULL;

-- EmployerRelocationPledge: a member employer's "We consider candidates relocating to <area>", for all its jobs. pledgedAt null with
-- invitedAt set means invited, not pledged. recordedByRole says whether the employer gave it or staff recorded it on its behalf.
CREATE TABLE IF NOT EXISTS "EmployerRelocationPledge" (
  "id"              TEXT         NOT NULL,
  "institutionId"   TEXT         NOT NULL REFERENCES "Institution"("id") ON DELETE CASCADE,
  "memberCompanyId" TEXT         NOT NULL REFERENCES "MemberCompany"("id") ON DELETE CASCADE,
  "companyId"       TEXT,                  -- the directory Company, so a job page finds the pledge by its posting's companyId
  "areaLabel"       TEXT         NOT NULL, -- "the Louisville area", as worded when pledged
  "pledgedAt"       TIMESTAMP(3),
  "recordedBy"      TEXT,
  "recordedByRole"  TEXT,                  -- employer | staff
  "withdrawnAt"     TIMESTAMP(3),
  "withdrawnBy"     TEXT,
  "invitedAt"       TIMESTAMP(3),
  "invitedBy"       TEXT,
  "createdAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt"       TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmployerRelocationPledge_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX IF NOT EXISTS "EmployerRelocationPledge_institutionId_memberCompanyId_key" ON "EmployerRelocationPledge" ("institutionId", "memberCompanyId");
CREATE INDEX IF NOT EXISTS "EmployerRelocationPledge_companyId_idx" ON "EmployerRelocationPledge" ("companyId") WHERE "companyId" IS NOT NULL;

-- EmployerMoverReportSend: each monthly mover-interest report the organization reviewed and sent to an employer (never automatic).
CREATE TABLE IF NOT EXISTS "EmployerMoverReportSend" (
  "id"              TEXT         NOT NULL,
  "institutionId"   TEXT         NOT NULL REFERENCES "Institution"("id") ON DELETE CASCADE,
  "memberCompanyId" TEXT         NOT NULL REFERENCES "MemberCompany"("id") ON DELETE CASCADE,
  "month"           TEXT         NOT NULL, -- YYYY-MM
  "sentTo"          TEXT         NOT NULL,
  "sentBy"          TEXT         NOT NULL,
  "sentAt"          TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "EmployerMoverReportSend_pkey" PRIMARY KEY ("id")
);
CREATE INDEX IF NOT EXISTS "EmployerMoverReportSend_institutionId_month_idx" ON "EmployerMoverReportSend" ("institutionId", "month");
