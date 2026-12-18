-- Where competitor boards out-list us (compareBoardsWithOurJobs in src/lib/vision/competitor-boards.ts). Additive.
ALTER TABLE "CompetitorJobBoard" ADD COLUMN IF NOT EXISTS "gapJobCount" INTEGER;
ALTER TABLE "CompetitorJobBoard" ADD COLUMN IF NOT EXISTS "gapEmployerCount" INTEGER;
ALTER TABLE "CompetitorBoardEmployer" ADD COLUMN IF NOT EXISTS "ourJobCount" INTEGER;
