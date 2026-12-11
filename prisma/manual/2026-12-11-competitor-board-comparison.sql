-- Board vs our jobs comparison (compareBoardsWithOurJobs in src/lib/vision/competitor-boards.ts). Additive.
ALTER TABLE "CompetitorJobBoard" ADD COLUMN IF NOT EXISTS "ourJobCount" INTEGER;
ALTER TABLE "CompetitorJobBoard" ADD COLUMN IF NOT EXISTS "ourEmployerJobCount" INTEGER;
ALTER TABLE "CompetitorJobBoard" ADD COLUMN IF NOT EXISTS "ourCountedAt" TIMESTAMP(3);
