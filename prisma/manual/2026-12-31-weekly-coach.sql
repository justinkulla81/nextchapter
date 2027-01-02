-- The weekly coach on Home (src/lib/weekly-coach/): upcoming interviews and calls, the week's one fix, and two facts about networking mail
-- (does it ask for one specific thing, and the hour it was sent; never the text). Additive.
SET lock_timeout = '5s';
ALTER TABLE "TrackedEmailActivity" ADD COLUMN IF NOT EXISTS "askClear" BOOLEAN;
ALTER TABLE "TrackedEmailActivity" ADD COLUMN IF NOT EXISTS "sentHour" INTEGER;

CREATE TABLE IF NOT EXISTS "UpcomingCalendarEvent" (
  "id" TEXT PRIMARY KEY,
  "candidateId" TEXT NOT NULL REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "connectionId" TEXT NOT NULL REFERENCES "CalendarConnection"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "externalEventId" TEXT NOT NULL,
  "title" TEXT,
  "startTime" TIMESTAMP(3) NOT NULL,
  "startLocal" TEXT NOT NULL,
  "eventType" "CalendarEventType" NOT NULL,
  "confidence" TEXT NOT NULL,
  "companyName" TEXT,
  "counterpartName" TEXT,
  "counterpartEmail" TEXT,
  "answer" TEXT,
  "answeredAt" TIMESTAMP(3)
);
CREATE UNIQUE INDEX IF NOT EXISTS "UpcomingCalendarEvent_connectionId_externalEventId_key" ON "UpcomingCalendarEvent"("connectionId", "externalEventId");
CREATE INDEX IF NOT EXISTS "UpcomingCalendarEvent_candidateId_startTime_idx" ON "UpcomingCalendarEvent"("candidateId", "startTime");
ALTER TABLE "UpcomingCalendarEvent" ENABLE ROW LEVEL SECURITY;

CREATE TABLE IF NOT EXISTS "CoachWeek" (
  "id" TEXT PRIMARY KEY,
  "candidateId" TEXT NOT NULL REFERENCES "CandidateProfile"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "weekStart" TIMESTAMP(3) NOT NULL,
  "kind" TEXT NOT NULL,
  "actedAt" TIMESTAMP(3),
  "doneKeys" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE UNIQUE INDEX IF NOT EXISTS "CoachWeek_candidateId_weekStart_key" ON "CoachWeek"("candidateId", "weekStart");
ALTER TABLE "CoachWeek" ENABLE ROW LEVEL SECURITY;
