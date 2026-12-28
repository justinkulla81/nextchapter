-- Industry tracking (One Louisville, 2026-12-21): each WARN notice's NAICS sector, worked out once and stored
-- (src/lib/warn/industry-sector.ts, src/lib/warn/industry-sector-run.ts). Additive; the code is fail-soft until this is applied.
ALTER TABLE "WarnNotice" ADD COLUMN IF NOT EXISTS "naicsSector" TEXT;
ALTER TABLE "WarnNotice" ADD COLUMN IF NOT EXISTS "sectorSource" TEXT;
ALTER TABLE "WarnNotice" ADD COLUMN IF NOT EXISTS "sectorCheckedAt" TIMESTAMP(3);
CREATE INDEX IF NOT EXISTS "WarnNotice_naicsSector_noticeDate_idx" ON "WarnNotice" ("naicsSector", "noticeDate");
