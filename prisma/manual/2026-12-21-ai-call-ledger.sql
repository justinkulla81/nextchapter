-- AI cost: one row per model call, and each organization's monthly AI budget (src/lib/ai-spend/user-scope.ts).
-- Additive. The app is fail-soft without these tables: the caps are enforced by ApiUsageCounter rows, the ledger insert is
-- skipped, and every organization reads the default budget ($300, AI_ORG_MONTHLY_CAP_USD).

CREATE TABLE IF NOT EXISTS "AiCallLedger" (
  "id"               text PRIMARY KEY,
  "createdAt"        timestamptz NOT NULL DEFAULT now(),
  "month"            text NOT NULL,            -- YYYY-MM, New York time
  "pool"             text NOT NULL,            -- member | system
  "userId"           text,                     -- CandidateProfile.id, null for system jobs
  "orgId"            text,                     -- Institution.id of the member's program, if any
  "feature"          text NOT NULL,
  "mode"             text,                     -- on_demand | background | never_block
  "model"            text NOT NULL,
  "inputTokens"      integer NOT NULL DEFAULT 0,
  "outputTokens"     integer NOT NULL DEFAULT 0,
  "cacheReadTokens"  integer NOT NULL DEFAULT 0,
  "cacheWriteTokens" integer NOT NULL DEFAULT 0,
  "costUsd"          numeric(12, 6) NOT NULL,  -- priced from the API's reported usage
  "reservedUsd"      numeric(12, 6),           -- the worst case reserved before the call
  "status"           text NOT NULL             -- settled | failed_kept | failed_released | refused_<reason>
);
CREATE INDEX IF NOT EXISTS "AiCallLedger_month_org_idx" ON "AiCallLedger" ("month", "orgId");
CREATE INDEX IF NOT EXISTS "AiCallLedger_month_user_idx" ON "AiCallLedger" ("month", "userId");
CREATE INDEX IF NOT EXISTS "AiCallLedger_month_feature_idx" ON "AiCallLedger" ("month", "feature");

CREATE TABLE IF NOT EXISTS "AiOrgBudget" (
  "institutionId" text PRIMARY KEY REFERENCES "Institution" ("id") ON DELETE CASCADE,
  "monthlyUsd"    numeric(10, 2) NOT NULL,     -- the included (base) budget; the mode the org chose is in Institution.enabledFeatures.aiBudget
  "updatedBy"     text,
  "updatedAt"     timestamptz NOT NULL DEFAULT now()
);

