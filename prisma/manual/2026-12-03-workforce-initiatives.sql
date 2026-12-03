-- Local workforce initiatives (src/lib/workforce/initiatives.ts) and the CRM "Workforce opportunities" pipeline. Additive.
CREATE TABLE IF NOT EXISTS "WorkforceInitiative" (
  "id" TEXT PRIMARY KEY,
  "key" TEXT NOT NULL UNIQUE,
  "kind" TEXT NOT NULL,
  "name" TEXT NOT NULL,
  "sponsor" TEXT NOT NULL,
  "level" TEXT NOT NULL,
  "state" TEXT NOT NULL,
  "city" TEXT,
  "counties" TEXT[] NOT NULL DEFAULT '{}',
  "boardIds" TEXT[] NOT NULL DEFAULT '{}',
  "audience" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "dollars" BIGINT,
  "people" INTEGER,
  "status" TEXT NOT NULL DEFAULT 'UNKNOWN',
  "sourceUrl" TEXT NOT NULL,
  "sourceDate" TIMESTAMP(3),
  "verified" BOOLEAN NOT NULL DEFAULT false,
  "contactName" TEXT,
  "contactTitle" TEXT,
  "contactEmail" TEXT,
  "contactPhone" TEXT,
  "score" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "scoreWhy" TEXT,
  "crmOrgId" TEXT,
  "crmOpportunityId" TEXT,
  "crmPersonId" TEXT,
  "foundAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS "WorkforceInitiative_state_idx" ON "WorkforceInitiative" ("state");
CREATE INDEX IF NOT EXISTS "WorkforceInitiative_score_idx" ON "WorkforceInitiative" ("score" DESC);

CREATE TABLE IF NOT EXISTS "WorkforceInitiativeScan" (
  "scopeKey" TEXT PRIMARY KEY,
  "scannedAt" TIMESTAMP(3) NOT NULL,
  "found" INTEGER NOT NULL DEFAULT 0,
  "costUsd" DOUBLE PRECISION NOT NULL DEFAULT 0,
  "error" TEXT
);

-- The pipeline, with the same stages as BD & partnerships.
INSERT INTO "CrmPipeline" ("id", "key", "label", "goal", "sortOrder")
SELECT 'pipe_workforce_opportunities', 'workforce_opportunities', 'Workforce opportunities', 'BD'::"CrmGoal", 11
WHERE NOT EXISTS (SELECT 1 FROM "CrmPipeline" WHERE "key" = 'workforce_opportunities');

INSERT INTO "CrmStage" ("id", "pipelineId", "key", "label", "sortOrder", "isWon", "isLost", "defaultProbability")
SELECT 'stg_wfo_' || s.key, p.id, s.key, s.label, s.ord, s.won, s.lost, s.prob
FROM "CrmPipeline" p,
  (VALUES ('identified','Identified',0,false,false,0.02), ('researched','Researched',1,false,false,0.05),
          ('warm_path','Warm path found',2,false,false,0.1), ('contacted','Contacted',3,false,false,0.2),
          ('in_conversation','In conversation',4,false,false,0.4), ('committed','Agreement drafted',5,false,false,0.75),
          ('won','Live partnership',6,true,false,1.0), ('lost','Lost',7,false,true,0.0), ('dormant','Dormant',8,false,true,0.0))
    AS s(key, label, ord, won, lost, prob)
WHERE p.key = 'workforce_opportunities'
  AND NOT EXISTS (SELECT 1 FROM "CrmStage" x WHERE x."pipelineId" = p.id AND x.key = s.key);
